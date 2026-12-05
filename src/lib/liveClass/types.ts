export type LiveRoomRole = 'admin' | 'teacher' | 'student' | 'guest';
export type LiveSessionStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type LiveProviderType = 'webrtc_mesh' | 'livekit';

export type LiveAccessReasonCode =
  | 'GRANTED_ENROLLED_STUDENT'
  | 'GRANTED_ASSIGNED_TEACHER'
  | 'GRANTED_ADMIN_SUPERVISION'
  | 'GRANTED_INVITATION'
  | 'UNAUTHENTICATED'
  | 'ACCOUNT_SUSPENDED'
  | 'SESSION_NOT_FOUND'
  | 'ROOM_LOCKED'
  | 'NOT_ENROLLED'
  | 'NOT_INVITED'
  | 'ENROLLMENT_PAYMENT_PENDING'
  | 'ENROLLMENT_INACTIVE'
  | 'TEACHER_NOT_ASSIGNED'
  | 'USER_TEMP_KICKED'
  | 'USER_EXPELLED'
  | 'USER_BANNED'
  | 'SESSION_CANCELLED'
  | 'SESSION_ENDED'
  | 'TOO_EARLY'
  | 'ROOM_FULL'
  | 'RATE_LIMITED'
  | 'TOKEN_SCOPE_MISMATCH';

export interface LiveAuthorizedCourseHint {
  courseId: number;
  title: string;
  slug: string;
  accessType: 'enrollment' | 'teacher_assignment' | 'invitation' | 'admin';
  nextSessionCode?: string | null;
  nextSessionTitle?: string | null;
  nextSessionStatus?: LiveSessionStatus | null;
}

export interface LiveAccessDenialPayload {
  allowed: false;
  reasonCode: LiveAccessReasonCode;
  standardMessage: string;
  aiGuardMessage: string;
  courseTitlePublic?: string | null;
  retryAfterSeconds?: number;
  kickedUntil?: string | null;
  scheduledStartAt?: string | null;
  earlyJoinMinutes?: number;
  authorizedCourses: LiveAuthorizedCourseHint[];
  anomalyFlagged?: boolean;
}

export interface LiveRoomSummary {
  id: number;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  roomCode: string;
  name: string;
  description: string;
  provider: LiveProviderType;
  maxParticipants: number;
  isPrivate: boolean;
  isRecordingAllowed: boolean;
  allowLearnerWhiteboard: boolean;
  allowLearnerScreenShare: boolean;
  earlyJoinMinutes: number;
  status: string;
  activeSessionsCount: number;
  totalSessionsCount: number;
}

export interface LiveSessionSummary {
  id: number;
  sessionCode: string;
  roomId: number;
  roomCode: string;
  roomName: string;
  provider: LiveProviderType;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  courseCategory: string;
  teacherId: number;
  teacherName: string;
  teacherEmail?: string;
  title: string;
  description: string;
  scheduledStartAt: string;
  durationMinutes: number;
  scheduledEndAt: string;
  actualStartedAt: string | null;
  actualEndedAt: string | null;
  status: LiveSessionStatus;
  isRecording: boolean;
  recordingConsentNotice: string;
  muteOnEntry: boolean;
  allowMic?: boolean;
  allowCamera?: boolean;
  allowLearnerScreenShare?: boolean;
  chatEnabled: boolean;
  qaEnabled: boolean;
  whiteboardEnabled: boolean;
  allowLearnerWhiteboard: boolean;
  invitedUserIds?: number[] | null;
  activeDocumentId: number | null;
  earlyJoinMinutes: number;
  maxParticipants: number;
  connectedCount: number;
  documentsCount: number;
  recordingsCount: number;
  canJoinNow: boolean;
  joinBlockedReason?: LiveAccessReasonCode | null;
  joinBlockedLabel?: string | null;
  myRoomRole?: LiveRoomRole;
  isAssignedTeacher?: boolean;
  isAdmin?: boolean;
}

export interface LiveParticipantItem {
  id: number;
  sessionId: number;
  userId: number;
  fullName: string;
  email?: string;
  avatarUrl?: string;
  roomRole: LiveRoomRole;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  handRaisedAt: string | null;
  forceMuted: boolean;
  isKicked: boolean;
  kickedUntil: string | null;
  isBanned: boolean;
  recordingConsentGiven: boolean;
  reconnectCount: number;
  lastJoinedAt: string;
  lastSeenAt: string;
}

export interface LiveMessageItem {
  id: number;
  sessionId: number;
  userId: number | null;
  senderName: string;
  senderRole: string;
  messageType: 'chat' | 'system' | 'announcement' | 'ai_guard';
  content: string;
  isPinned: boolean;
  isDeleted: boolean;
  createdAt: string;
}

export interface LiveQuestionItem {
  id: number;
  sessionId: number;
  userId: number;
  authorName: string;
  question: string;
  answer: string;
  answeredByName: string;
  answeredAt: string | null;
  upvotesCount: number;
  hasUpvoted: boolean;
  status: 'open' | 'answered' | 'dismissed';
  createdAt: string;
}

export interface LivePollItem {
  id: number;
  sessionId: number;
  question: string;
  options: Array<{ id: string; label: string; count: number; percentage: number }>;
  totalVotes: number;
  myVoteOptionId: string | null;
  isAnonymous: boolean;
  status: 'active' | 'closed';
  createdAt: string;
  closedAt: string | null;
}

export interface LiveDocumentItem {
  id: number;
  sessionId: number;
  courseId: number;
  title: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  isPresented: boolean;
  createdAt: string;
  uploadedByName?: string;
}

