import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  liveAttendance,
  liveParticipants,
  liveSessions,
  profiles,
} from '../../db/schema.ts';
import { verifyLiveRoomToken, type LiveRoomTokenPayload } from './security.ts';
import type { LiveParticipantItem, WhiteboardStroke } from './types.ts';

export interface LiveServerEvent {
  type: string;
  sessionId?: number;
  payload: unknown;
  ts: number;
}

interface RoomPeer {
  userId: number;
  sessionId: number;
  roomRole: LiveRoomTokenPayload['roomRole'];
  fullName: string;
  email: string;
  ws?: WebSocket;
  sse?: Response;
  connectionId: string;
  connectedAt: number;
  ipAddress: string;
}

class LudoLiveHub {
  private wss: WebSocketServer | null = null;
  // sessionId -> (userId -> active RoomPeer). Keying strictly by userId prevents duplicates on reconnect (Scenario H).
  private rooms = new Map<number, Map<number, RoomPeer>>();
  // Authoritative whiteboard strokes per sessionId (in-memory synced to all joiners/reconnects)
  private whiteboards = new Map<number, WhiteboardStroke[]>();
  // User-level SSE notification streams (for live course started alerts outside the room)
  private userStreams = new Map<number, Set<Response>>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  attach(httpServer: HttpServer, opts?: { allowedOrigins?: ReadonlySet<string> }): void {
    if (this.wss) return;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
    const allowedOrigins = opts?.allowedOrigins;

    httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
      try {
        const rawUrl = req.url || '';
        const url = new URL(rawUrl, 'http://localhost');
        if (url.pathname !== '/ws/live-class') {
          socket.destroy();
          return;
        }

        // Cross-origin WebSocket protection when ALLOWED_ORIGINS is configured (e.g. Cloud Run)
        const rawOrigin =
          typeof req.headers.origin === 'string'
            ? req.headers.origin.trim().replace(/\/+$/, '')
            : '';
        if (rawOrigin && allowedOrigins && allowedOrigins.size > 0) {
          const reqHost = (req.headers['x-forwarded-host'] || req.headers.host || '')
            .toString()
            .split(',')[0]
            .trim()
            .toLowerCase();
          let originHost = '';
          try {
            originHost = new URL(rawOrigin).host.toLowerCase();
          } catch {
            originHost = '';
          }
          const isSameHost = Boolean(reqHost && originHost && reqHost === originHost);
          if (!isSameHost && !allowedOrigins.has(rawOrigin)) {
            socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            socket.destroy();
            return;
          }
        }

        const token = url.searchParams.get('token') || '';
        const claims = verifyLiveRoomToken(token);
        if (!claims) {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
        const requestedSession = url.searchParams.get('sessionId');
        if (requestedSession && Number(requestedSession) !== claims.sessionId) {
          socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }

        this.wss!.handleUpgrade(req, socket, head, (ws) => {
          void this.handleWsConnection(ws, claims, this.extractIp(req));
        });
      } catch {
        socket.destroy();
      }
    });

    // Periodic ping / keepalive for WebSocket & SSE streams
    this.heartbeatTimer = setInterval(() => {
      for (const peers of this.rooms.values()) {
        for (const peer of peers.values()) {
          if (peer.ws && peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.ping();
          }
          if (peer.sse && !peer.sse.writableEnded) {
            peer.sse.write(': keepalive\n\n');
          }
        }
      }
      for (const streams of this.userStreams.values()) {
        for (const res of streams) {
          if (!res.writableEnded) res.write(': keepalive\n\n');
        }
      }
    }, 25_000);
    if (typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  closeAll(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const peers of this.rooms.values()) {
      for (const peer of peers.values()) {
        if (peer.ws && peer.ws.readyState === WebSocket.OPEN) {
          try {
            peer.ws.close(1001, 'Server restarting');
          } catch {
            // ignore
          }
        }
        if (peer.sse && !peer.sse.writableEnded) {
          try {
            peer.sse.end();
          } catch {
            // ignore
          }
        }
      }
    }
    for (const streams of this.userStreams.values()) {
      for (const res of streams) {
        if (!res.writableEnded) {
          try {
            res.end();
          } catch {
            // ignore
          }
        }
      }
    }
    if (this.wss) {
      try {
        this.wss.close();
      } catch {
        // ignore
      }
      this.wss = null;
    }
  }

