import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Copy,
  FileText,
  Hand,
  LayoutGrid,
  MessageSquare,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PenTool,
  PhoneOff,
  Play,
  ShieldCheck,
  Square,
  UserSquare2,
  Users,
  Video,
  VideoOff,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { resolveApiUrl, resolveWsUrl } from '../lib/apiUrl';
import { LiveAccessDeniedView } from '../components/live/LiveAccessDeniedView';
import { LiveWhiteboard } from '../components/live/LiveWhiteboard';
import { LiveRoomSidePanel, type SidePanelTab } from '../components/live/LiveRoomSidePanel';
import type {
  LiveAccessDenialPayload,
  LiveDocumentItem,
  LiveJoinGrantPayload,
  LiveMessageItem,
  LiveParticipantItem,
  LivePollItem,
  LiveQuestionItem,
  LiveRecordingItem,
  WhiteboardStroke,
} from '../lib/liveClass/types';

interface Props {
  sessionCode: string;
}

type StageMode = 'video' | 'whiteboard' | 'document';
type VideoLayout = 'grid' | 'speaker';
type TransportMode = 'connecting' | 'ws' | 'sse' | 'reconnecting' | 'offline';

function VideoTile({
  stream,
  muted,
  mirror,
  name,
  roleLabel,
  micEnabled,
  cameraEnabled,
  handRaised,
  screenSharing,
  isSpotlight,
  onClick,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  name: string;
  roleLabel: string;
  micEnabled: boolean;
  cameraEnabled: boolean;
  handRaised: boolean;
  screenSharing: boolean;
  isSpotlight?: boolean;
  onClick?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream, cameraEnabled, screenSharing]);

  const hasVideo = Boolean(
    stream &&
      stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
      (cameraEnabled || screenSharing)
  );

  const initials = (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      onClick={onClick}
      className={`relative rounded-xl overflow-hidden bg-[#101C3D] border transition-colors flex items-center justify-center ${
        handRaised
          ? 'border-amber-400/80'
          : micEnabled
            ? 'border-[#2563EB]/70'
            : 'border-white/10'
      } ${isSpotlight ? 'h-full w-full' : 'aspect-video w-full'} ${onClick ? 'cursor-pointer' : ''}`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`w-full h-full ${screenSharing ? 'object-contain bg-black' : 'object-cover'} ${
          mirror && !screenSharing ? 'scale-x-[-1]' : ''
        } ${hasVideo ? 'block' : 'hidden'}`}
      />

      {!hasVideo && (
        <div className="flex flex-col items-center justify-center gap-2.5 select-none px-4 text-center">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-[#102A56] to-[#2563EB] text-white font-bold text-xl sm:text-2xl flex items-center justify-center border border-white/15">
            {initials || 'LC'}
          </div>
          <p className="text-xs text-slate-300 truncate max-w-[180px]">{name}</p>
        </div>
      )}

      {/* Subtle bottom scrim for crisp legibility */}
      <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />

      <div className="absolute inset-x-2.5 bottom-2 flex items-center justify-between gap-2 text-xs text-white">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-medium truncate">{name}</span>
          <span className="text-[11px] text-slate-300 shrink-0 hidden sm:inline">
            · {roleLabel}
          </span>
          {screenSharing && (
            <span className="text-[11px] text-[#60A5FA] shrink-0">· Écran</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {handRaised && <Hand className="w-3.5 h-3.5 text-amber-400" />}
          {micEnabled ? (
            <Mic className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <MicOff className="w-3.5 h-3.5 text-red-400" />
          )}
        </div>
      </div>
    </div>
  );
}

function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(blob);
  });
}

