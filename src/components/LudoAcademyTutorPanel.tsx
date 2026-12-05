import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  GraduationCap,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { formatDateTime } from '../lib/format';
import { SafeMarkdown } from './SafeMarkdown';
import type { EnrollmentRecord } from '../types/platform';
import type { AiConversationRecord, AiMessageRecord } from '../types/aiManager';

interface LudoAcademyTutorPanelProps {
  enrollments: EnrollmentRecord[];
  apiFetch: <T = unknown>(
    url: string,
    init?: RequestInit & { requireAuth?: boolean }
  ) => Promise<T>;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const TUTOR_PROMPTS = [
  'Explique-moi la notion clé de ma formation avec un exemple concret.',
  'Propose-moi un mini-quiz de 5 questions pour réviser.',
  'Donne-moi un exercice pratique progressif en Python ou JavaScript.',
  'Aide-moi à corriger et comprendre un bout de code.',
];

export function LudoAcademyTutorPanel({
  enrollments,
  apiFetch,
  showToast,
}: LudoAcademyTutorPanelProps) {
  const [status, setStatus] = useState<{
    available: boolean;
    agentStatus: string;
    agentName?: string;
  } | null>(null);
  const [conversations, setConversations] = useState<AiConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiMessageRecord[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [courseId, setCourseId] = useState<string>(
    enrollments[0]?.courseId ? String(enrollments[0].courseId) : ''
  );
  const [learnerLevel, setLearnerLevel] = useState<'debutant' | 'intermediaire' | 'avance'>(
    'intermediaire'
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadInit = useCallback(async () => {
    setLoadingInit(true);
    try {
      const [st, convs] = await Promise.all([
        apiFetch<{ available: boolean; agentStatus: string; agentName?: string }>(
          '/api/ai/academy/status',
          { requireAuth: true }
        ),
        apiFetch<AiConversationRecord[]>('/api/ai/academy/conversations', {
          requireAuth: true,
        }),
      ]);
      setStatus(st);
      setConversations(convs);
      if (convs.length > 0 && activeConvId === null) {
        setActiveConvId(convs[0].id);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de charger le tuteur IA.',
        'error'
      );
    } finally {
      setLoadingInit(false);
    }
  }, [apiFetch, showToast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void loadInit();
  }, [loadInit]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    let alive = true;
    setLoadingMsgs(true);
    apiFetch<AiMessageRecord[]>(`/api/ai/academy/conversations/${activeConvId}/messages`, {
      requireAuth: true,
    })
      .then((rows) => {
        if (alive) setMessages(rows);
      })
      .catch(() => {
        if (alive) setMessages([]);
      })
      .finally(() => {
        if (alive) setLoadingMsgs(false);
      });
    return () => {
      alive = false;
    };
  }, [activeConvId, apiFetch]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleSend = async (promptOverride?: string) => {
    const content = (promptOverride ?? input).trim();
    if (!content || sending) return;
    if (!promptOverride) setInput('');

    const optimistic: AiMessageRecord = {
      id: -Date.now(),
      conversationId: activeConvId || 0,
      role: 'user',
      content,
      totalTokens: 0,
      modelUsed: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setSending(true);
    try {
      const res = await apiFetch<{
        conversation: AiConversationRecord;
        reply: string;
        model: string;
        totalTokens: number;
      }>('/api/ai/academy/chat', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          message: content,
          conversationId: activeConvId,
          courseId: courseId ? Number(courseId) : null,
          learnerLevel,
        }),
      });
      setActiveConvId(res.conversation.id);
      setConversations((prev) => {
        const rest = prev.filter((c) => c.id !== res.conversation.id);
        return [res.conversation, ...rest];
      });
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          conversationId: res.conversation.id,
          role: 'assistant',
          content: res.reply,
          totalTokens: res.totalTokens,
          modelUsed: res.model,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      showToast(
        err instanceof Error ? err.message : 'Erreur lors de l’échange avec le tuteur IA.',
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  if (loadingInit) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#2563EB]" />
        Chargement de votre tuteur pédagogique <strong>LUDO AI ACADEMY</strong>...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header banner */}
      <div className="bg-gradient-to-r from-[#0B1537] via-[#102A56] to-[#1D4ED8] text-white rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-200">
            <GraduationCap className="w-4 h-4 text-[#60A5FA]" />
            <span>{status?.agentName || 'LUDO AI ACADEMY'} · Espace privé isolé</span>
          </div>
          <h2 className="text-lg font-extrabold tracking-tight">
            Votre tuteur pédagogique personnel
          </h2>
          <p className="text-xs text-blue-100/90 max-w-2xl">
            Posez vos questions de cours, demandez des exercices, quiz ou explications de code Python
            / JavaScript. Vos conversations sont strictement privées et liées uniquement à vos
            propres inscriptions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#0B1537] shrink-0">
          {enrollments.length > 0 && (
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              aria-label="Formation ciblée"
              className="h-9 px-3 rounded-xl bg-white border border-white/20 font-medium max-w-[230px]"
            >
              <option value="">Toutes mes formations</option>
              {enrollments.map((enr) => (
                <option key={enr.id} value={enr.courseId}>
                  {enr.course?.title || `Formation #${enr.courseId}`}
                </option>
              ))}
            </select>
          )}
          <select
            value={learnerLevel}
            onChange={(e) =>
              setLearnerLevel(e.target.value as 'debutant' | 'intermediaire' | 'avance')
            }
            aria-label="Niveau pédagogique"
            className="h-9 px-3 rounded-xl bg-white border border-white/20 font-medium"
          >
            <option value="debutant">Niveau : Débutant</option>
            <option value="intermediaire">Niveau : Intermédiaire</option>
            <option value="avance">Niveau : Avancé</option>
          </select>
        </div>
      </div>

      {/* Transparency / grade disclaimer */}
      <div className="flex items-start gap-2.5 text-xs bg-[#EFF6FF] border border-blue-200/80 text-[#102A56] rounded-xl px-4 py-2.5">
        <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
        <p>
          Les quiz, exercices et corrections générés par <strong>LUDO AI ACADEMY</strong> servent
          exclusivement à votre entraînement : l’assistant ne modifie jamais vos notes, certificats
          ou statuts officiels d’inscription.
        </p>
      </div>

      {status && !status.available && (
        <div className="flex items-start gap-2.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            Le tuteur <strong>LUDO AI ACADEMY</strong> est actuellement{' '}
            {status.agentStatus === 'paused' ? 'mis en pause' : 'indisponible'} par l’administration.
            Vous pouvez néanmoins consulter votre historique ci-dessous.
          </p>
        </div>
      )}

      {/* Split conversation sidebar + active thread */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-2xl p-3 flex flex-col gap-2 max-h-[540px]">
          <button
            type="button"
            onClick={() => {
              setActiveConvId(null);
              setMessages([]);
            }}
            className="w-full h-9 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Nouvelle session</span>
          </button>

          <div className="flex-1 overflow-y-auto space-y-1 pt-1">
            {conversations.length === 0 ? (
              <p className="text-[11px] text-slate-400 text-center py-8 px-2">
                Aucune conversation enregistrée. Démarrez votre première session d’étude !
              </p>
            ) : (
              conversations.map((c) => {
                const active = c.id === activeConvId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveConvId(c.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EFF6FF] border-blue-300 text-[#0B1537]'
                        : 'bg-white border-transparent hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <p className="text-xs font-semibold truncate">{c.title}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {formatDateTime(c.lastMessageAt)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <div className="lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-2xl flex flex-col h-[540px] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F8FAFC]">
            {loadingMsgs ? (
              <div className="py-16 text-center text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#2563EB]" />
                Chargement de la conversation...
              </div>
            ) : messages.length === 0 ? (
              <div className="py-8 max-w-lg mx-auto text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] border border-blue-200 text-[#2563EB] flex items-center justify-center mx-auto">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#0B1537]">
                    Comment puis-je vous aider aujourd’hui ?
                  </h3>
                  <p className="text-xs text-slate-500">
                    Choisissez une suggestion ou collez directement votre question ou votre code.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {TUTOR_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={sending || (status !== null && !status.available)}
                      onClick={() => void handleSend(p)}
                      className="p-3 rounded-xl bg-white hover:bg-[#EFF6FF] border border-slate-200 hover:border-blue-300 text-xs text-[#102A56] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 shadow-2xs ${
                      m.role === 'user'
                        ? 'bg-[#0B1537] text-white rounded-br-sm text-xs'
                        : 'bg-white border border-blue-100 text-slate-700 rounded-bl-sm'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap leading-relaxed break-words">{m.content}</p>
                    ) : (
                      <SafeMarkdown content={m.content} />
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="bg-white border border-blue-100 rounded-2xl rounded-bl-sm px-4 py-3 text-xs text-slate-500 inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                  <span>LUDO AI ACADEMY rédige une explication...</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-end gap-2"
          >
            <textarea
              rows={2}
              value={input}
              maxLength={2500}
              disabled={sending || (status !== null && !status.available)}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                status && !status.available
                  ? 'Tuteur momentanément indisponible'
                  : 'Posez votre question, collez un extrait de code ou demandez un quiz... (Entrée pour envoyer)'
              }
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs text-[#0B1537] resize-none focus:outline-none focus:border-[#2563EB] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim() || (status !== null && !status.available)}
              className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Envoyer</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
