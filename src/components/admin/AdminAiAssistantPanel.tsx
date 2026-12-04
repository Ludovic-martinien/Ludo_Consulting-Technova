import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Download,
  Lock,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  User,
} from 'lucide-react';
import { formatDateTime, formatXaf } from '../../lib/format';
import type { AdminAiMessage } from '../../types/platform';

type ApiFetchFn = <T = unknown>(
  url: string,
  init?: RequestInit & { requireAuth?: boolean }
) => Promise<T>;

interface BriefingResponse {
  generatedAt: string;
  aiConfigured: boolean;
  topCourse: {
    title: string;
    enrollmentsCount: number;
    confirmedRevenueXaf: number;
  } | null;
  kpis: {
    totalRevenueXaf: number;
    monthRevenueXaf: number;
    pendingRevenueXaf: number;
    paymentsPending: number;
    paymentsProcessing: number;
    totalUsers: number;
    activeLearners: number;
    openFraudAlerts: number;
  };
}

interface AdminAiAssistantPanelProps {
  adminName: string;
  apiFetch: ApiFetchFn;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const STARTER_PROMPTS = [
  'Quel est le chiffre d’affaires de ce mois ?',
  'Quelle formation génère le plus de revenus ?',
  'Combien de paiements sont encore en attente ?',
  'Prépare un rapport mensuel complet de l’activité.',
  'Résume l’activité quotidienne et les nouvelles inscriptions.',
  'Y a-t-il des anomalies ou alertes de fraude à vérifier ?',
];

/** Safe inline bold parser without dangerouslySetInnerHTML */
function renderInlineText(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0B1537]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function SafeStructuredAnswer({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed text-slate-700">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-1.5" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={i} className="font-display text-sm font-bold text-[#0B1537] pt-2">
              {renderInlineText(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ') || line.startsWith('# ')) {
          return (
            <h3 key={i} className="font-display text-[15px] font-bold text-[#0B1537] pt-2.5">
              {renderInlineText(line.replace(/^#+\s*/, ''))}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('• ') || line.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] mt-2 shrink-0" />
              <p className="flex-1">{renderInlineText(line.slice(2))}</p>
            </div>
          );
        }
        return <p key={i}>{renderInlineText(line)}</p>;
      })}
    </div>
  );
}

export function AdminAiAssistantPanel({
  adminName,
  apiFetch,
  showToast,
}: AdminAiAssistantPanelProps) {
  const [briefing, setBriefing] = useState<BriefingResponse | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(true);
  const [messages, setMessages] = useState<AdminAiMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadBriefing = useCallback(async () => {
    setLoadingBriefing(true);
    try {
      const data = await apiFetch<BriefingResponse>('/api/admin/ai/briefing', {
        requireAuth: true,
      });
      setBriefing(data);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors du chargement de la synthèse.',
        'error'
      );
    } finally {
      setLoadingBriefing(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    void loadBriefing();
  }, [loadBriefing]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;
    setErrorMsg(null);

    const userMsg: AdminAiMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await apiFetch<{ reply: string; snapshotAt: string }>('/api/admin/ai/chat', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory,
        }),
      });
      const aiMsg: AdminAiMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        snapshotAt: res.snapshotAt,
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de générer une réponse IA pour le moment.';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('Réponse copiée dans le presse-papiers.', 'success');
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      showToast('Copie impossible dans ce navigateur.', 'error');
    }
  };

  const handleDownloadReport = (text: string) => {
    const header = `RAPPORT LUDO AI ADMIN — LUDO_CONSULTING\nGénéré le : ${formatDateTime(
      new Date().toISOString(),
      'fr'
    )}\nAdministrateur : ${adminName}\nMode : Lecture seule sur données PostgreSQL vérifiées\n${'='.repeat(
      60
    )}\n\n`;
    const blob = new Blob([header + text], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ludo-ai-rapport-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Rapport téléchargé.', 'success');
  };

  const pendingPaymentsTotal =
    (briefing?.kpis.paymentsPending || 0) + (briefing?.kpis.paymentsProcessing || 0);

  return (
    <div className="space-y-5">
      {/* Top Executive Header */}
      <div className="v7-hero-banner rounded-2xl p-6 text-white relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-[#60A5FA]/20 blur-3xl"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-200">
              <Bot className="w-4 h-4 text-[#60A5FA]" />
              <span>AI Control Center · Accès administrateur exclusif</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              LUDO AI ADMIN
            </h1>
            <p className="text-sm text-blue-100/90 max-w-2xl">
              Assistant analytique connecté en lecture seule aux données réelles de
              LUDO_CONSULTING. Il résume l’activité, analyse vos performances commerciales et
              prépare vos rapports sans jamais inventer de chiffres.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadBriefing()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBriefing ? 'animate-spin' : ''}`} />
              Actualiser le contexte
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Nouvelle session
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Authorized Snapshot Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: 'CA du mois (réel)',
            value: briefing ? formatXaf(briefing.kpis.monthRevenueXaf, 'fr') : '—',
            sub: briefing ? `Total : ${formatXaf(briefing.kpis.totalRevenueXaf, 'fr')}` : '',
          },
          {
            label: 'Revenus en attente',
            value: briefing ? formatXaf(briefing.kpis.pendingRevenueXaf, 'fr') : '—',
            sub: `${pendingPaymentsTotal} paiement(s) non confirmé(s)`,
          },
          {
            label: 'Utilisateurs / Apprenants',
            value: briefing
              ? `${briefing.kpis.totalUsers} / ${briefing.kpis.activeLearners}`
              : '—',
            sub: briefing?.topCourse ? `Top : ${briefing.topCourse.title}` : 'Catalogue actif',
          },
          {
            label: 'Alertes sécurité ouvertes',
            value: briefing ? String(briefing.kpis.openFraudAlerts) : '—',
            sub: briefing?.generatedAt
              ? `Sync ${formatDateTime(briefing.generatedAt, 'fr')}`
              : 'Chargement…',
          },
        ].map((card) => (
          <div key={card.label} className="v7-glass-card rounded-2xl p-4">
            <p className="text-xs font-medium text-[#64748B]">{card.label}</p>
            <p className="mt-1.5 font-mono text-lg font-bold text-[#0B1537] tabular-nums truncate">
              {card.value}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 truncate">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Safeguard & AI Configuration Notice */}
      <div className="v7-glass-card rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#102A56]">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#2563EB] shrink-0" />
          <span>
            <strong>Mode lecture seule garanti :</strong> toutes les requêtes sont journalisées dans
            l’audit. L’assistant ne valide aucun paiement et ne modifie aucune donnée sensible.
          </span>
        </div>
        {briefing && !briefing.aiConfigured && (
          <span className="font-semibold text-amber-700 shrink-0">
            Clé serveur IA non détectée
          </span>
        )}
      </div>

      {/* Main Conversational Workspace */}
      <div className="v7-glass-card rounded-2xl flex flex-col overflow-hidden min-h-[480px] max-h-[680px]">
        {/* Messages area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-8 text-center space-y-6">
              <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] border border-blue-200 flex items-center justify-center mx-auto text-[#2563EB]">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold text-[#0B1537]">
                  Interrogez vos données en langage naturel
                </h2>
                <p className="text-xs sm:text-sm text-[#64748B]">
                  Sélectionnez une analyse rapide ou posez votre propre question sur le chiffre
                  d’affaires, les formations, les inscriptions, les paiements ou les anomalies.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendPrompt(prompt)}
                    className="p-3.5 rounded-xl bg-white hover:bg-[#EFF6FF]/70 border border-slate-200 hover:border-[#2563EB]/50 text-xs font-medium text-[#0B1537] transition-all text-left cursor-pointer disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={`flex items-start gap-3 ${
                  m.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-xl bg-[#0B1537] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4 text-[#60A5FA]" />
                  </div>
                )}

                <div
                  className={`max-w-2xl rounded-2xl px-4 py-3.5 ${
                    m.role === 'user'
                      ? 'bg-[#2563EB] text-white text-[13.5px] leading-relaxed shadow-xs'
                      : 'bg-white border border-slate-200/90 shadow-xs flex-1'
                  }`}
                >
                  {m.role === 'user' ? (
                    <p className="whitespace-pre-line">{m.content}</p>
                  ) : (
                    <>
                      <SafeStructuredAnswer content={m.content} />
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                        <span className="font-mono">
                          Données vérifiées ·{' '}
                          {formatDateTime(m.snapshotAt || m.createdAt, 'fr')}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopy(m.id, m.content)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-100 text-slate-600 cursor-pointer"
                          >
                            {copiedId === m.id ? (
                              <Check className="w-3 h-3 text-[#10B981]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            Copier
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadReport(m.content)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-100 text-slate-600 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            Exporter .md
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {m.role === 'user' && (
                  <div className="w-8 h-8 rounded-xl bg-[#EFF6FF] border border-blue-200 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </motion.div>
            ))
          )}

          {sending && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-[#0B1537] text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-[#60A5FA]" />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs text-[#64748B] flex items-center gap-2.5">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                <span>Analyse en cours sur les données autorisées de la base…</span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="p-3.5 sm:p-4 border-t border-slate-200/80 bg-white/90 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Posez une question à LUDO AI ADMIN (ex. Prépare un rapport mensuel)..."
            aria-label="Message pour LUDO AI ADMIN"
            maxLength={2000}
            disabled={sending}
            className="flex-1 h-11 px-4 rounded-xl bg-[#F5F7FB] border border-slate-200 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 text-sm text-[#0B1537] placeholder:text-slate-400 outline-none transition-all"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="h-11 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Analyser</span>
          </button>
        </form>
      </div>
    </div>
  );
}