function formatElapsed(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LiveRoomPage({ sessionCode }: Props) {
  const { authLoading, navigate, apiFetch, showToast } = useApp();

  const [joining, setJoining] = useState(true);
  const [denial, setDenial] = useState<LiveAccessDenialPayload | null>(null);
  const [grant, setGrant] = useState<LiveJoinGrantPayload | null>(null);
  const [kickedNotice, setKickedNotice] = useState<{
    title: string;
    message: string;
  } | null>(null);

  // Authoritative room state
  const [sessionStatus, setSessionStatus] = useState<string>('scheduled');
  const [isRecording, setIsRecording] = useState(false);
  const [activeRecordingId, setActiveRecordingId] = useState<number | null>(null);
  const [recordingConsentGiven, setRecordingConsentGiven] = useState(false);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [allowLearnerWhiteboard, setAllowLearnerWhiteboard] = useState(false);
  const [participants, setParticipants] = useState<LiveParticipantItem[]>([]);
  const [messages, setMessages] = useState<LiveMessageItem[]>([]);
  const [questions, setQuestions] = useState<LiveQuestionItem[]>([]);
  const [polls, setPolls] = useState<LivePollItem[]>([]);
  const [documents, setDocuments] = useState<LiveDocumentItem[]>([]);
  const [, setRecordings] = useState<LiveRecordingItem[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState<number | null>(null);
  const [activeDocViewer, setActiveDocViewer] = useState<{
    id: number;
    url: string;
    title: string;
    mimeType: string;
  } | null>(null);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStroke[]>([]);

  // Local UI & Media state
  const [stageMode, setStageMode] = useState<StageMode>('video');
  const [videoLayout, setVideoLayout] = useState<VideoLayout>('speaker');
  const [pinnedUserId, setPinnedUserId] = useState<number | null>(null);
  const [sideOpen, setSideOpen] = useState(true);
  const [sideTab, setSideTab] = useState<SidePanelTab>('chat');
  const [transport, setTransport] = useState<TransportMode>('connecting');

  const [micEnabled, setMicEnabled] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [forceMuted, setForceMuted] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Map<number, MediaStream>>(new Map());
  const [elapsedSec, setElapsedSec] = useState(0);

  // Recording consent modal for teacher/admin
  const [showRecModal, setShowRecModal] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recRetentionDays, setRecRetentionDays] = useState(90);
  const [recConsentChecked, setRecConsentChecked] = useState(false);
  const [recBusy, setRecBusy] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);

  // Refs for WebRTC / Transport / MediaRecorder
  const roomTokenRef = useRef<string>('');
  const sessionIdRef = useRef<number>(0);
  const myUserIdRef = useRef<number>(0);
  const iceServersRef = useRef<RTCIceServer[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const peersRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStartTsRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  const sendLiveFetch = useCallback(
    async <T = unknown>(url: string, init?: RequestInit): Promise<T> => {
      const headers = new Headers(init?.headers || {});
      if (roomTokenRef.current) {
        headers.set('X-Live-Room-Token', roomTokenRef.current);
      }
      return apiFetch<T>(url, { ...init, headers, requireAuth: true });
    },
    [apiFetch]
  );

  // Cleanup helpers
  const closeAllPeers = useCallback(() => {
    for (const pc of peersRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    peersRef.current.clear();
    setRemoteStreams(new Map());
  }, []);

  const stopAllLocalMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraTrackRef.current?.stop();
    localStreamRef.current = null;
    screenStreamRef.current = null;
    cameraTrackRef.current = null;
    setLocalStream(null);
    setMicEnabled(false);
    setCameraEnabled(false);
    setScreenSharing(false);
  }, []);

  const closeTransports = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (sseRef.current) {
      try {
        sseRef.current.close();
      } catch {
        // ignore
      }
      sseRef.current = null;
    }
  }, []);

  // Outbound signal via WS when open, else authenticated REST relay
  const sendSignal = useCallback(
    async (
      targetUserId: number,
      signalType: 'offer' | 'answer' | 'ice-candidate' | 'renegotiate',
      data: unknown
    ) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'webrtc:signal', targetUserId, payload: { signalType, data } }));
        return;
      }
      if (!sessionIdRef.current || !roomTokenRef.current) return;
      await fetch(resolveApiUrl(`/api/live/sessions/${sessionIdRef.current}/signal`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Live-Room-Token': roomTokenRef.current,
        },
        body: JSON.stringify({ targetUserId, signalType, data }),
      }).catch(() => {});
    },
    []
  );

  const pushMediaState = useCallback(
    async (patch: {
      micEnabled?: boolean;
      cameraEnabled?: boolean;
      screenSharing?: boolean;
      handRaised?: boolean;
    }) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'media:state', payload: patch }));
        return;
      }
      if (!sessionIdRef.current || !roomTokenRef.current) return;
      await fetch(resolveApiUrl(`/api/live/sessions/${sessionIdRef.current}/media-state`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Live-Room-Token': roomTokenRef.current,
        },
        body: JSON.stringify(patch),
      }).catch(() => {});
    },
    []
  );

  const ensurePeerConnection = useCallback(
    (remoteUserId: number): RTCPeerConnection => {
      const existing = peersRef.current.get(remoteUserId);
      if (existing && existing.connectionState !== 'closed' && existing.connectionState !== 'failed') {
        return existing;
      }
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });

      // Attach any existing local audio/video/screen tracks
      const activeLocal = localStreamRef.current;
      if (activeLocal) {
        for (const track of activeLocal.getTracks()) {
          pc.addTrack(track, activeLocal);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void sendSignal(remoteUserId, 'ice-candidate', ev.candidate.toJSON());
        }
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
        setRemoteStreams((prev) => {
          const next = new Map(prev);
          next.set(remoteUserId, remoteStream);
          return next;
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          peersRef.current.delete(remoteUserId);
          setRemoteStreams((prev) => {
            if (!prev.has(remoteUserId)) return prev;
            const next = new Map(prev);
            next.delete(remoteUserId);
            return next;
          });
        }
      };

      peersRef.current.set(remoteUserId, pc);
      return pc;
    },
    [sendSignal]
  );

  const createOfferToPeer = useCallback(
    async (remoteUserId: number) => {
      if (remoteUserId === myUserIdRef.current) return;
      try {
        const pc = ensurePeerConnection(remoteUserId);
        // Ensure we can receive audio/video even if we have not turned on our own mic/cam yet
        if (pc.getTransceivers().length === 0) {
          pc.addTransceiver('audio', { direction: 'recvonly' });
          pc.addTransceiver('video', { direction: 'recvonly' });
        }
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal(remoteUserId, 'offer', pc.localDescription);
      } catch {
        // Ignore transient negotiation race
      }
    },
    [ensurePeerConnection, sendSignal]
  );

  const syncLocalTracksToPeers = useCallback(async () => {
    const stream = localStreamRef.current;
    for (const [remoteId, pc] of peersRef.current.entries()) {
      if (pc.connectionState === 'closed') continue;
      const senders = pc.getSenders();
      if (stream) {
        for (const track of stream.getTracks()) {
          const matched = senders.find((s) => s.track && s.track.kind === track.kind);
          if (matched) {
            await matched.replaceTrack(track).catch(() => {});
          } else {
            pc.addTrack(track, stream);
          }
        }
      }
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal(remoteId, 'offer', pc.localDescription);
      } catch {
        // ignore
      }
    }
  }, [sendSignal]);

  const handleServerEvent = useCallback(
    async (evt: { type: string; payload?: unknown }) => {
      if (!evt || typeof evt.type !== 'string') return;
      const p = (evt.payload || {}) as Record<string, unknown>;

      switch (evt.type) {
        case 'room:sync': {
          if (Array.isArray(p.participants)) {
            setParticipants(p.participants as LiveParticipantItem[]);
          }
          if (Array.isArray(p.whiteboardStrokes)) {
            setWhiteboardStrokes(p.whiteboardStrokes as WhiteboardStroke[]);
          }
          const activePeerIds = Array.isArray(p.activePeerIds) ? (p.activePeerIds as number[]) : [];
          for (const pid of activePeerIds) {
            if (pid !== myUserIdRef.current && myUserIdRef.current < pid) {
              void createOfferToPeer(pid);
            }
          }
          break;
        }
        case 'participant:joined': {
          if (Array.isArray(p.participants)) {
            setParticipants(p.participants as LiveParticipantItem[]);
          }
          const joinedId = Number(p.userId);
          if (joinedId && joinedId !== myUserIdRef.current && myUserIdRef.current < joinedId) {
            void createOfferToPeer(joinedId);
          }
          break;
        }
        case 'participant:updated': {
          if (Array.isArray(p.participants)) {
            setParticipants(p.participants as LiveParticipantItem[]);
          }
          break;
        }
        case 'participant:left': {
          if (Array.isArray(p.participants)) {
            setParticipants(p.participants as LiveParticipantItem[]);
          }
          const leftId = Number(p.userId);
          const pc = peersRef.current.get(leftId);
          if (pc) {
            pc.close();
            peersRef.current.delete(leftId);
          }
          setRemoteStreams((prev) => {
            if (!prev.has(leftId)) return prev;
            const next = new Map(prev);
            next.delete(leftId);
            return next;
          });
          break;
        }
        case 'webrtc:signal': {
          const fromUserId = Number(p.fromUserId);
          const signalType = String(p.signalType || '');
          const data = p.data;
          if (!fromUserId || fromUserId === myUserIdRef.current) return;
          try {
            const pc = ensurePeerConnection(fromUserId);
            if (signalType === 'offer' && data) {
              await pc.setRemoteDescription(new RTCSessionDescription(data as RTCSessionDescriptionInit));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await sendSignal(fromUserId, 'answer', pc.localDescription);
            } else if (signalType === 'answer' && data) {
              if (pc.signalingState === 'have-local-offer') {
                await pc.setRemoteDescription(
                  new RTCSessionDescription(data as RTCSessionDescriptionInit)
                );
              }
            } else if (signalType === 'ice-candidate' && data) {
              await pc.addIceCandidate(new RTCIceCandidate(data as RTCIceCandidateInit));
            }
          } catch {
            // Ignore transient ICE/SDP mismatch during renegotiation
          }
          break;
        }
        case 'chat:message': {
          const item = p as unknown as LiveMessageItem;
          setMessages((prev) => (prev.some((m) => m.id === item.id) ? prev : [...prev, item]));
          break;
        }
        case 'chat:deleted': {
          const msgId = Number(p.messageId);
          setMessages((prev) => prev.filter((m) => m.id !== msgId));
          break;
        }
        case 'question:updated': {
          if (sessionIdRef.current) {
            sendLiveFetch<{ questions: LiveQuestionItem[] }>(
              `/api/live/sessions/${sessionIdRef.current}/questions`
            )
              .then((r) => setQuestions(r.questions))
              .catch(() => {});
          }
          break;
        }
        case 'poll:updated': {
          if (sessionIdRef.current) {
            sendLiveFetch<{ polls: LivePollItem[] }>(
              `/api/live/sessions/${sessionIdRef.current}/polls`
            )
              .then((r) => setPolls(r.polls))
              .catch(() => {});
          }
          break;
        }
        case 'document:updated': {
          if (Array.isArray(p.documents)) {
            setDocuments(p.documents as LiveDocumentItem[]);
          }
          if (p.activeDocumentId !== undefined) {
            setActiveDocumentId((p.activeDocumentId as number | null) ?? null);
          }
          break;
        }
        case 'whiteboard:stroke': {
          const st = p as unknown as WhiteboardStroke;
          setWhiteboardStrokes((prev) => (prev.some((x) => x.id === st.id) ? prev : [...prev, st]));
          break;
        }
        case 'whiteboard:undo': {
          const strokeId = String(p.strokeId || '');
          setWhiteboardStrokes((prev) => prev.filter((x) => x.id !== strokeId));
          break;
        }
        case 'whiteboard:clear': {
          setWhiteboardStrokes([]);
          break;
        }
        case 'recording:updated': {
          setIsRecording(Boolean(p.isRecording));
          setActiveRecordingId((p.activeRecordingId as number | null) ?? null);
          if (Array.isArray(p.recordings)) setRecordings(p.recordings as LiveRecordingItem[]);
          break;
        }
        case 'session:updated': {
          if (typeof p.status === 'string') setSessionStatus(p.status);
          if (typeof p.chatEnabled === 'boolean') setChatEnabled(p.chatEnabled);
          if (typeof p.allowLearnerWhiteboard === 'boolean') {
            setAllowLearnerWhiteboard(p.allowLearnerWhiteboard);
          }
          break;
        }
        case 'moderation:force_mute': {
          const locked = Boolean(p.forceMuted);
          setForceMuted(locked);
          if (locked) {
            localStreamRef.current?.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
            setMicEnabled(false);
            showToast('Votre microphone a été désactivé par le formateur.', 'info');
          } else {
            showToast('Le formateur vous autorise à réactiver votre microphone.', 'success');
          }
          break;
        }
        case 'moderation:kicked':
        case 'moderation:banned': {
          stopAllLocalMedia();
          closeAllPeers();
          closeTransports();
          setKickedNotice({
            title:
              evt.type === 'moderation:banned'
                ? 'Accès bloqué par la modération'
                : 'Vous avez été exclu(e) de cette session',
            message: `Motif journalisé : ${String(p.reason || 'Perturbation signalée.')}`,
          });
          break;
        }
        case 'session:ended': {
          stopAllLocalMedia();
          closeAllPeers();
          closeTransports();
          setKickedNotice({
            title: p.cancelled ? 'Session annulée' : 'Cours terminé',
            message: p.cancelled
              ? 'Cette session a été annulée par l’équipe pédagogique.'
              : 'L’enseignant a clôturé cette visioconférence. Merci pour votre participation.',
          });
          break;
        }
        default:
          break;
      }
    },
    [
      closeAllPeers,
      closeTransports,
      createOfferToPeer,
      ensurePeerConnection,
      sendLiveFetch,
      sendSignal,
      showToast,
      stopAllLocalMedia,
    ]
  );

  // Connect real-time transport: try same-port WebSocket /ws/live-class, seamlessly fall back to SSE stream
  const connectRealtime = useCallback(
    (sessionId: number, token: string, preferSse = false) => {
      if (unmountedRef.current) return;
      closeTransports();

      const startSse = () => {
        if (unmountedRef.current) return;
        setTransport('connecting');
        const es = new EventSource(
          resolveApiUrl(`/api/live/sessions/${sessionId}/events?token=${encodeURIComponent(token)}`)
        );
        sseRef.current = es;
        es.onopen = () => {
          if (!unmountedRef.current) setTransport('sse');
        };
        es.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(ev.data) as { type: string; payload?: unknown };
            void handleServerEvent(parsed);
          } catch {
            // ignore
          }
        };
        es.onerror = () => {
          if (unmountedRef.current) return;
          setTransport('reconnecting');
        };
      };

      if (preferSse || typeof WebSocket === 'undefined') {
        startSse();
        return;
      }

      const wsUrl = resolveWsUrl(
        `/ws/live-class?sessionId=${sessionId}&token=${encodeURIComponent(token)}`
      );
      let opened = false;
      setTransport('connecting');

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        const openTimeout = window.setTimeout(() => {
          if (!opened && ws.readyState !== WebSocket.OPEN) {
            try {
              ws.close();
            } catch {
              // ignore
            }
            startSse();
          }
        }, 3500);

        ws.onopen = () => {
          opened = true;
          window.clearTimeout(openTimeout);
          if (!unmountedRef.current) setTransport('ws');
        };

        ws.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(String(ev.data)) as { type: string; payload?: unknown };
            void handleServerEvent(parsed);
          } catch {
            // ignore
          }
        };

        ws.onclose = (ev) => {
          window.clearTimeout(openTimeout);
          if (unmountedRef.current) return;
          if (ev.code === 4003 || ev.code === 4009) return;
          if (!opened) {
            // Proxy didn't upgrade WebSocket -> seamless SSE real-time fallback!
            startSse();
          } else {
            setTransport('reconnecting');
            reconnectTimerRef.current = window.setTimeout(() => {
              connectRealtime(sessionId, roomTokenRef.current, false);
            }, 2500);
          }
        };

        ws.onerror = () => {
          // Handled cleanly in onclose -> SSE fallback
        };
      } catch {
        startSse();
      }
    },
    [closeTransports, handleServerEvent]
  );

  // Authoritative server-side join check
  const performJoin = useCallback(async () => {
    setJoining(true);
    setDenial(null);
    try {
      const headers = new Headers({ 'Content-Type': 'application/json' });
      const { auth } = await import('../lib/firebase');
      if (auth.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${idToken}`);
      }
      const res = await fetch(
        resolveApiUrl(`/api/live/sessions/${encodeURIComponent(sessionCode)}/join`),
        {
        method: 'POST',
        headers,
      });
      const body = await res.json();
      if (!res.ok || !body?.allowed) {
        setDenial(
          body?.allowed === false
            ? (body as LiveAccessDenialPayload)
            : {
                allowed: false,
                reasonCode: res.status === 401 ? 'UNAUTHENTICATED' : 'NOT_ENROLLED',
                standardMessage:
                  body?.error ||
                  'Accès non autorisé à cette salle.\n\nCette visioconférence est réservée aux apprenants inscrits à la formation concernée.',
                aiGuardMessage:
                  'Bonjour ! Votre compte ne dispose pas actuellement des autorisations requises pour ouvrir cette salle.',
                authorizedCourses: [],
              }
        );
        setGrant(null);
        return;
      }

      const payload = body as LiveJoinGrantPayload;
      roomTokenRef.current = payload.roomToken;
      sessionIdRef.current = payload.session.id;
      myUserIdRef.current = payload.me.userId;
      iceServersRef.current = payload.iceServers;

      setGrant(payload);
      setSessionStatus(payload.session.status);
      setIsRecording(payload.session.isRecording);
      setRecordingConsentGiven(payload.me.recordingConsentGiven);
      setChatEnabled(payload.session.chatEnabled);
      setAllowLearnerWhiteboard(payload.session.allowLearnerWhiteboard);
      setForceMuted(payload.me.forceMuted);
      setParticipants(payload.participants);
      setMessages(payload.messages);
      setQuestions(payload.questions);
      setPolls(payload.polls);
      setDocuments(payload.documents);
      setRecordings(payload.recordings);
      setActiveDocumentId(payload.session.activeDocumentId);
      setWhiteboardStrokes(payload.whiteboardStrokes || []);

      connectRealtime(payload.session.id, payload.roomToken, false);
    } catch {
      setDenial({
        allowed: false,
        reasonCode: 'SESSION_NOT_FOUND',
        standardMessage: 'Impossible de contacter le serveur de vérification. Vérifiez votre connexion.',
        aiGuardMessage: 'Vérifiez votre connexion Internet puis réessayez d’ouvrir la salle.',
        authorizedCourses: [],
      });
    } finally {
      setJoining(false);
    }
  }, [sessionCode, connectRealtime]);

  useEffect(() => {
    unmountedRef.current = false;
    if (!authLoading) {
      void performJoin();
    }
    return () => {
      unmountedRef.current = true;
      const sid = sessionIdRef.current;
      const tok = roomTokenRef.current;
      if (sid && tok) {
        fetch(resolveApiUrl(`/api/live/sessions/${sid}/leave`), {
          method: 'POST',
          headers: { 'X-Live-Room-Token': tok },
          keepalive: true,
        }).catch(() => {});
      }
      stopAllLocalMedia();
      closeAllPeers();
      closeTransports();
    };
  }, [authLoading, performJoin, stopAllLocalMedia, closeAllPeers, closeTransports]);

  // Periodic room token refresh every 20 minutes while inside the room
  useEffect(() => {
    if (!grant) return;
    const t = window.setInterval(async () => {
      try {
        const refreshed = await apiFetch<{ roomToken: string }>(
          `/api/live/sessions/${grant.session.id}/refresh-token`,
          { method: 'POST', requireAuth: true }
        );
        roomTokenRef.current = refreshed.roomToken;
      } catch {
        // Ignore transient network hiccup
      }
    }, 20 * 60_000);
    return () => window.clearInterval(t);
  }, [grant, apiFetch]);

  // Session elapsed clock + recording timer
  useEffect(() => {
    if (!grant) return;
    const t = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        setRecSeconds(Math.floor((Date.now() - recStartTsRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [grant]);

  // Load presented document securely when activeDocumentId changes
  useEffect(() => {
    if (!activeDocumentId || !grant) {
      setActiveDocViewer(null);
      return;
    }
    const doc = documents.find((d) => d.id === activeDocumentId);
    if (!doc) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ url: string; mimeType: string }>(
          `/api/live/documents/${doc.id}/token`,
          { method: 'POST', requireAuth: true }
        );
        if (!cancelled) {
          setActiveDocViewer({
            id: doc.id,
            url: resolveApiUrl(res.url),
            title: doc.title,
            mimeType: res.mimeType,
          });
          setStageMode('document');
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDocumentId, documents, grant, apiFetch]);

  // Collapse side panel by default on mobile screens
  useEffect(() => {
    if (window.innerWidth < 1024) setSideOpen(false);
  }, []);

  // =========================================================================
  // REAL MEDIA CONTROLS (Microphone, Camera, Screen Share)
  // =========================================================================
  const toggleMic = async () => {
    if (forceMuted && !grant?.isModerator) {
      showToast('Votre micro est temporairement désactivé par le formateur.', 'error');
      return;
    }
    setMediaNotice(null);
    if (micEnabled) {
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      setMicEnabled(false);
      await pushMediaState({ micEnabled: false });
      return;
    }

    const existingAudio = localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live');
    if (existingAudio) {
      existingAudio.enabled = true;
      setMicEnabled(true);
      await pushMediaState({ micEnabled: true });
      return;
    }

    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const track = audioStream.getAudioTracks()[0];
      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream([track]);
      } else {
        localStreamRef.current.addTrack(track);
      }
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      setMicEnabled(true);
      await syncLocalTracksToPeers();
      await pushMediaState({ micEnabled: true });
    } catch {
      setMediaNotice(
        'Accès au microphone refusé ou indisponible. Vérifiez les autorisations de votre navigateur.'
      );
    }
  };

  const toggleCamera = async () => {
    setMediaNotice(null);
    if (cameraEnabled) {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        if (t !== screenStreamRef.current?.getVideoTracks()[0]) {
          t.enabled = false;
        }
      });
      setCameraEnabled(false);
      await pushMediaState({ cameraEnabled: false });
      return;
    }

    const existingCam = cameraTrackRef.current;
    if (existingCam && existingCam.readyState === 'live') {
      existingCam.enabled = true;
      if (!screenSharing) {
        const s = localStreamRef.current || new MediaStream();
        if (!s.getVideoTracks().includes(existingCam)) s.addTrack(existingCam);
        localStreamRef.current = s;
        setLocalStream(new MediaStream(s.getTracks()));
      }
      setCameraEnabled(true);
      await pushMediaState({ cameraEnabled: true });
      return;
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const track = camStream.getVideoTracks()[0];
      cameraTrackRef.current = track;
      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream([track]);
      } else if (!screenSharing) {
        localStreamRef.current.getVideoTracks().forEach((old) => localStreamRef.current?.removeTrack(old));
        localStreamRef.current.addTrack(track);
      }
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      setCameraEnabled(true);
      await syncLocalTracksToPeers();
      await pushMediaState({ cameraEnabled: true });
    } catch {
      setMediaNotice(
        'Accès à la caméra refusé ou aucun périphérique vidéo détecté. Vous pouvez continuer en audio ou par chat.'
      );
    }
  };

  const stopScreenShare = useCallback(async () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        if (t !== cameraTrackRef.current) localStreamRef.current?.removeTrack(t);
      });
      if (cameraTrackRef.current && cameraTrackRef.current.readyState === 'live') {
        localStreamRef.current.addTrack(cameraTrackRef.current);
      }
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
    }
    setScreenSharing(false);
    await syncLocalTracksToPeers();
    await pushMediaState({ screenSharing: false });
  }, [pushMediaState, syncLocalTracksToPeers]);

  const toggleScreenShare = async () => {
    setMediaNotice(null);
    if (screenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Le partage d’écran n’est pas supporté par ce navigateur.');
      return;
    }
    try {
      const disp = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const dispTrack = disp.getVideoTracks()[0];
      screenStreamRef.current = disp;
      dispTrack.onended = () => {
        void stopScreenShare();
      };
      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream([dispTrack]);
      } else {
        localStreamRef.current.getVideoTracks().forEach((old) => {
          localStreamRef.current?.removeTrack(old);
        });
        localStreamRef.current.addTrack(dispTrack);
      }
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      setScreenSharing(true);
      setStageMode('video');
      setPinnedUserId(myUserIdRef.current);
      await syncLocalTracksToPeers();
      await pushMediaState({ screenSharing: true });
    } catch {
      // User cancelled screen picker
    }
  };

  const toggleHand = async () => {
    const next = !handRaised;
    setHandRaised(next);
    await pushMediaState({ handRaised: next });
  };

  // =========================================================================
  // CONSENT-BASED RECORDING (MediaRecorder -> Private Server Storage)
  // =========================================================================
  const handleStartRecording = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grant || !recConsentChecked || recBusy) return;
    setRecBusy(true);
    try {
      const res = await sendLiveFetch<{ recording: { id: number } }>(
        `/api/live/sessions/${grant.session.id}/recordings/start`,
        {
          method: 'POST',
          body: JSON.stringify({
            consentConfirmed: true,
            title: recTitle.trim() || `${grant.session.title} — ${new Date().toLocaleDateString('fr-FR')}`,
            retentionDays: recRetentionDays,
          }),
        }
      );
      setActiveRecordingId(res.recording.id);
      setIsRecording(true);
      setShowRecModal(false);

      // Start local MediaRecorder if an active video/audio stream exists
      const captureSource = localStreamRef.current;
      if (captureSource && captureSource.getTracks().length > 0 && typeof MediaRecorder !== 'undefined') {
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : MediaRecorder.isTypeSupported('video/webm')
            ? 'video/webm'
            : '';
        const recorder = mime
          ? new MediaRecorder(captureSource, { mimeType: mime, videoBitsPerSecond: 600_000 })
          : new MediaRecorder(captureSource);
        recChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
        };
        recorder.start(2000);
        recorderRef.current = recorder;
        recStartTsRef.current = Date.now();
        setRecSeconds(0);
      } else {
        showToast(
          'Enregistrement signalé aux participants. Activez votre micro, caméra ou partage d’écran pour capturer le flux vidéo.',
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de démarrer l’enregistrement.', 'error');
    } finally {
      setRecBusy(false);
    }
  };

  const handleStopRecording = async () => {
    if (!grant || recBusy) return;
    setRecBusy(true);
    try {
      let fileBase64: string | undefined;
      let storedFileId: number | undefined;
      let mimeType = 'video/webm';
      const durationSeconds = recStartTsRef.current
        ? Math.max(1, Math.floor((Date.now() - recStartTsRef.current) / 1000))
        : 0;

      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        const rec = recorderRef.current;
        await new Promise<void>((resolve) => {
          rec.onstop = () => resolve();
          rec.stop();
        });
        mimeType = (rec.mimeType || 'video/webm').split(';')[0].trim() || 'video/webm';
        const blob = new Blob(recChunksRef.current, { type: mimeType });
        if (blob.size > 0) {
          const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogv' : 'webm';
          const fileName = `ludo-live-${grant.session.sessionCode}.${ext}`;

          // 1. Prefer direct Google Cloud Storage signed PUT URL (supports large videos up to 500 MiB)
          try {
            const ticket = await sendLiveFetch<{
              mode: 'gcs_signed_url' | 'inline_base64';
              storedFileId?: number;
              uploadUrl?: string;
              requiredHeaders?: Record<string, string>;
              maxInlineBytes?: number;
            }>(`/api/live/sessions/${grant.session.id}/recordings/upload-url`, {
              method: 'POST',
              body: JSON.stringify({
                recordingId: activeRecordingId || undefined,
                fileName,
                mimeType,
                sizeBytes: blob.size,
              }),
            });

            if (ticket.mode === 'gcs_signed_url' && ticket.uploadUrl && ticket.storedFileId) {
              const putRes = await fetch(ticket.uploadUrl, {
                method: 'PUT',
                headers: ticket.requiredHeaders || { 'Content-Type': mimeType },
                body: blob,
              });
              if (!putRes.ok) {
                throw new Error(`Échec du transfert direct GCS (HTTP ${putRes.status}).`);
              }
              storedFileId = ticket.storedFileId;
            }
          } catch (directErr) {
            console.warn('[live-recording] Direct GCS upload skipped:', directErr);
          }

          // 2. Fallback to inline base64 (safe under Cloud Run 32 MiB HTTP/1.1 request body cap)
          const maxInlineBytes = 22 * 1024 * 1024;
          if (!storedFileId) {
            if (blob.size <= maxInlineBytes) {
              fileBase64 = await fileToBase64(blob);
            } else {
              showToast(
                'Fichier > 22 Mo et URL signée GCS indisponible : téléchargement local proposé.',
                'info'
              );
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = fileName;
              document.body.appendChild(a);
              a.click();
              a.remove();
            }
          }
        }
        recorderRef.current = null;
        recChunksRef.current = [];
      }

      const res = await sendLiveFetch<{ savedReady: boolean; recordings: LiveRecordingItem[] }>(
        `/api/live/sessions/${grant.session.id}/recordings/stop`,
        {
          method: 'POST',
          body: JSON.stringify({
            recordingId: activeRecordingId || undefined,
            mimeType,
            durationSeconds,
            retentionDays: recRetentionDays,
            fileBase64,
            storedFileId,
          }),
        }
      );
      setIsRecording(false);
      setActiveRecordingId(null);
      setRecSeconds(0);
      setRecordings(res.recordings || []);
      showToast(
        res.savedReady
          ? 'Enregistrement sauvegardé de manière sécurisée pour la formation.'
          : 'Enregistrement arrêté.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de l’arrêt.', 'error');
    } finally {
      setRecBusy(false);
    }
  };

  const handleLeave = async () => {
    if (grant) {
      await sendLiveFetch(`/api/live/sessions/${grant.session.id}/leave`, { method: 'POST' }).catch(
        () => {}
      );
    }
    stopAllLocalMedia();
    closeAllPeers();
    closeTransports();
    navigate(grant?.roomRole === 'teacher' ? '/live/enseignant' : '/live');
  };

  const handleStartSession = async () => {
    if (!grant) return;
    try {
      await apiFetch(`/api/live/sessions/${grant.session.id}/start`, {
        method: 'POST',
        requireAuth: true,
      });
      setSessionStatus('live');
      showToast('Cours démarré ! Les apprenants inscrits ont été notifiés.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de démarrer.', 'error');
    }
  };

  const handleEndSession = async () => {
    if (!grant) return;
    try {
      await apiFetch(`/api/live/sessions/${grant.session.id}/end`, {
        method: 'POST',
        requireAuth: true,
      });
      showToast('Session terminée et présences clôturées.', 'info');
      navigate(grant.roomRole === 'admin' ? '/admin' : '/live/enseignant');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de terminer.', 'error');
    }
  };

  // Connected tiles list (strictly deduplicated by userId — Scenario H!)
  const connectedTiles = useMemo(() => {
    if (!grant) return [];
    const byId = new Map<number, LiveParticipantItem>();
    for (const p of participants) {
      if (p.connectionStatus === 'connected' || p.userId === grant.me.userId) {
        byId.set(p.userId, p);
      }
    }
    if (!byId.has(grant.me.userId)) {
      byId.set(grant.me.userId, {
        id: 0,
        sessionId: grant.session.id,
        userId: grant.me.userId,
        fullName: grant.me.fullName,
        roomRole: grant.me.roomRole,
        connectionStatus: 'connected',
        micEnabled,
        cameraEnabled,
        screenSharing,
        handRaised,
        handRaisedAt: null,
        forceMuted,
        isKicked: false,
        kickedUntil: null,
        isBanned: false,
        recordingConsentGiven,
        reconnectCount: grant.me.reconnectCount,
        lastJoinedAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
      });
    }
    return Array.from(byId.values()).sort((a, b) => {
      if (a.screenSharing !== b.screenSharing) return a.screenSharing ? -1 : 1;
      const roleRank = (r: string) => (r === 'teacher' ? 0 : r === 'admin' ? 1 : 2);
      if (roleRank(a.roomRole) !== roleRank(b.roomRole)) return roleRank(a.roomRole) - roleRank(b.roomRole);
      if (a.userId === grant.me.userId) return -1;
      if (b.userId === grant.me.userId) return 1;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [
    grant,
    participants,
    micEnabled,
    cameraEnabled,
    screenSharing,
    handRaised,
    forceMuted,
    recordingConsentGiven,
  ]);

  const spotlightTile = useMemo(() => {
    if (connectedTiles.length === 0) return null;
    if (pinnedUserId) {
      const found = connectedTiles.find((t) => t.userId === pinnedUserId);
      if (found) return found;
    }
    return connectedTiles[0];
  }, [connectedTiles, pinnedUserId]);

  const gridColsClass =
    connectedTiles.length <= 1
      ? 'grid-cols-1 max-w-4xl mx-auto'
      : connectedTiles.length === 2
        ? 'grid-cols-1 md:grid-cols-2'
        : connectedTiles.length <= 4
          ? 'grid-cols-1 sm:grid-cols-2'
          : connectedTiles.length <= 9
            ? 'grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4';

  // Render loading state
  if (authLoading || joining) {
    return (
      <div className="min-h-screen bg-[#070D1F] text-white flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-[#102A56] border border-[#2563EB]/40 flex items-center justify-center">
          <ShieldCheck className="w-6 h-6 text-[#60A5FA] animate-pulse" />
        </div>
        <div className="text-center space-y-1">
          <p className="text-base font-semibold">Vérification sécurisée de votre accès…</p>
          <p className="text-xs text-slate-400">
            Contrôle serveur de vos inscriptions, horaires et jeton temporaire de salle.
          </p>
        </div>
      </div>
    );
  }

  // Render Access Denied / LUDO AI CLASS GUARD Gate
  if (denial || !grant) {
    return (
      <LiveAccessDeniedView
        denial={
          denial || {
            allowed: false,
            reasonCode: 'NOT_ENROLLED',
            standardMessage: 'Accès non autorisé à cette salle.',
            aiGuardMessage: 'Votre compte ne dispose pas des droits requis.',
            authorizedCourses: [],
          }
        }
        requestedCode={sessionCode}
        onRetry={() => void performJoin()}
      />
    );
  }

  // Render kicked / session ended screen
  if (kickedNotice) {
    return (
      <div className="min-h-screen bg-[#070D1F] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0E1938] border border-white/15 rounded-2xl p-8 text-center space-y-5">
          <h1 className="text-xl font-bold">{kickedNotice.title}</h1>
          <p className="text-sm text-slate-300 leading-relaxed">{kickedNotice.message}</p>
          <button
            type="button"
            onClick={() => navigate('/live')}
            className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-semibold text-white cursor-pointer"
          >
            Revenir à Mes cours en direct
          </button>
        </div>
      </div>
    );
  }

  const formatTileRole = (r: string) =>
    r === 'teacher' ? 'Enseignant' : r === 'admin' ? 'Superviseur' : r === 'guest' ? 'Invité' : 'Apprenant';

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#070D1F] text-white flex flex-col select-none">
      {/* Sober top header */}
      <header className="h-14 shrink-0 px-3 sm:px-5 bg-[#0B1537] border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-bold tracking-tight text-[#60A5FA] whitespace-nowrap shrink-0">
            LUDO LIVE
          </span>
          <span className="text-white/20 hidden sm:inline" aria-hidden="true">|</span>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-white truncate">{grant.session.title}</h1>
            <p className="text-[11px] text-slate-400 truncate hidden sm:block">
              {grant.session.courseTitle} · {grant.session.sessionCode}
              {grant.isAdminSupervision ? ' · Mode supervision journalisé' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Visible recording indicator */}
          {isRecording && (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-red-600/20 border border-red-500/40 text-xs text-red-200">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
              <span className="font-semibold hidden sm:inline">Enregistrement</span>
              {recSeconds > 0 && (
                <span className="font-mono tabular-nums text-[11px]">{formatElapsed(recSeconds)}</span>
              )}
              {!grant.isModerator && !recordingConsentGiven && (
                <button
                  type="button"
                  onClick={async () => {
                    await sendLiveFetch(`/api/live/sessions/${grant.session.id}/consent`, {
                      method: 'POST',
                      body: JSON.stringify({ consented: true }),
                    });
                    setRecordingConsentGiven(true);
                    showToast('Consentement d’enregistrement enregistré.', 'success');
                  }}
                  className="ml-1 underline text-white text-[11px] cursor-pointer"
                >
                  J’accepte
                </button>
              )}
              {!grant.isModerator && recordingConsentGiven && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </div>
          )}

          {/* Live session status & elapsed */}
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
            <span
              className={`inline-flex items-center gap-1.5 font-sans font-medium ${
                sessionStatus === 'live' ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {sessionStatus === 'live' ? 'En direct' : 'Salle d’attente'}
            </span>
            <span className="text-white/20">·</span>
            <span>{formatElapsed(elapsedSec)}</span>
          </div>

          {/* Real connection transport status */}
          <div
            title={
              transport === 'ws'
                ? 'Signalisation temps réel WebSocket active'
                : transport === 'sse'
                  ? 'Signalisation temps réel SSE active'
                  : 'Reconnexion en cours'
            }
            className="inline-flex items-center gap-1 text-[11px] text-slate-300"
          >
            {transport === 'ws' || transport === 'sse' ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            )}
            <span className="hidden lg:inline">
              {transport === 'ws'
                ? 'Connecté'
                : transport === 'sse'
                  ? 'Connecté'
                  : 'Reconnexion…'}
            </span>
          </div>

          {/* Copy room code */}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(grant.session.sessionCode).catch(() => {});
              showToast(`Code copié : ${grant.session.sessionCode}`, 'info');
            }}
            title="Copier le code de session"
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          {/* Layout switch */}
          {stageMode === 'video' && (
            <button
              type="button"
              onClick={() => setVideoLayout((v) => (v === 'grid' ? 'speaker' : 'grid'))}
              title={videoLayout === 'grid' ? 'Mode intervenant principal' : 'Mode grille'}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer whitespace-nowrap"
            >
              {videoLayout === 'grid' ? (
                <>
                  <UserSquare2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Intervenant</span>
                </>
              ) : (
                <>
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grille</span>
                </>
              )}
            </button>
          )}

          {/* Teacher start / end session */}
          {grant.isModerator && sessionStatus === 'scheduled' && (
            <button
              type="button"
              onClick={() => void handleStartSession()}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Démarrer</span>
            </button>
          )}
          {grant.isModerator && sessionStatus === 'live' && (
            <button
              type="button"
              onClick={() => void handleEndSession()}
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg bg-red-600/85 hover:bg-red-600 text-white cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3" />
              <span>Terminer</span>
            </button>
          )}
        </div>
      </header>

      {/* Optional subtle device permission banner */}
      {mediaNotice && (
        <div className="px-4 py-2 bg-amber-500/20 border-b border-amber-400/30 text-xs text-amber-100 flex items-center justify-between gap-3">
          <span>{mediaNotice}</span>
          <button
            type="button"
            onClick={() => setMediaNotice(null)}
            className="text-amber-200 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace: Video / Whiteboard / Presented PDF + Optional Side Panel */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <main className="flex-1 min-w-0 min-h-0 flex flex-col p-3 sm:p-4 gap-3 overflow-hidden">
          {/* Quick stage switcher tabs when whiteboard or document is available */}
          {(stageMode !== 'video' || activeDocViewer) && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setStageMode('video')}
                className={`h-8 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  stageMode === 'video'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
              >
                Vidéo ({connectedTiles.length})
              </button>
              <button
                type="button"
                onClick={() => setStageMode('whiteboard')}
                className={`h-8 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  stageMode === 'whiteboard'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
              >
                Tableau blanc
              </button>
              {activeDocViewer && (
                <button
                  type="button"
                  onClick={() => setStageMode('document')}
                  className={`h-8 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer truncate max-w-[220px] ${
                    stageMode === 'document'
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  Support : {activeDocViewer.title}
                </button>
              )}
            </div>
          )}

          {/* VIDEO STAGE */}
          {stageMode === 'video' && (
            <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto">
              {videoLayout === 'speaker' && spotlightTile ? (
                <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
                  <div className="flex-1 min-h-[260px] lg:min-h-0">
                    <VideoTile
                      isSpotlight
                      stream={
                        spotlightTile.userId === grant.me.userId
                          ? localStream
                          : remoteStreams.get(spotlightTile.userId) || null
                      }
                      muted={spotlightTile.userId === grant.me.userId}
                      mirror={spotlightTile.userId === grant.me.userId}
                      name={
                        spotlightTile.userId === grant.me.userId
                          ? `${spotlightTile.fullName} (Vous)`
                          : spotlightTile.fullName
                      }
                      roleLabel={formatTileRole(spotlightTile.roomRole)}
                      micEnabled={
                        spotlightTile.userId === grant.me.userId
                          ? micEnabled
                          : spotlightTile.micEnabled
                      }
                      cameraEnabled={
                        spotlightTile.userId === grant.me.userId
                          ? cameraEnabled
                          : spotlightTile.cameraEnabled
                      }
                      handRaised={
                        spotlightTile.userId === grant.me.userId
                          ? handRaised
                          : spotlightTile.handRaised
                      }
                      screenSharing={
                        spotlightTile.userId === grant.me.userId
                          ? screenSharing
                          : spotlightTile.screenSharing
                      }
                    />
                  </div>
                  {connectedTiles.length > 1 && (
                    <div className="flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto lg:w-56 shrink-0 pb-1 lg:pb-0">
                      {connectedTiles
                        .filter((t) => t.userId !== spotlightTile.userId)
                        .map((tile) => (
                          <div key={tile.userId} className="w-40 lg:w-full shrink-0">
                            <VideoTile
                              stream={
                                tile.userId === grant.me.userId
                                  ? localStream
                                  : remoteStreams.get(tile.userId) || null
                              }
                              muted={tile.userId === grant.me.userId}
                              mirror={tile.userId === grant.me.userId}
                              name={
                                tile.userId === grant.me.userId
                                  ? `${tile.fullName} (Vous)`
                                  : tile.fullName
                              }
                              roleLabel={formatTileRole(tile.roomRole)}
                              micEnabled={
                                tile.userId === grant.me.userId ? micEnabled : tile.micEnabled
                              }
                              cameraEnabled={
                                tile.userId === grant.me.userId
                                  ? cameraEnabled
                                  : tile.cameraEnabled
                              }
                              handRaised={
                                tile.userId === grant.me.userId ? handRaised : tile.handRaised
                              }
                              screenSharing={
                                tile.userId === grant.me.userId
                                  ? screenSharing
                                  : tile.screenSharing
                              }
                              onClick={() => setPinnedUserId(tile.userId)}
                            />
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className={`grid ${gridColsClass} gap-3 w-full my-auto`}>
                  {connectedTiles.map((tile) => (
                    <VideoTile
                      key={tile.userId}
                      stream={
                        tile.userId === grant.me.userId
                          ? localStream
                          : remoteStreams.get(tile.userId) || null
                      }
                      muted={tile.userId === grant.me.userId}
                      mirror={tile.userId === grant.me.userId}
                      name={
                        tile.userId === grant.me.userId
                          ? `${tile.fullName} (Vous)`
                          : tile.fullName
                      }
                      roleLabel={formatTileRole(tile.roomRole)}
                      micEnabled={tile.userId === grant.me.userId ? micEnabled : tile.micEnabled}
                      cameraEnabled={
                        tile.userId === grant.me.userId ? cameraEnabled : tile.cameraEnabled
                      }
                      handRaised={tile.userId === grant.me.userId ? handRaised : tile.handRaised}
                      screenSharing={
                        tile.userId === grant.me.userId ? screenSharing : tile.screenSharing
                      }
                      onClick={() => {
                        setPinnedUserId(tile.userId);
                        setVideoLayout('speaker');
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* WHITEBOARD STAGE */}
          {stageMode === 'whiteboard' && (
            <div className="flex-1 min-h-0">
              <LiveWhiteboard
                strokes={whiteboardStrokes}
                canDraw={grant.isModerator || allowLearnerWhiteboard}
                isModerator={grant.isModerator}
                authorId={grant.me.userId}
                authorName={grant.me.fullName}
                allowLearnerWhiteboard={allowLearnerWhiteboard}
                onAddStroke={(stroke) => {
                  setWhiteboardStrokes((prev) =>
                    prev.some((s) => s.id === stroke.id) ? prev : [...prev, stroke]
                  );
                  if (wsRef.current?.readyState === WebSocket.OPEN) {
                    wsRef.current.send(JSON.stringify({ type: 'whiteboard:stroke', payload: stroke }));
                  } else {
                    void sendLiveFetch(`/api/live/sessions/${grant.session.id}/whiteboard`, {
                      method: 'POST',
                      body: JSON.stringify({ action: 'stroke', stroke }),
                    });
                  }
                }}
                onUndo={() => {
                  if (wsRef.current?.readyState === WebSocket.OPEN) {
                    wsRef.current.send(JSON.stringify({ type: 'whiteboard:undo' }));
                  } else {
                    void sendLiveFetch(`/api/live/sessions/${grant.session.id}/whiteboard`, {
                      method: 'POST',
                      body: JSON.stringify({ action: 'undo' }),
                    });
                  }
                }}
                onClear={() => {
                  if (wsRef.current?.readyState === WebSocket.OPEN) {
                    wsRef.current.send(JSON.stringify({ type: 'whiteboard:clear' }));
                  } else {
                    void sendLiveFetch(`/api/live/sessions/${grant.session.id}/whiteboard`, {
                      method: 'POST',
                      body: JSON.stringify({ action: 'clear' }),
                    });
                  }
                }}
                onToggleLearnerDraw={async () => {
                  const next = !allowLearnerWhiteboard;
                  await apiFetch(`/api/live/sessions/${grant.session.id}`, {
                    method: 'PATCH',
                    requireAuth: true,
                    body: JSON.stringify({ allowLearnerWhiteboard: next }),
                  });
                  setAllowLearnerWhiteboard(next);
                }}
              />
            </div>
          )}

          {/* PRESENTED DOCUMENT / PDF STAGE */}
          {stageMode === 'document' && activeDocViewer && (
            <div className="flex-1 min-h-0 rounded-xl overflow-hidden bg-white border border-white/15 flex flex-col">
              <div className="px-4 py-2 bg-[#F5F7FB] border-b border-slate-200 flex items-center justify-between gap-2 text-[#0B1537] text-xs">
                <span className="font-semibold truncate">{activeDocViewer.title}</span>
                {grant.isModerator && (
                  <button
                    type="button"
                    onClick={async () => {
                      await sendLiveFetch(
                        `/api/live/sessions/${grant.session.id}/documents/${activeDocViewer.id}/present`,
                        { method: 'PATCH', body: JSON.stringify({ present: false }) }
                      );
                      setStageMode('video');
                    }}
                    className="text-red-600 hover:underline font-medium cursor-pointer shrink-0"
                  >
                    Arrêter la présentation
                  </button>
                )}
              </div>
              <div className="flex-1 min-h-0 bg-slate-100 flex items-center justify-center">
                {activeDocViewer.mimeType.startsWith('image/') ? (
                  <img
                    src={activeDocViewer.url}
                    alt={activeDocViewer.title}
                    className="max-w-full max-h-full object-contain"
                  />
                ) : (
                  <iframe
                    src={activeDocViewer.url}
                    title={activeDocViewer.title}
                    className="w-full h-full border-0"
                  />
                )}
              </div>
            </div>
          )}
        </main>

        {/* Side Panel Drawer (desktop inline / mobile overlay) */}
        {sideOpen && (
          <div className="fixed inset-y-14 right-0 bottom-[72px] w-full sm:w-96 lg:static lg:inset-auto lg:w-88 xl:w-96 shrink-0 z-30">
            <LiveRoomSidePanel
              activeTab={sideTab}
              onSelectTab={setSideTab}
              onClose={() => setSideOpen(false)}
              myUserId={grant.me.userId}
              myRoomRole={grant.me.roomRole}
              isModerator={grant.isModerator}
              chatEnabled={chatEnabled}
              participants={participants}
              messages={messages}
              questions={questions}
              polls={polls}
              documents={documents}
              activeDocumentId={activeDocumentId}
              onSendMessage={async (content, isAnnouncement) => {
                await sendLiveFetch(`/api/live/sessions/${grant.session.id}/messages`, {
                  method: 'POST',
                  body: JSON.stringify({
                    content,
                    messageType: isAnnouncement ? 'announcement' : 'chat',
                  }),
                });
              }}
              onDeleteMessage={async (msgId) => {
                await sendLiveFetch(`/api/live/sessions/${grant.session.id}/messages/${msgId}`, {
                  method: 'DELETE',
                });
              }}
              onAskQuestion={async (question) => {
                const res = await sendLiveFetch<{ questions: LiveQuestionItem[] }>(
                  `/api/live/sessions/${grant.session.id}/questions`,
                  { method: 'POST', body: JSON.stringify({ question }) }
                );
                setQuestions(res.questions);
              }}
              onUpvoteQuestion={async (qId) => {
                const res = await sendLiveFetch<{ questions: LiveQuestionItem[] }>(
                  `/api/live/sessions/${grant.session.id}/questions/${qId}/upvote`,
                  { method: 'POST' }
                );
                setQuestions(res.questions);
              }}
              onAnswerQuestion={async (qId, answer) => {
                const res = await sendLiveFetch<{ questions: LiveQuestionItem[] }>(
                  `/api/live/sessions/${grant.session.id}/questions/${qId}/answer`,
                  { method: 'PATCH', body: JSON.stringify({ answer, status: 'answered' }) }
                );
                setQuestions(res.questions);
              }}
              onCreatePoll={async (question, options, isAnonymous) => {
                const res = await sendLiveFetch<{ polls: LivePollItem[] }>(
                  `/api/live/sessions/${grant.session.id}/polls`,
                  { method: 'POST', body: JSON.stringify({ question, options, isAnonymous }) }
                );
                setPolls(res.polls);
              }}
              onVotePoll={async (pollId, optionId) => {
                const res = await sendLiveFetch<{ polls: LivePollItem[] }>(
                  `/api/live/sessions/${grant.session.id}/polls/${pollId}/vote`,
                  { method: 'POST', body: JSON.stringify({ optionId }) }
                );
                setPolls(res.polls);
              }}
              onClosePoll={async (pollId) => {
                const res = await sendLiveFetch<{ polls: LivePollItem[] }>(
                  `/api/live/sessions/${grant.session.id}/polls/${pollId}/close`,
                  { method: 'PATCH' }
                );
                setPolls(res.polls);
              }}
              onUploadDocument={async (file, title, presentNow) => {
                if (file.size > 10 * 1024 * 1024) {
                  showToast('Taille maximale autorisée : 10 Mo.', 'error');
                  return;
                }
                const fileBase64 = await fileToBase64(file);
                const res = await sendLiveFetch<{ documents: LiveDocumentItem[] }>(
                  `/api/live/sessions/${grant.session.id}/documents`,
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      title,
                      fileName: file.name,
                      mimeType: file.type || 'application/octet-stream',
                      fileBase64,
                      presentNow,
                    }),
                  }
                );
                setDocuments(res.documents);
                showToast('Document partagé avec la classe.', 'success');
              }}
              onPresentDocument={async (docId, present) => {
                const res = await sendLiveFetch<{
                  documents: LiveDocumentItem[];
                  activeDocumentId: number | null;
                }>(`/api/live/sessions/${grant.session.id}/documents/${docId}/present`, {
                  method: 'PATCH',
                  body: JSON.stringify({ present }),
                });
                setDocuments(res.documents);
                setActiveDocumentId(res.activeDocumentId);
              }}
              onDownloadDocument={async (doc) => {
                const res = await apiFetch<{ url: string; fileName: string }>(
                  `/api/live/documents/${doc.id}/token`,
                  { method: 'POST', requireAuth: true }
                );
                const a = document.createElement('a');
                a.href = resolveApiUrl(`${res.url}&download=1`);
                a.download = res.fileName;
                document.body.appendChild(a);
                a.click();
                a.remove();
              }}
              onDeleteDocument={async (docId) => {
                const res = await sendLiveFetch<{ documents: LiveDocumentItem[] }>(
                  `/api/live/sessions/${grant.session.id}/documents/${docId}`,
                  { method: 'DELETE' }
                );
                setDocuments(res.documents);
                if (activeDocumentId === docId) {
                  setActiveDocumentId(null);
                  setStageMode('video');
                }
              }}
              onModerate={async (params) => {
                const res = await sendLiveFetch<{ participants: LiveParticipantItem[] }>(
                  `/api/live/sessions/${grant.session.id}/moderate`,
                  { method: 'POST', body: JSON.stringify(params) }
                );
                setParticipants(res.participants);
                showToast('Action de modération appliquée et journalisée.', 'info');
              }}
              onAskAiGuard={async (question) => {
                const res = await apiFetch<{ answer: string }>('/api/live/ai-guard/ask', {
                  method: 'POST',
                  requireAuth: true,
                  body: JSON.stringify({ question, sessionId: grant.session.id }),
                });
                return res.answer;
              }}
            />
          </div>
        )}
      </div>

      {/* Bottom Command Bar */}
      <footer className="h-[72px] shrink-0 px-3 sm:px-6 bg-[#0B1537] border-t border-white/10 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 shrink-0">
          <span className="truncate max-w-[160px] text-slate-200 font-medium">
            {grant.me.fullName}
          </span>
          <span>·</span>
          <span>{formatTileRole(grant.me.roomRole)}</span>
        </div>

        <div className="flex items-center gap-2 mx-auto">
          <button
            type="button"
            onClick={() => void toggleMic()}
            title={
              forceMuted && !grant.isModerator
                ? 'Micro verrouillé par le formateur'
                : micEnabled
                  ? 'Couper le micro'
                  : 'Activer le micro'
            }
            className={`w-11 h-11 sm:w-auto sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              micEnabled
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-red-600/85 hover:bg-red-600 text-white'
            }`}
          >
            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span className="hidden md:inline">{micEnabled ? 'Micro' : 'Muet'}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleCamera()}
            title={cameraEnabled ? 'Couper la caméra' : 'Activer la caméra'}
            className={`w-11 h-11 sm:w-auto sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              cameraEnabled
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-300'
            }`}
          >
            {cameraEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            <span className="hidden md:inline">Caméra</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            title={screenSharing ? 'Arrêter le partage' : 'Partager l’écran'}
            className={`w-11 h-11 sm:w-auto sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              screenSharing
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            {screenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
            <span className="hidden md:inline">Écran</span>
          </button>

          <button
            type="button"
            onClick={() => setStageMode((m) => (m === 'whiteboard' ? 'video' : 'whiteboard'))}
            title="Tableau blanc collaboratif"
            className={`w-11 h-11 sm:w-auto sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              stageMode === 'whiteboard'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span className="hidden xl:inline">Tableau</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleHand()}
            title={handRaised ? 'Baisser la main' : 'Lever la main'}
            className={`w-11 h-11 sm:w-auto sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              handRaised
                ? 'bg-amber-500 text-[#0B1537] font-semibold'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <Hand className="w-4 h-4" />
            <span className="hidden xl:inline">{handRaised ? 'Main levée' : 'Main'}</span>
          </button>

          {grant.isModerator && (
            <button
              type="button"
              onClick={() => {
                if (isRecording) {
                  void handleStopRecording();
                } else {
                  setRecTitle(`${grant.session.title} — ${new Date().toLocaleDateString('fr-FR')}`);
                  setRecConsentChecked(false);
                  setShowRecModal(true);
                }
              }}
              disabled={recBusy}
              title={isRecording ? 'Arrêter l’enregistrement' : 'Enregistrer la session'}
              className={`w-11 h-11 sm:w-auto sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                isRecording
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              <Circle className={`w-3.5 h-3.5 ${isRecording ? 'fill-white' : 'text-red-400'}`} />
              <span className="hidden xl:inline">{isRecording ? 'Stop REC' : 'Enreg.'}</span>
            </button>
          )}

          <span className="w-px h-7 bg-white/15 mx-1 hidden sm:block" aria-hidden="true" />

          <button
            type="button"
            onClick={() => {
              if (sideOpen && sideTab === 'chat') setSideOpen(false);
              else {
                setSideTab('chat');
                setSideOpen(true);
              }
            }}
            title="Ouvrir le chat"
            className={`w-11 h-11 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              sideOpen && sideTab === 'chat'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (sideOpen && sideTab === 'participants') setSideOpen(false);
              else {
                setSideTab('participants');
                setSideOpen(true);
              }
            }}
            title="Afficher les participants"
            className={`w-11 h-11 rounded-xl inline-flex items-center justify-center gap-1 text-xs font-mono tabular-nums transition-colors cursor-pointer shrink-0 ${
              sideOpen && sideTab === 'participants'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (sideOpen && sideTab === 'docs') setSideOpen(false);
              else {
                setSideTab('docs');
                setSideOpen(true);
              }
            }}
            title="Documents & supports PDF"
            className={`hidden sm:inline-flex w-11 h-11 rounded-xl items-center justify-center transition-colors cursor-pointer shrink-0 ${
              sideOpen && sideTab === 'docs'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (sideOpen && sideTab === 'ai_guard') setSideOpen(false);
              else {
                setSideTab('ai_guard');
                setSideOpen(true);
              }
            }}
            title="LUDO AI CLASS GUARD"
            className={`hidden sm:inline-flex w-11 h-11 rounded-xl items-center justify-center transition-colors cursor-pointer shrink-0 ${
              sideOpen && sideTab === 'ai_guard'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/10 hover:bg-white/20 text-[#60A5FA]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleLeave()}
            title="Quitter la salle"
            className="h-11 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 ml-1"
          >
            <PhoneOff className="w-4 h-4" />
            <span className="hidden sm:inline">Quitter</span>
          </button>
        </div>

        <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 shrink-0 tabular-nums">
          <Users className="w-3.5 h-3.5" />
          <span>{connectedTiles.length} connecté{connectedTiles.length > 1 ? 's' : ''}</span>
        </div>
      </footer>

      {/* Recording Consent Modal */}
      {showRecModal && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleStartRecording}
            className="bg-[#0B1537] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-4 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Démarrer l’enregistrement</h2>
              <button
                type="button"
                onClick={() => setShowRecModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Une notification visible sera affichée à tous les participants. La vidéo est stockée dans l’espace privé sécurisé de la formation et réservée aux utilisateurs habilités.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">Titre de l’enregistrement</span>
              <input
                type="text"
                required
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-white/10 border border-white/15 text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">Durée de conservation (jours)</span>
              <select
                value={recRetentionDays}
                onChange={(e) => setRecRetentionDays(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[#102A56] border border-white/15 text-white"
              >
                <option value={30}>30 jours</option>
                <option value={90}>90 jours (recommandé)</option>
                <option value={180}>180 jours</option>
                <option value={365}>365 jours</option>
              </select>
            </label>
            <label className="flex items-start gap-2.5 text-xs text-slate-200 bg-white/5 border border-white/10 p-3 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={recConsentChecked}
                onChange={(e) => setRecConsentChecked(e.target.checked)}
                className="mt-0.5"
                required
              />
              <span>
                Je confirme que l’établissement et les participants ont été informés et consentent à cet enregistrement pédagogique.
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowRecModal(false)}
                className="h-10 px-4 text-xs rounded-xl bg-white/10 text-slate-200 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={!recConsentChecked || recBusy}
                className="h-10 px-4 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white cursor-pointer"
              >
                {recBusy ? 'Démarrage…' : 'Lancer l’enregistrement'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
