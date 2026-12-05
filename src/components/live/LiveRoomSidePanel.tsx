import { useRef, useState } from 'react';
import {
  BarChart2,
  Check,
  Download,
  Eye,
  FileText,
  Hand,
  HelpCircle,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  ThumbsUp,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type {
  LiveDocumentItem,
  LiveMessageItem,
  LiveParticipantItem,
  LivePollItem,
  LiveQuestionItem,
  LiveRoomRole,
} from '../../lib/liveClass/types';

export type SidePanelTab = 'chat' | 'participants' | 'qa' | 'polls' | 'docs' | 'ai_guard';

interface Props {
  activeTab: SidePanelTab;
  onSelectTab: (tab: SidePanelTab) => void;
  onClose: () => void;
  myUserId: number;
  myRoomRole: LiveRoomRole;
  isModerator: boolean;
  chatEnabled: boolean;
  participants: LiveParticipantItem[];
  messages: LiveMessageItem[];
  questions: LiveQuestionItem[];
  polls: LivePollItem[];
  documents: LiveDocumentItem[];
  activeDocumentId: number | null;
  onSendMessage: (content: string, isAnnouncement?: boolean) => Promise<void>;
  onDeleteMessage: (msgId: number) => Promise<void>;
  onAskQuestion: (question: string) => Promise<void>;
  onUpvoteQuestion: (qId: number) => Promise<void>;
  onAnswerQuestion: (qId: number, answer: string) => Promise<void>;
  onCreatePoll: (question: string, options: string[], isAnonymous: boolean) => Promise<void>;
  onVotePoll: (pollId: number, optionId: string) => Promise<void>;
  onClosePoll: (pollId: number) => Promise<void>;
  onUploadDocument: (file: File, title: string, presentNow: boolean) => Promise<void>;
  onPresentDocument: (docId: number, present: boolean) => Promise<void>;
  onDownloadDocument: (doc: LiveDocumentItem) => Promise<void>;
  onDeleteDocument: (docId: number) => Promise<void>;
  onModerate: (params: {
    targetUserId: number;
    action: 'force_mute' | 'unmute_allow' | 'lower_hand' | 'temp_kick' | 'expel' | 'ban' | 'unban';
    reason?: string;
    durationMinutes?: number;
  }) => Promise<void>;
  onAskAiGuard: (question: string) => Promise<string>;
}

function roleLabel(role: string): string {
  if (role === 'teacher') return 'Enseignant';
  if (role === 'admin') return 'Admin';
  if (role === 'guest') return 'Invité';
  if (role === 'system') return 'Système';
  return 'Apprenant';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function LiveRoomSidePanel(props: Props) {
  const {
    activeTab,
    onSelectTab,
    onClose,
    myUserId,
    isModerator,
    chatEnabled,
    participants,
    messages,
    questions,
    polls,
    documents,
    activeDocumentId,
  } = props;

  // Chat state
  const [chatText, setChatText] = useState('');
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);

  // Q&A state
  const [qText, setQText] = useState('');
  const [answeringId, setAnsweringId] = useState<number | null>(null);
  const [answerText, setAnswerText] = useState('');

  // Poll creation state
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollAnonymous, setPollAnonymous] = useState(false);

  // Document upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docPresentNow, setDocPresentNow] = useState(true);
  const [docBusy, setDocBusy] = useState(false);

  // Moderation action modal state
  const [modTarget, setModTarget] = useState<{
    participant: LiveParticipantItem;
    action: 'temp_kick' | 'expel' | 'ban';
  } | null>(null);
  const [modReason, setModReason] = useState('');
  const [modDuration, setModDuration] = useState(15);
  const [modBusy, setModBusy] = useState(false);

  // LUDO AI CLASS GUARD chat state
  const [guardInput, setGuardInput] = useState('');
  const [guardBusy, setGuardBusy] = useState(false);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [guardHistory, setGuardHistory] = useState<
    Array<{ role: 'user' | 'assistant'; text: string }>
  >([
    {
      role: 'assistant',
      text: 'Bonjour ! Je suis LUDO AI CLASS GUARD. Je réponds à vos questions sur les règles de la salle, les réglages audio/vidéo/partage d’écran ou l’aide à la modération.',
    },
  ]);

  const connectedParticipants = participants.filter((p) => p.connectionStatus === 'connected');
  const raisedHands = connectedParticipants.filter((p) => p.handRaised);
  const excludedParticipants = participants.filter((p) => p.isBanned || p.isKicked);

  const tabs: Array<{ id: SidePanelTab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
    {
      id: 'participants',
      label: 'Membres',
      icon: <Users className="w-4 h-4" />,
      count: connectedParticipants.length,
    },
    {
      id: 'qa',
      label: 'Q&R',
      icon: <HelpCircle className="w-4 h-4" />,
      count: questions.filter((q) => q.status === 'open').length || undefined,
    },
    {
      id: 'polls',
      label: 'Sondages',
      icon: <BarChart2 className="w-4 h-4" />,
      count: polls.filter((p) => p.status === 'active').length || undefined,
    },
    {
      id: 'docs',
      label: 'Docs',
      icon: <FileText className="w-4 h-4" />,
      count: documents.length || undefined,
    },
    { id: 'ai_guard', label: 'IA Guard', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || chatBusy) return;
    setChatBusy(true);
    try {
      await props.onSendMessage(chatText.trim(), isModerator && isAnnouncement);
      setChatText('');
      setIsAnnouncement(false);
    } finally {
      setChatBusy(false);
    }
  };

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qText.trim()) return;
    await props.onAskQuestion(qText.trim());
    setQText('');
  };

  const handleAnswerSubmit = async (qId: number) => {
    if (!answerText.trim()) return;
    await props.onAnswerQuestion(qId, answerText.trim());
    setAnsweringId(null);
    setAnswerText('');
  };

  const handlePollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleaned.length < 2) return;
    await props.onCreatePoll(pollQuestion.trim(), cleaned, pollAnonymous);
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollAnonymous(false);
    setShowPollForm(false);
  };

  const handleDocUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile || docBusy) return;
    setDocBusy(true);
    try {
      await props.onUploadDocument(docFile, docTitle.trim() || docFile.name, docPresentNow);
      setDocFile(null);
      setDocTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setDocBusy(false);
    }
  };

  const handleConfirmMod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modTarget || modReason.trim().length < 3) return;
    setModBusy(true);
    try {
      await props.onModerate({
        targetUserId: modTarget.participant.userId,
        action: modTarget.action,
        reason: modReason.trim(),
        durationMinutes: modTarget.action === 'temp_kick' ? modDuration : undefined,
      });
      setModTarget(null);
      setModReason('');
    } finally {
      setModBusy(false);
    }
  };

  const handleGuardSubmit = async (e: React.FormEvent, preset?: string) => {
    e.preventDefault();
    const q = (preset || guardInput).trim();
    if (!q || guardBusy) return;
    setGuardBusy(true);
    setGuardError(null);
    setGuardHistory((prev) => [...prev, { role: 'user', text: q }]);
    if (!preset) setGuardInput('');
    try {
      const answer = await props.onAskAiGuard(q);
      setGuardHistory((prev) => [...prev, { role: 'assistant', text: answer }]);
    } catch (err) {
      setGuardError(
        err instanceof Error ? err.message : 'Assistant IA temporairement indisponible.'
      );
    } finally {
      setGuardBusy(false);
    }
  };

  return (
    <aside className="flex flex-col h-full w-full bg-[#0E1938] text-white border-l border-white/10">
      {/* Header + close */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <span className="text-sm font-semibold tracking-tight">
          {tabs.find((t) => t.id === activeTab)?.label}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le panneau latéral"
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Compact icon+label tab strip */}
      <div className="grid grid-cols-6 border-b border-white/10 bg-[#0B1537]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelectTab(t.id)}
            title={t.label}
            className={`relative flex flex-col items-center justify-center py-2.5 gap-1 text-[10px] font-medium transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'text-[#60A5FA] bg-white/5 border-b-2 border-[#2563EB]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.icon}
            <span className="truncate max-w-full px-0.5">{t.label}</span>
            {t.count !== undefined && (
              <span className="absolute top-1 right-1 text-[9px] font-mono tabular-nums text-[#60A5FA]">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {/* CHAT */}
        {activeTab === 'chat' && (
          <div className="space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-10">
                Aucun message pour le moment. Ce chat est strictement réservé aux participants autorisés de cette session.
              </p>
            ) : (
              messages.map((m) => {
                const isSys = m.messageType === 'system';
                const isAnn = m.messageType === 'announcement';
                const isMine = m.userId === myUserId;
                if (isSys) {
                  return (
                    <div
                      key={m.id}
                      className="text-[11px] text-slate-300 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-center"
                    >
                      {m.content}
                    </div>
                  );
                }
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3 text-xs space-y-1 border ${
                      isAnn
                        ? 'bg-[#2563EB]/20 border-[#60A5FA]/40'
                        : isMine
                          ? 'bg-[#102A56] border-white/15 ml-4'
                          : 'bg-white/5 border-white/10 mr-4'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="font-semibold text-white truncate">
                        {m.senderName}{' '}
                        <span className="font-normal text-[#60A5FA]">
                          · {roleLabel(m.senderRole)}
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono tabular-nums">
                          {new Date(m.createdAt).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {(isModerator || isMine) && (
                          <button
                            type="button"
                            onClick={() => void props.onDeleteMessage(m.id)}
                            title="Supprimer le message"
                            className="text-slate-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                      {m.content}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* PARTICIPANTS & MODERATION */}
        {activeTab === 'participants' && (
          <div className="space-y-4">
            {raisedHands.length > 0 && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-400/30 p-3 space-y-2">
                <p className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                  <Hand className="w-3.5 h-3.5" />
                  Mains levées ({raisedHands.length})
                </p>
                {raisedHands.map((p) => (
                  <div key={p.userId} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate">{p.fullName}</span>
                    {isModerator && (
                      <button
                        type="button"
                        onClick={() =>
                          void props.onModerate({ targetUserId: p.userId, action: 'lower_hand' })
                        }
                        className="text-[11px] text-amber-200 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Baisser
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                Connectés ({connectedParticipants.length})
              </p>
              {connectedParticipants.map((p) => {
                const canModThisUser =
                  isModerator && p.userId !== myUserId && p.roomRole !== 'admin';
                return (
                  <div
                    key={p.userId}
                    className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {p.fullName} {p.userId === myUserId ? '(Vous)' : ''}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {roleLabel(p.roomRole)}
                          {p.forceMuted ? ' · Micro bloqué' : ''}
                          {p.reconnectCount > 0 ? ` · ${p.reconnectCount} reconnexion(s)` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-slate-300">
                        {p.handRaised && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                        {p.micEnabled ? (
                          <Mic className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <MicOff className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        {p.cameraEnabled ? (
                          <Video className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <VideoOff className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </div>
                    </div>

                    {canModThisUser && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() =>
                            void props.onModerate({
                              targetUserId: p.userId,
                              action: p.forceMuted ? 'unmute_allow' : 'force_mute',
                            })
                          }
                          className="h-7 px-2 text-[11px] rounded-md bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
                        >
                          {p.forceMuted ? 'Autoriser micro' : 'Couper micro'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModTarget({ participant: p, action: 'temp_kick' });
                            setModReason('');
                            setModDuration(15);
                          }}
                          className="h-7 px-2 text-[11px] rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 cursor-pointer"
                        >
                          Exclure temp.
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModTarget({ participant: p, action: 'expel' });
                            setModReason('');
                          }}
                          className="h-7 px-2 text-[11px] rounded-md bg-red-500/20 hover:bg-red-500/30 text-red-200 cursor-pointer inline-flex items-center gap-1"
                        >
                          <UserX className="w-3 h-3" />
                          Expulser
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModTarget({ participant: p, action: 'ban' });
                            setModReason('');
                          }}
                          className="h-7 px-2 text-[11px] rounded-md bg-red-600/30 hover:bg-red-600/45 text-red-100 cursor-pointer"
                        >
                          Bloquer
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {isModerator && excludedParticipants.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-white/10">
                <p className="text-xs text-red-300">Exclus / bloqués ({excludedParticipants.length})</p>
                {excludedParticipants.map((p) => (
                  <div
                    key={p.userId}
                    className="rounded-xl bg-red-950/40 border border-red-500/30 p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{p.fullName}</p>
                      <p className="text-[11px] text-red-300">
                        {p.isBanned ? 'Bloqué' : p.kickedUntil ? 'Exclu temporairement' : 'Expulsé'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void props.onModerate({ targetUserId: p.userId, action: 'unban' })
                      }
                      className="h-7 px-2.5 text-[11px] rounded-md bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <UserCheck className="w-3 h-3" />
                      Lever
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Q&A */}
        {activeTab === 'qa' && (
          <div className="space-y-3">
            {questions.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">
                Aucune question posée pour le moment. Utilisez le champ ci-dessous pour interroger l’enseignant.
              </p>
            ) : (
              questions.map((q) => (
                <div
                  key={q.id}
                  className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-400">
                        {q.authorName} · {q.status === 'answered' ? 'Répondue' : 'En attente'}
                      </p>
                      <p className="text-white font-medium mt-0.5 leading-relaxed">{q.question}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void props.onUpvoteQuestion(q.id)}
                      className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-mono tabular-nums cursor-pointer shrink-0 ${
                        q.hasUpvoted
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                      }`}
                    >
                      <ThumbsUp className="w-3 h-3" />
                      {q.upvotesCount}
                    </button>
                  </div>
                  {q.answer && (
                    <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/25 p-2.5 text-emerald-100">
                      <p className="text-[10px] text-emerald-300 mb-0.5">
                        Réponse · {q.answeredByName}
                      </p>
                      <p className="leading-relaxed">{q.answer}</p>
                    </div>
                  )}
                  {isModerator && q.status === 'open' && (
                    <>
                      {answeringId === q.id ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            rows={2}
                            value={answerText}
                            onChange={(e) => setAnswerText(e.target.value)}
                            placeholder="Votre réponse écrite…"
                            className="w-full p-2 text-xs rounded-lg bg-[#0B1537] border border-white/15 text-white focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleAnswerSubmit(q.id)}
                              className="h-7 px-3 rounded-md bg-[#2563EB] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Publier
                            </button>
                            <button
                              type="button"
                              onClick={() => setAnsweringId(null)}
                              className="h-7 px-2 text-[11px] text-slate-400 cursor-pointer"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAnsweringId(q.id);
                            setAnswerText('');
                          }}
                          className="text-[11px] text-[#60A5FA] hover:underline cursor-pointer"
                        >
                          Répondre à cette question
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* POLLS */}
        {activeTab === 'polls' && (
          <div className="space-y-4">
            {isModerator && (
              <div>
                {!showPollForm ? (
                  <button
                    type="button"
                    onClick={() => setShowPollForm(true)}
                    className="w-full h-9 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Créer un sondage en direct</span>
                  </button>
                ) : (
                  <form
                    onSubmit={handlePollSubmit}
                    className="rounded-xl bg-white/5 border border-white/15 p-3 space-y-2.5 text-xs"
                  >
                    <input
                      type="text"
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Question du sondage…"
                      className="w-full h-9 px-2.5 rounded-lg bg-[#0B1537] border border-white/15 text-white"
                      required
                    />
                    {pollOptions.map((opt, idx) => (
                      <div key={idx} className="flex gap-1.5">
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) =>
                            setPollOptions((prev) =>
                              prev.map((v, i) => (i === idx ? e.target.value : v))
                            )
                          }
                          placeholder={`Option ${idx + 1}`}
                          className="flex-1 h-8 px-2.5 rounded-lg bg-[#0B1537] border border-white/15 text-white"
                          required
                        />
                        {pollOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-red-400 px-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    {pollOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => [...prev, ''])}
                        className="text-[11px] text-[#60A5FA] hover:underline cursor-pointer"
                      >
                        + Ajouter une option
                      </button>
                    )}
                    <label className="flex items-center gap-2 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={pollAnonymous}
                        onChange={(e) => setPollAnonymous(e.target.checked)}
                      />
                      <span>Votes anonymes</span>
                    </label>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="submit"
                        className="flex-1 h-8 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                      >
                        Lancer
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPollForm(false)}
                        className="h-8 px-3 rounded-lg bg-white/10 text-slate-300 cursor-pointer"
                      >
                        Annuler
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {polls.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">
                Aucun sondage actif dans cette session.
              </p>
            ) : (
              polls.map((poll) => (
                <div
                  key={poll.id}
                  className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-white">{poll.question}</p>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                      {poll.status === 'active' ? 'Ouvert' : 'Clôturé'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {poll.options.map((opt) => {
                      const selected = poll.myVoteOptionId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={poll.status !== 'active'}
                          onClick={() => void props.onVotePoll(poll.id, opt.id)}
                          className={`relative w-full text-left px-3 py-2 rounded-lg border overflow-hidden transition-colors ${
                            selected
                              ? 'border-[#60A5FA] bg-[#2563EB]/25'
                              : 'border-white/10 bg-[#0B1537] hover:border-white/25'
                          } ${poll.status === 'active' ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-[#2563EB]/25 transition-all"
                            style={{ width: `${opt.percentage}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              {selected && <Check className="w-3 h-3 text-[#60A5FA]" />}
                              {opt.label}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-300">
                              {opt.percentage}% ({opt.count})
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span className="tabular-nums">
                      {poll.totalVotes} vote{poll.totalVotes > 1 ? 's' : ''}
                    </span>
                    {isModerator && poll.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => void props.onClosePoll(poll.id)}
                        className="text-amber-300 hover:underline cursor-pointer"
                      >
                        Clôturer
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* DOCUMENTS & PDF PRESENTATION */}
        {activeTab === 'docs' && (
          <div className="space-y-4">
            {isModerator && (
              <form
                onSubmit={handleDocUpload}
                className="rounded-xl bg-white/5 border border-white/15 p-3 space-y-2.5 text-xs"
              >
                <p className="font-semibold text-white">Partager un support (PDF, images, DOCX, PPTX)</p>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Titre du support pédagogique"
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0B1537] border border-white/15 text-white"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.docx,.pptx,.xlsx,.txt,.md"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setDocFile(f);
                    if (f && !docTitle) setDocTitle(f.name.replace(/\.[^.]+$/, ''));
                  }}
                  className="w-full text-[11px] text-slate-300 file:mr-2 file:py-1.5 file:px-2.5 file:rounded-md file:border-0 file:bg-[#2563EB] file:text-white file:text-xs cursor-pointer"
                />
                <label className="flex items-center gap-2 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={docPresentNow}
                    onChange={(e) => setDocPresentNow(e.target.checked)}
                  />
                  <span>Présenter immédiatement sur la scène</span>
                </label>
                <button
                  type="submit"
                  disabled={!docFile || docBusy}
                  className="w-full h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{docBusy ? 'Envoi sécurisé…' : 'Ajouter le document'}</span>
                </button>
              </form>
            )}

            {documents.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">
                Aucun support partagé pour cette session.
              </p>
            ) : (
              documents.map((doc) => {
                const isActive = activeDocumentId === doc.id || doc.isPresented;
                return (
                  <div
                    key={doc.id}
                    className={`rounded-xl p-3 space-y-2 text-xs border ${
                      isActive
                        ? 'bg-[#2563EB]/20 border-[#60A5FA]/50'
                        : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{doc.title}</p>
                      <p className="text-[11px] text-slate-400 truncate tabular-nums">
                        {doc.originalFileName} · {formatBytes(doc.sizeBytes)}
                        {isActive ? ' · Affiché' : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isModerator && (
                        <button
                          type="button"
                          onClick={() => void props.onPresentDocument(doc.id, !isActive)}
                          className="h-7 px-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          {isActive ? 'Masquer' : 'Présenter'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void props.onDownloadDocument(doc)}
                        className="h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/20 text-slate-100 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Ouvrir
                      </button>
                      {isModerator && (
                        <button
                          type="button"
                          onClick={() => void props.onDeleteDocument(doc.id)}
                          className="h-7 px-2 rounded-md text-red-300 hover:bg-red-500/20 text-[11px] cursor-pointer ml-auto"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* LUDO AI CLASS GUARD */}
        {activeTab === 'ai_guard' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#2563EB]/15 border border-[#60A5FA]/30 p-3 text-[11px] text-blue-100 space-y-1">
              <p className="font-semibold text-white">Assistant consultatif LUDO AI CLASS GUARD</p>
              <p>
                Aide technique, règles de salle et modération. Les autorisations d’accès restent strictement contrôlées par le serveur.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Mon micro ne fonctionne pas',
                'Règles de la salle',
                isModerator ? 'Conseils pour gérer un perturbateur' : 'Comment lever la main ?',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={guardBusy}
                  onClick={(e) => void handleGuardSubmit(e, preset)}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer text-left"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 pt-1">
              {guardHistory.map((item, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    item.role === 'user'
                      ? 'bg-[#2563EB] text-white ml-6'
                      : 'bg-white/5 border border-white/10 text-slate-100 mr-3'
                  }`}
                >
                  {item.text}
                </div>
              ))}
              {guardBusy && (
                <p className="text-xs text-[#60A5FA]">LUDO AI CLASS GUARD rédige sa réponse…</p>
              )}
              {guardError && <p className="text-xs text-red-300">{guardError}</p>}
            </div>
          </div>
        )}
      </div>

      {/* Bottom contextual composer */}
      {activeTab === 'chat' && (
        <form
          onSubmit={handleChatSubmit}
          className="p-3 border-t border-white/10 bg-[#0B1537] space-y-2"
        >
          {isModerator && (
            <label className="flex items-center gap-2 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={isAnnouncement}
                onChange={(e) => setIsAnnouncement(e.target.checked)}
              />
              <span>Envoyer comme annonce importante</span>
            </label>
          )}
          {chatEnabled || isModerator ? (
            <div className="flex gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Écrire un message…"
                maxLength={1500}
                className="flex-1 min-w-0 h-10 px-3 text-xs rounded-xl bg-white/10 border border-white/15 text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
              <button
                type="submit"
                disabled={!chatText.trim() || chatBusy}
                aria-label="Envoyer le message"
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-1">
              Le chat est désactivé par l’enseignant.
            </p>
          )}
        </form>
      )}

      {activeTab === 'qa' && (
        <form
          onSubmit={handleQuestionSubmit}
          className="p-3 border-t border-white/10 bg-[#0B1537] flex gap-2"
        >
          <input
            type="text"
            value={qText}
            onChange={(e) => setQText(e.target.value)}
            placeholder="Poser une question à l’enseignant…"
            maxLength={800}
            className="flex-1 min-w-0 h-10 px-3 text-xs rounded-xl bg-white/10 border border-white/15 text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
          />
          <button
            type="submit"
            disabled={!qText.trim()}
            className="h-10 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-xs font-semibold text-white shrink-0 cursor-pointer"
          >
            Poser
          </button>
        </form>
      )}

      {activeTab === 'ai_guard' && (
        <form
          onSubmit={(e) => void handleGuardSubmit(e)}
          className="p-3 border-t border-white/10 bg-[#0B1537] flex gap-2"
        >
          <input
            type="text"
            value={guardInput}
            onChange={(e) => setGuardInput(e.target.value)}
            placeholder="Question technique ou règle…"
            maxLength={1000}
            className="flex-1 min-w-0 h-10 px-3 text-xs rounded-xl bg-white/10 border border-white/15 text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
          />
          <button
            type="submit"
            disabled={!guardInput.trim() || guardBusy}
            aria-label="Envoyer à LUDO AI CLASS GUARD"
            className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      )}

      {/* Logged Moderation Exclusion Modal */}
      {modTarget && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmMod}
            className="bg-[#0B1537] border border-white/15 rounded-2xl max-w-md w-full p-5 space-y-4 text-white shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold">
                  {modTarget.action === 'temp_kick'
                    ? 'Exclusion temporaire'
                    : modTarget.action === 'expel'
                      ? 'Expulsion de la session'
                      : 'Blocage de la session'}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Participant : {modTarget.participant.fullName} · Action journalisée avec auteur, date et motif.
                </p>
              </div>
            </div>

            {modTarget.action === 'temp_kick' && (
              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">Durée d’exclusion (minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={modDuration}
                  onChange={(e) => setModDuration(Number(e.target.value) || 15)}
                  className="w-full h-9 px-3 rounded-lg bg-white/10 border border-white/15 text-white font-mono"
                />
              </label>
            )}

            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">Motif obligatoire (min. 3 caractères)</span>
              <textarea
                rows={3}
                required
                minLength={3}
                value={modReason}
                onChange={(e) => setModReason(e.target.value)}
                placeholder="Ex. Perturbation répétée du cours malgré avertissement."
                className="w-full p-2.5 rounded-lg bg-white/10 border border-white/15 text-white focus:outline-none focus:ring-2 focus:ring-red-400"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModTarget(null)}
                className="h-9 px-3.5 text-xs rounded-lg bg-white/10 text-slate-200 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={modBusy || modReason.trim().length < 3}
                className="h-9 px-4 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white cursor-pointer"
              >
                {modBusy ? 'Application…' : 'Confirmer et journaliser'}
              </button>
            </div>
          </form>
        </div>
      )}
    </aside>
  );
}