  private extractIp(req: IncomingMessage): string {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string') return fwd.split(',')[0].trim();
    return req.socket?.remoteAddress || '';
  }

  private async verifyStillAllowed(claims: LiveRoomTokenPayload): Promise<boolean> {
    const [session] = await db
      .select({ id: liveSessions.id, status: liveSessions.status })
      .from(liveSessions)
      .where(eq(liveSessions.id, claims.sessionId))
      .limit(1);
    if (!session) return false;
    const isMod = claims.roomRole === 'admin' || claims.roomRole === 'teacher';
    if (!isMod && (session.status === 'cancelled' || session.status === 'ended')) return false;

    const [p] = await db
      .select({
        isBanned: liveParticipants.isBanned,
        isKicked: liveParticipants.isKicked,
        kickedUntil: liveParticipants.kickedUntil,
      })
      .from(liveParticipants)
      .where(
        and(
          eq(liveParticipants.sessionId, claims.sessionId),
          eq(liveParticipants.userId, claims.userId)
        )
      )
      .limit(1);

    if (!isMod && p) {
      if (p.isBanned) return false;
      if (p.kickedUntil && p.kickedUntil > new Date()) return false;
      if (p.isKicked && !p.kickedUntil) return false;
    }
    return true;
  }

  private async handleWsConnection(
    ws: WebSocket,
    claims: LiveRoomTokenPayload,
    ipAddress: string
  ): Promise<void> {
    const ok = await this.verifyStillAllowed(claims);
    if (!ok) {
      ws.close(4003, 'Accès révoqué ou session terminée.');
      return;
    }

    const connectionId = `${claims.userId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const peer: RoomPeer = {
      userId: claims.userId,
      sessionId: claims.sessionId,
      roomRole: claims.roomRole,
      fullName: claims.fullName,
      email: claims.email,
      ws,
      connectionId,
      connectedAt: Date.now(),
      ipAddress,
    };

    await this.registerPeer(peer);

    ws.on('message', (raw) => {
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        const msg = JSON.parse(text) as { type?: string; targetUserId?: number; payload?: unknown };
        void this.handleClientMessage(peer, msg);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      void this.unregisterPeer(claims.sessionId, claims.userId, connectionId, 'socket_closed');
    });

    ws.on('error', () => {
      void this.unregisterPeer(claims.sessionId, claims.userId, connectionId, 'socket_error');
    });
  }

  /**
   * Registers an SSE stream fallback when proxy blocks WebSocket upgrade.
   * Uses the exact same userId-deduplicated room peer map as WebSockets!
   */
  async attachSsePeer(
    res: Response,
    claims: LiveRoomTokenPayload,
    ipAddress: string
  ): Promise<void> {
    const ok = await this.verifyStillAllowed(claims);
    if (!ok) {
      res.status(403).json({ error: 'Accès révoqué ou session terminée.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write('retry: 3000\n\n');

    const connectionId = `sse-${claims.userId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const peer: RoomPeer = {
      userId: claims.userId,
      sessionId: claims.sessionId,
      roomRole: claims.roomRole,
      fullName: claims.fullName,
      email: claims.email,
      sse: res,
      connectionId,
      connectedAt: Date.now(),
      ipAddress,
    };

    await this.registerPeer(peer);

    res.on('close', () => {
      void this.unregisterPeer(claims.sessionId, claims.userId, connectionId, 'sse_closed');
    });
  }

  attachUserNotificationStream(userId: number, res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write('retry: 4000\n\n');

    let set = this.userStreams.get(userId);
    if (!set) {
      set = new Set();
      this.userStreams.set(userId, set);
    }
    set.add(res);
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

    res.on('close', () => {
      const s = this.userStreams.get(userId);
      if (s) {
        s.delete(res);
        if (s.size === 0) this.userStreams.delete(userId);
      }
    });
  }

  notifyUsersRealtime(userIds: number[], type: string, payload: unknown): void {
    const packet = `data: ${JSON.stringify({ type, payload, ts: Date.now() })}\n\n`;
    for (const uid of userIds) {
      const set = this.userStreams.get(uid);
      if (!set) continue;
      for (const res of set) {
        if (!res.writableEnded) {
          res.write(packet);
        }
      }
    }
  }

  private async registerPeer(peer: RoomPeer): Promise<void> {
    let map = this.rooms.get(peer.sessionId);
    if (!map) {
      map = new Map();
      this.rooms.set(peer.sessionId, map);
    }

    // Replace stale connection for the same user cleanly (prevents duplicates on reconnect — Scenario H)
    const existing = map.get(peer.userId);
    if (existing && existing.connectionId !== peer.connectionId) {
      if (existing.ws && existing.ws.readyState === WebSocket.OPEN) {
        try {
          existing.ws.close(4009, 'Reconnecté depuis une nouvelle session.');
        } catch {
          // ignore
        }
      }
      if (existing.sse && !existing.sse.writableEnded) {
        try {
          existing.sse.end();
        } catch {
          // ignore
        }
      }
    }
    map.set(peer.userId, peer);

    // Ensure DB participant row reflects connected state (atomic update, zero duplicates)
    await db
      .update(liveParticipants)
      .set({
        connectionStatus: 'connected',
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(liveParticipants.sessionId, peer.sessionId),
          eq(liveParticipants.userId, peer.userId)
        )
      )
      .catch(() => {});

    const participants = await this.getSessionParticipants(peer.sessionId);
    const activePeerIds = Array.from(map.keys());

    // Initial authoritative sync strictly to the joining/reconnecting peer
    this.sendToPeer(peer, {
      type: 'room:sync',
      sessionId: peer.sessionId,
      payload: {
        participants,
        activePeerIds,
        whiteboardStrokes: this.getWhiteboardStrokes(peer.sessionId),
        reconnected: Boolean(existing),
      },
      ts: Date.now(),
    });

    // Notify other peers in the SAME session to negotiate WebRTC & refresh roster
    this.broadcastToSession(
      peer.sessionId,
      {
        type: 'participant:joined',
        sessionId: peer.sessionId,
        payload: {
          userId: peer.userId,
          fullName: peer.fullName,
          roomRole: peer.roomRole,
          participants,
          activePeerIds,
        },
        ts: Date.now(),
      },
      peer.userId
    );
  }

  private async unregisterPeer(
    sessionId: number,
    userId: number,
    connectionId: string,
    reason: string
  ): Promise<void> {
    const map = this.rooms.get(sessionId);
    if (!map) return;
    const current = map.get(userId);
    // Crucial race-condition guard: if user already reconnected with a newer connectionId, do NOT mark disconnected!
    if (!current || current.connectionId !== connectionId) return;

    map.delete(userId);
    if (map.size === 0) {
      this.rooms.delete(sessionId);
    }

    const now = new Date();
    await db
      .update(liveParticipants)
      .set({
        connectionStatus: 'disconnected',
        screenSharing: false,
        lastLeftAt: now,
        lastSeenAt: now,
        updatedAt: now,
      })
      .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
      .catch(() => {});

    // Close open attendance record
    await this.closeOpenAttendance(sessionId, userId, reason).catch(() => {});

    const participants = await this.getSessionParticipants(sessionId);
    const activePeerIds = map ? Array.from(map.keys()) : [];
    this.broadcastToSession(sessionId, {
      type: 'participant:left',
      sessionId,
      payload: { userId, participants, activePeerIds },
      ts: Date.now(),
    });
  }

  async closeOpenAttendance(sessionId: number, userId: number, reason: string): Promise<void> {
    const [openRow] = await db
      .select()
      .from(liveAttendance)
      .where(
        and(
          eq(liveAttendance.sessionId, sessionId),
          eq(liveAttendance.userId, userId),
          isNull(liveAttendance.leftAt)
        )
      )
      .orderBy(desc(liveAttendance.joinedAt))
      .limit(1);
    if (!openRow) return;
    const now = new Date();
    const durationSeconds = Math.max(
      0,
      Math.round((now.getTime() - openRow.joinedAt.getTime()) / 1000)
    );
    await db
      .update(liveAttendance)
      .set({
        leftAt: now,
        durationSeconds,
        disconnectReason: reason.slice(0, 80),
      })
      .where(eq(liveAttendance.id, openRow.id));
  }

  /**
   * Relay WebRTC SDP / ICE strictly between two verified peers inside the exact same sessionId.
   */
  relaySignal(
    sessionId: number,
    fromUserId: number,
    targetUserId: number,
    signalType: 'offer' | 'answer' | 'ice-candidate' | 'renegotiate',
    data: unknown
  ): boolean {
    const map = this.rooms.get(sessionId);
    if (!map) return false;
    const sender = map.get(fromUserId);
    const target = map.get(targetUserId);
    if (!sender || !target) return false;

    this.sendToPeer(target, {
      type: 'webrtc:signal',
      sessionId,
      payload: {
        fromUserId,
        fromName: sender.fullName,
        fromRole: sender.roomRole,
        signalType,
        data,
      },
      ts: Date.now(),
    });
    return true;
  }

  private async handleClientMessage(
    peer: RoomPeer,
    msg: { type?: string; targetUserId?: number; payload?: unknown }
  ): Promise<void> {
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'webrtc:signal': {
        const p = msg.payload as {
          signalType?: 'offer' | 'answer' | 'ice-candidate' | 'renegotiate';
          data?: unknown;
        };
        if (
          typeof msg.targetUserId === 'number' &&
          p?.signalType &&
          ['offer', 'answer', 'ice-candidate', 'renegotiate'].includes(p.signalType)
        ) {
          this.relaySignal(peer.sessionId, peer.userId, msg.targetUserId, p.signalType, p.data);
        }
        break;
      }
      case 'media:state': {
        const p = (msg.payload || {}) as {
          micEnabled?: boolean;
          cameraEnabled?: boolean;
          screenSharing?: boolean;
          handRaised?: boolean;
        };
        await this.updateParticipantMediaState(peer.sessionId, peer.userId, p);
        break;
      }
      case 'whiteboard:stroke': {
        const stroke = msg.payload as WhiteboardStroke;
        await this.addWhiteboardStroke(peer.sessionId, peer.userId, peer.fullName, peer.roomRole, stroke);
        break;
      }
      case 'whiteboard:undo': {
        await this.undoWhiteboardStroke(peer.sessionId, peer.userId, peer.roomRole);
        break;
      }
      case 'whiteboard:clear': {
        if (peer.roomRole === 'admin' || peer.roomRole === 'teacher') {
          this.clearWhiteboard(peer.sessionId);
        }
        break;
      }
      case 'ping': {
        await db
          .update(liveParticipants)
          .set({ lastSeenAt: new Date() })
          .where(
            and(
              eq(liveParticipants.sessionId, peer.sessionId),
              eq(liveParticipants.userId, peer.userId)
            )
          )
          .catch(() => {});
        this.sendToPeer(peer, { type: 'pong', sessionId: peer.sessionId, payload: {}, ts: Date.now() });
        break;
      }
      default:
        break;
    }
  }