export interface LiveRecordingItem {
  id: number;
  sessionId: number;
  sessionTitle?: string;
  courseId: number;
  courseTitle?: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  status: 'recording' | 'ready' | 'deleted' | 'failed';
  consentConfirmed: boolean;
  retentionDays: number;
  expiresAt: string | null;
  createdAt: string;
}

export interface WhiteboardStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'text';
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>; // normalized 0..1 coordinates
  text?: string;
  authorId: number;
  authorName: string;
  createdAt: number;
}

export interface LiveJoinGrantPayload {
  allowed: true;
  session: LiveSessionSummary;
  roomToken: string;
  roomTokenExpiresAt: string;
  roomRole: LiveRoomRole;
  isModerator: boolean;
  isAdminSupervision: boolean;
  provider: LiveProviderType;
  livekit?: {
    url: string;
    token: string;
    roomName: string;
  } | null;
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
  me: {
    userId: number;
    fullName: string;
    email: string;
    roomRole: LiveRoomRole;
    forceMuted: boolean;
    recordingConsentGiven: boolean;
    reconnectCount: number;
  };
  participants: LiveParticipantItem[];
  messages: LiveMessageItem[];
  questions: LiveQuestionItem[];
  polls: LivePollItem[];
  documents: LiveDocumentItem[];
  recordings: LiveRecordingItem[];
  whiteboardStrokes: WhiteboardStroke[];
}

export interface TeacherAssignmentItem {
  id: number;
  teacherId: number;
  teacherName: string;
  teacherEmail: string;
  teacherRole: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  roleLabel: string;
  isActive: boolean;
  notes: string;
  createdAt: string;
}

export interface LiveInvitationItem {
  id: number;
  inviteCode: string;
  courseId: number;
  courseTitle: string;
  sessionId: number | null;
  sessionTitle: string | null;
  userId: number | null;
  invitedEmail: string;
  roleGranted: string;
  reason: string;
  expiresAt: string;
  isRevoked: boolean;
  createdAt: string;
}

export interface LiveIncidentItem {
  id: number;
  sessionId: number | null;
  sessionTitle: string | null;
  courseId: number | null;
  courseTitle: string | null;
  targetUserId: number | null;
  targetUserEmail: string;
  actorUserEmail: string;
  incidentType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: string;
}

export interface LiveAccessLogItem {
  id: number;
  sessionId: number | null;
  courseId: number | null;
  courseTitle: string | null;
  requestedCode: string;
  userId: number | null;
  userEmail: string;
  roleAtAttempt: string;
  decision: 'granted' | 'denied';
  reasonCode: string;
  isAdminSupervision: boolean;
  ipAddress: string;
  createdAt: string;
}

export interface LiveManageCourseOption {
  id: number;
  title: string;
  slug: string;
  category: string;
  level: string;
  duration: string;
  status: string;
  description: string;
  coverImage: string;
  roomId: number | null;
  roomCode: string | null;
  roomStatus: string;
  teachers: Array<{ id: number; fullName: string; email: string; roleLabel: string }>;
  enrolledCount: number;
  activeEnrolledCount: number;
  completedEnrolledCount: number;
  excludedUnconfirmedCount: number;
  connectedNowCount: number;
  scheduledSessionsCount: number;
  activeLiveSession: {
    id: number;
    sessionCode: string;
    title: string;
    connectedCount: number;
    startedAt: string | null;
  } | null;
}

export interface LiveCourseLearnerItem {
  userId: number;
  enrollmentId: number;
  enrollmentNumber: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string;
  accountStatus: string;
  courseId: number;
  courseTitle: string;
  enrollmentStatus: 'active' | 'completed';
  paymentStatus: 'paid';
  progress: number;
  enrolledAt: string;
  lastLoginAt: string | null;
  availabilityStatus: 'in_live' | 'online' | 'offline';
  inLiveSession: boolean;
  currentSessionCode: string | null;
  currentSessionTitle: string | null;
}

export interface LiveCourseRosterResponse {
  course: LiveManageCourseOption;
  summary: {
    totalValidEnrolled: number;
    activeEnrolled: number;
    completedEnrolled: number;
    presentInLive: number;
    notConnected: number;
    onlineNow: number;
    excludedUnconfirmed: number;
  };
  learners: LiveCourseLearnerItem[];
  allActiveUserIds: number[];
  allValidUserIds: number[];
  pagination: {
    page: number;
    pageSize: number;
    totalFiltered: number;
    totalPages: number;
  };
  teachers: Array<{ id: number; fullName: string; email: string; roleLabel: string; role: string }>;
}

export interface LiveLearnerProfileDetail {
  user: {
    id: number;
    fullName: string;
    email: string;
    phone: string;
    avatarUrl: string;
    role: string;
    accountStatus: string;
    lastLoginAt: string | null;
    createdAt: string;
  };
  enrollment: {
    id: number;
    enrollmentNumber: string;
    courseId: number;
    courseTitle: string;
    enrollmentStatus: string;
    paymentStatus: string;
    progress: number;
    completedLessonsCount: number;
    totalLessonsCount: number;
    enrolledAt: string;
    updatedAt: string;
  };
  attendanceSummary: {
    sessionsAttended: number;
    totalDurationSeconds: number;
    currentlyInLive: boolean;
    currentSessionCode: string | null;
  };
  recentAttendance: Array<{
    id: number;
    sessionId: number;
    sessionTitle: string;
    sessionCode: string;
    joinedAt: string;
    leftAt: string | null;
    durationSeconds: number;
  }>;
}

