import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { LiveAccessDenialPayload } from '../../lib/liveClass/types';

interface Props {
  denial: LiveAccessDenialPayload;
  requestedCode: string;
  onRetry?: () => void;
}

export function LiveAccessDeniedView({ denial, requestedCode, onRetry }: Props) {
  const { navigate, profile, apiFetch } = useApp();
  const [question, setQuestion] = useState('');
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const isTooEarly = denial.reasonCode === 'TOO_EARLY';
  const isAuthNeeded = denial.reasonCode === 'UNAUTHENTICATED';
  const isEnded = denial.reasonCode === 'SESSION_ENDED';
  const isPendingPay = denial.reasonCode === 'ENROLLMENT_PAYMENT_PENDING';

  const handleAskGuard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !profile) return;
    setAsking(true);
    setAiError(null);
    try {
      const res = await apiFetch<{ answer: string }>('/api/live/ai-guard/ask', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          question: `Refus d'accès (${denial.reasonCode}) sur la salle ${requestedCode}. Question : ${question.trim()}`,
        }),
      });
      setAiReply(res.answer);
      setQuestion('');
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Impossible de joindre LUDO AI CLASS GUARD pour le moment.'
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1537] text-white flex flex-col">
      {/* Subtle minimal top bar */}
      <header className="border-b border-white/10 bg-[#0B1537]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate(profile ? '/live' : '/academy')}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{profile ? 'Mes cours en direct' : 'LUDO ACADEMY'}</span>
          </button>
          <span className="text-xs font-mono text-slate-400 truncate">
            LUDO LIVE CLASS · Contrôle serveur
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        {/* Official deterministic denial card */}
        <section className="rounded-2xl bg-white text-[#0B1537] border border-slate-200 shadow-2xl overflow-hidden">
          <div className="p-6 sm:p-10 space-y-6">
            <div className="flex items-start gap-4">
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                  isTooEarly
                    ? 'bg-blue-50 text-[#2563EB]'
                    : isEnded
                      ? 'bg-slate-100 text-slate-700'
                      : isPendingPay
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-red-50 text-red-600'
                }`}
              >
                {isTooEarly ? (
                  <Clock className="w-6 h-6" />
                ) : isAuthNeeded ? (
                  <Lock className="w-6 h-6" />
                ) : isPendingPay ? (
                  <AlertTriangle className="w-6 h-6" />
                ) : (
                  <ShieldAlert className="w-6 h-6" />
                )}
              </div>
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  <span>LUDO LIVE CLASS</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>
                    {isTooEarly
                      ? 'Salle programmée'
                      : isEnded
                        ? 'Session clôturée'
                        : isAuthNeeded
                          ? 'Connexion requise'
                          : isPendingPay
                            ? 'Paiement en attente'
                            : 'Protection de salle privée'}
                  </span>
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1537] text-balance">
                  {isTooEarly
                    ? 'La salle ouvrira bientôt'
                    : isEnded
                      ? 'Cette visioconférence est terminée'
                      : isAuthNeeded
                        ? 'Connexion requise pour accéder à la salle'
                        : isPendingPay
                          ? 'Inscription en attente de validation'
                          : 'Accès non autorisé à cette salle'}
                </h1>
              </div>
            </div>

            {/* Official verbatim message */}
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-5 sm:p-6">
              <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed whitespace-pre-line">
                {denial.standardMessage}
              </p>
              {denial.anomalyFlagged && (
                <p className="mt-4 pt-3 border-t border-slate-200 text-xs text-red-700 font-medium">
                  Plusieurs tentatives d’accès refusées ont été détectées et journalisées pour la sécurité de l’établissement.
                </p>
              )}
            </div>

            {/* Primary navigation actions */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {isAuthNeeded ? (
                <button
                  type="button"
                  onClick={() => navigate('/auth')}
                  className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors cursor-pointer"
                >
                  <span>Se connecter à mon compte</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/live')}
                  className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Revenir à mon espace de formation</span>
                </button>
              )}

              {profile && (
                <button
                  type="button"
                  onClick={() => navigate('/espace')}
                  className="inline-flex items-center gap-2 h-11 px-4 text-sm font-medium text-[#0B1537] bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                >
                  <span>Mon espace personnel</span>
                </button>
              )}

              {isTooEarly && onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-2 h-11 px-4 text-sm font-medium text-[#2563EB] hover:bg-blue-50 rounded-xl transition-colors cursor-pointer"
                >
                  <span>Vérifier à nouveau</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate('/contact')}
                className="inline-flex items-center gap-2 h-11 px-4 text-sm font-medium text-slate-600 hover:text-[#0B1537] transition-colors cursor-pointer"
              >
                <span>Contacter LUDO_CONSULTING</span>
              </button>
            </div>
          </div>

          {/* LUDO AI CLASS GUARD assistant panel */}
          <div className="bg-[#EFF6FF] border-t border-blue-100 p-6 sm:p-10 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#0B1537] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#60A5FA]" />
              </div>
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="font-bold text-[#0B1537]">LUDO AI CLASS GUARD</span>
                  <span aria-hidden="true">·</span>
                  <span>Accompagnement & explication instantanée</span>
                </div>
                <p className="text-sm text-[#102A56] leading-relaxed whitespace-pre-line pt-1">
                  {denial.aiGuardMessage}
                </p>
              </div>
            </div>

            {/* User's OWN authorized courses only */}
            {denial.authorizedCourses.length > 0 && (
              <div className="pt-2 space-y-2.5">
                <p className="text-xs font-semibold text-[#102A56]">
                  Vos formations autorisées ({denial.authorizedCourses.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {denial.authorizedCourses.map((c) => (
                    <div
                      key={c.courseId}
                      className="rounded-xl bg-white border border-blue-100 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0B1537] truncate">{c.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {c.nextSessionTitle
                            ? `${c.nextSessionStatus === 'live' ? 'En direct · ' : ''}${c.nextSessionTitle}`
                            : c.accessType === 'teacher_assignment'
                              ? 'Formation attribuée (enseignant)'
                              : c.accessType === 'invitation'
                                ? 'Invitation active'
                                : 'Inscription active'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(c.nextSessionCode ? `/live/salle/${c.nextSessionCode}` : '/live')
                        }
                        className="h-9 px-3 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {c.nextSessionStatus === 'live' ? 'Rejoindre' : 'Ouvrir'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ask LUDO AI CLASS GUARD (advisory only) */}
            {profile && (
              <div className="pt-3 border-t border-blue-200/70 space-y-3">
                <form onSubmit={handleAskGuard} className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <MessageSquare className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Poser une question à LUDO AI CLASS GUARD (ex. comment obtenir l’accès ?)"
                      className="w-full h-11 pl-10 pr-4 text-sm text-[#0B1537] bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                      maxLength={600}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="inline-flex items-center justify-center gap-2 h-11 px-4 text-sm font-semibold text-white bg-[#0B1537] hover:bg-[#102A56] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{asking ? 'Analyse…' : 'Demander'}</span>
                  </button>
                </form>

                {aiReply && (
                  <div className="rounded-xl bg-white border border-blue-200 p-4 text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                    {aiReply}
                  </div>
                )}
                {aiError && <p className="text-xs text-red-700">{aiError}</p>}
                <p className="text-[11px] text-slate-500">
                  Le contrôle d’accès est appliqué automatiquement par le serveur selon vos inscriptions validées. L’assistant IA vous oriente et répond à vos questions sans modifier vos autorisations.
                </p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