  async updateParticipantMediaState(
    sessionId: number,
    userId: number,
    patch: {
      micEnabled?: boolean;
      cameraEnabled?: boolean;
      screenSharing?: boolean;
      handRaised?: boolean;
    }
  ): Promise<LiveParticipantItem[]> {
    const [existing] = await db
      .select()
      .from(liveParticipants)
      .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
      .limit(1);

    if (existing) {
      const updates: Record<string, unknown> = {
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      };
      if (typeof patch.micEnabled === 'boolean') {
        // Respect server-enforced forceMuted for non-moderators
        const isMod = existing.roomRole === 'admin' || existing.roomRole === 'teacher';
        updates.micEnabled = !isMod && existing.forceMuted ? false : patch.micEnabled;
      }
      if (typeof patch.cameraEnabled === 'boolean') {
        updates.cameraEnabled = patch.cameraEnabled;
      }
      if (typeof patch.screenSharing === 'boolean') {
        updates.screenSharing = patch.screenSharing;
      }
      if (typeof patch.handRaised === 'boolean') {
        updates.handRaised = patch.handRaised;
        updates.handRaisedAt = patch.handRaised ? new Date() : null;
      }

      await db
        .update(liveParticipants)
        .set(updates)
        .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)));
    }

    const participants = await this.getSessionParticipants(sessionId);
    this.broadcastToSession(sessionId, {
      type: 'participant:updated',
      sessionId,
      payload: { userId, participants },
      ts: Date.now(),
    });
    return participants;
  }

  getWhiteboardStrokes(sessionId: number): WhiteboardStroke[] {
    return this.whiteboards.get(sessionId) || [];
  }

  async addWhiteboardStroke(
    sessionId: number,
    userId: number,
    authorName: string,
    roomRole: LiveRoomTokenPayload['roomRole'],
    raw: WhiteboardStroke
  ): Promise<boolean> {
    if (roomRole !== 'admin' && roomRole !== 'teacher') {
      const [sess] = await db
        .select({ allowLearnerWhiteboard: liveSessions.allowLearnerWhiteboard })
        .from(liveSessions)
        .where(eq(liveSessions.id, sessionId))
        .limit(1);
      if (!sess?.allowLearnerWhiteboard) return false;
    }

    if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.points)) return false;
    const allowedTools = ['pen', 'highlighter', 'eraser', 'line', 'rect', 'text'];
    if (!allowedTools.includes(raw.tool)) return false;

    const cleanStroke: WhiteboardStroke = {
      id: raw.id.slice(0, 64),
      tool: raw.tool,
      color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.color) ? raw.color : '#2563EB',
      width: Math.max(1, Math.min(28, Number(raw.width) || 3)),
      points: raw.points.slice(0, 500).map((pt) => ({
        x: Math.max(0, Math.min(1, Number(pt.x) || 0)),
        y: Math.max(0, Math.min(1, Number(pt.y) || 0)),
      })),
      text: typeof raw.text === 'string' ? raw.text.slice(0, 240) : undefined,
      authorId: userId,
      authorName,
      createdAt: Date.now(),
    };

    const list = this.whiteboards.get(sessionId) || [];
    // Idempotent guard against duplicate stroke IDs on reconnect/retry
    if (list.some((s) => s.id === cleanStroke.id)) return true;
    list.push(cleanStroke);
    if (list.length > 600) list.shift();
    this.whiteboards.set(sessionId, list);

    this.broadcastToSession(sessionId, {
      type: 'whiteboard:stroke',
      sessionId,
      payload: cleanStroke,
      ts: Date.now(),
    });
    return true;
  }

  async undoWhiteboardStroke(
    sessionId: number,
    userId: number,
    roomRole: LiveRoomTokenPayload['roomRole']
  ): Promise<boolean> {
    const list = this.whiteboards.get(sessionId);
    if (!list || list.length === 0) return false;
    const isMod = roomRole === 'admin' || roomRole === 'teacher';
    let idx = -1;
    for (let i = list.length - 1; i >= 0; i--) {
      if (isMod || list[i].authorId === userId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return false;
    const [removed] = list.splice(idx, 1);
    this.broadcastToSession(sessionId, {
      type: 'whiteboard:undo',
      sessionId,
      payload: { strokeId: removed.id },
      ts: Date.now(),
    });
    return true;
  }

  clearWhiteboard(sessionId: number): void {
    this.whiteboards.set(sessionId, []);
    this.broadcastToSession(sessionId, {
      type: 'whiteboard:clear',
      sessionId,
      payload: {},
      ts: Date.now(),
    });
  }

  forceDisconnectUser(
    sessionId: number,
    userId: number,
    eventType: 'moderation:kicked' | 'moderation:banned' | 'session:ended',
    payload: unknown
  ): void {
    const map = this.rooms.get(sessionId);
    const peer = map?.get(userId);
    if (!peer) return;
    this.sendToPeer(peer, {
      type: eventType,
      sessionId,
      payload,
      ts: Date.now(),
    });
    setTimeout(() => {
      if (peer.ws && peer.ws.readyState === WebSocket.OPEN) {
        try {
          peer.ws.close(4003, 'Exclu de la session.');
        } catch {
          // ignore
        }
      }
      if (peer.sse && !peer.sse.writableEnded) {
        try {
          peer.sse.end();
        } catch {
          // ignore
        }
      }
      map?.delete(userId);
    }, 150);
  }

  disconnectAllInSession(sessionId: number, payload: unknown): void {
    const map = this.rooms.get(sessionId);
    if (!map) return;
    for (const uid of Array.from(map.keys())) {
      this.forceDisconnectUser(sessionId, uid, 'session:ended', payload);
    }
  }

  sendToUserInSession(sessionId: number, userId: number, event: LiveServerEvent): void {
    const peer = this.rooms.get(sessionId)?.get(userId);
    if (peer) this.sendToPeer(peer, event);
  }

  broadcastToSession(sessionId: number, event: LiveServerEvent, excludeUserId?: number): void {
    const map = this.rooms.get(sessionId);
    if (!map) return;
    for (const peer of map.values()) {
      if (excludeUserId !== undefined && peer.userId === excludeUserId) continue;
      this.sendToPeer(peer, event);
    }
  }

  private sendToPeer(peer: RoomPeer, event: LiveServerEvent): void {
    const json = JSON.stringify(event);
    if (peer.ws && peer.ws.readyState === WebSocket.OPEN) {
      try {
        peer.ws.send(json);
      } catch {
        // ignore
      }
    }
    if (peer.sse && !peer.sse.writableEnded) {
      try {
        peer.sse.write(`data: ${json}\n\n`);
      } catch {
        // ignore
      }
    }
  }

  getConnectedCount(sessionId: number): number {
    return this.rooms.get(sessionId)?.size || 0;
  }

  getActivePeerIds(sessionId: number): number[] {
    const map = this.rooms.get(sessionId);
    return map ? Array.from(map.keys()) : [];
  }

  isUserOnline(userId: number): boolean {
    const streams = this.userStreams.get(userId);
    if (streams && streams.size > 0) {
      for (const s of streams) {
        if (!s.writableEnded) return true;
      }
    }
    for (const peers of this.rooms.values()) {
      if (peers.has(userId)) return true;
    }
    return false;
  }

  getActiveSessionIdForUser(userId: number, candidateSessionIds: number[]): number | null {
    for (const sid of candidateSessionIds) {
      const peers = this.rooms.get(sid);
      if (peers && peers.has(userId)) return sid;
    }
    return null;
  }

  async getSessionParticipants(sessionId: number): Promise<LiveParticipantItem[]> {
    const rows = await db
      .select({
        p: liveParticipants,
        fullName: profiles.fullName,
        email: profiles.email,
        avatarUrl: profiles.avatarUrl,
      })
      .from(liveParticipants)
      .innerJoin(profiles, eq(liveParticipants.userId, profiles.id))
      .where(eq(liveParticipants.sessionId, sessionId))
      .orderBy(
        sql`CASE WHEN ${liveParticipants.connectionStatus} = 'connected' THEN 0 ELSE 1 END`,
        sql`CASE WHEN ${liveParticipants.roomRole} = 'teacher' THEN 0 WHEN ${liveParticipants.roomRole} = 'admin' THEN 1 ELSE 2 END`,
        desc(liveParticipants.handRaised),
        desc(liveParticipants.lastJoinedAt)
      );

    return rows.map((r) => ({
      id: r.p.id,
      sessionId: r.p.sessionId,
      userId: r.p.userId,
      fullName: r.fullName || r.email.split('@')[0],
      email: r.email,
      avatarUrl: r.avatarUrl || '',
      roomRole: r.p.roomRole as LiveParticipantItem['roomRole'],
      connectionStatus: r.p.connectionStatus as LiveParticipantItem['connectionStatus'],
      micEnabled: r.p.micEnabled,
      cameraEnabled: r.p.cameraEnabled,
      screenSharing: r.p.screenSharing,
      handRaised: r.p.handRaised,
      handRaisedAt: r.p.handRaisedAt ? r.p.handRaisedAt.toISOString() : null,
      forceMuted: r.p.forceMuted,
      isKicked: r.p.isKicked,
      kickedUntil: r.p.kickedUntil ? r.p.kickedUntil.toISOString() : null,
      isBanned: r.p.isBanned,
      recordingConsentGiven: r.p.recordingConsentGiven,
      reconnectCount: r.p.reconnectCount,
      lastJoinedAt: r.p.lastJoinedAt.toISOString(),
      lastSeenAt: r.p.lastSeenAt.toISOString(),
    }));
  }
}

export const liveHub = new LudoLiveHub();
