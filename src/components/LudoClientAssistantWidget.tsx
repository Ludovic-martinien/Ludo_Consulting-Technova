import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeMarkdown } from './SafeMarkdown';

interface ClientStatus {
  available: boolean;
  agentStatus: 'active' | 'paused' | 'disabled';
  canRegisterQuote: boolean;
  agentName?: string;
}

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const SESSION_STORAGE_KEY = 'ludo_ai_client_session_key';

const STARTER_CHIPS = [
  'Quelles formations propose LUDO ACADEMY ?',
  'Comment s’inscrire et payer une formation ?',
  'Quels services propose LUDO TECH ?',
  'Comment contacter l’équipe sur WhatsApp ?',
];

export function LudoClientAssistantWidget() {
  const { apiFetch, profile, navigate, showToast } = useApp();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'chat' | 'quote'>('chat');
  const [status, setStatus] = useState<ClientStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [sessionKey, setSessionKey] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(SESSION_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Bonjour ! Je suis **LUDO AI CLIENT**, l’assistant officiel de **LUDO_CONSULTING - TECHOVA**. Posez-moi vos questions sur **LUDO ACADEMY**, **LUDO TECH**, **LUDO SHOP** ou nos modalités de paiement.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteDoneRef, setQuoteDoneRef] = useState<string | null>(null);
  const [quoteForm, setQuoteForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    company: '',
    serviceType: 'Développement web / application',
    estimatedBudget: 'À définir',
    requestedDeadline: 'À discuter',
    description: '',
  });

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (profile) {
      setQuoteForm((prev) => ({
        ...prev,
        fullName: prev.fullName || profile.fullName || '',
        email: prev.email || profile.email || '',
        phone: prev.phone || profile.phone || '',
      }));
    }
  }, [profile]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingStatus(true);
    apiFetch<ClientStatus>('/api/ai/client/status')
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        if (active) {
          setStatus({ available: false, agentStatus: 'disabled', canRegisterQuote: false });
        }
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, open]);

  useEffect(() => {
    if (open && mode === 'chat') {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, mode]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setChatError(null);
    const userMsg: ChatBubble = {
      id: `u-${Date.now()}`,
      role: 'user',
      content,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');
    setSending(true);
    try {
      const res = await apiFetch<{
        reply: string;
        sessionKey: string;
        canRegisterQuote?: boolean;
      }>('/api/ai/client/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: content,
          ...(sessionKey ? { sessionKey } : {}),
        }),
      });
      if (res.sessionKey) {
        setSessionKey(res.sessionKey);
        try {
          window.sessionStorage.setItem(SESSION_STORAGE_KEY, res.sessionKey);
        } catch {
          // ignore storage restriction
        }
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Assistant momentanément indisponible.';
      setChatError(msg);
    } finally {
      setSending(false);
    }
  };

  const submitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteBusy(true);
    try {
      const res = await apiFetch<{ referenceCode: string; message: string }>(
        '/api/ai/client/quote',
        {
          method: 'POST',
          body: JSON.stringify(quoteForm),
        }
      );
      setQuoteDoneRef(res.referenceCode);
      showToast(res.message, 'success');
      setQuoteForm((prev) => ({ ...prev, description: '' }));
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible d’enregistrer la demande.',
        'error'
      );
    } finally {
      setQuoteBusy(false);
    }
  };

  return (
    <div className="fixed bottom-5 left-5 z-[55] flex flex-col items-start gap-3 max-w-[calc(100vw-2.5rem)]">
      {open && (
        <div
          role="dialog"
          aria-label="Assistant client LUDO AI CLIENT"
          className="w-[min(390px,calc(100vw-2.5rem))] h-[min(560px,calc(100vh-7rem))] bg-white rounded-2xl border border-blue-200/90 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-[#0B1537] via-[#102A56] to-[#1D4ED8] text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-[#60A5FA]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold tracking-tight truncate">
                  {status?.agentName || 'LUDO AI CLIENT'}
                </p>
                <p className="text-[11px] text-blue-100 flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      status?.available
                        ? 'bg-emerald-300'
                        : status?.agentStatus === 'paused'
                          ? 'bg-amber-300'
                          : 'bg-slate-300'
                    }`}
                  />
                  <span>
                    {loadingStatus
                      ? 'Vérification...'
                      : status?.available
                        ? 'En ligne · Réponse instantanée'
                        : status?.agentStatus === 'paused'
                          ? 'En pause administrative'
                          : 'Momentanément indisponible'}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {status?.canRegisterQuote && (
                <button
                  type="button"
                  onClick={() => {
                    setQuoteDoneRef(null);
                    setMode(mode === 'chat' ? 'quote' : 'chat');
                  }}
                  title={mode === 'chat' ? 'Demander un devis' : 'Retour au chat'}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold cursor-pointer"
                >
                  {mode === 'chat' ? (
                    <>
                      <FileText className="w-3 h-3" />
                      <span>Devis</span>
                    </>
                  ) : (
                    <>
                      <MessageSquare className="w-3 h-3" />
                      <span>Chat</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer l’assistant client"
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {mode === 'quote' ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs bg-[#F8FAFC]">
              {quoteDoneRef ? (
                <div className="bg-white rounded-xl border border-emerald-200 p-5 text-center space-y-3 my-6">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <h4 className="text-sm font-bold text-[#0B1537]">Demande enregistrée</h4>
                  <p className="text-slate-600 leading-relaxed">
                    Référence : <strong className="font-mono text-[#102A56]">{quoteDoneRef}</strong>.
                    Notre équipe validera votre proposition dans les meilleurs délais.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuoteDoneRef(null);
                      setMode('chat');
                    }}
                    className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                  >
                    Retour à la discussion
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void submitQuote(e)} className="space-y-2.5">
                  <p className="text-[11px] text-slate-600 bg-[#EFF6FF] border border-blue-200/80 rounded-lg p-2.5">
                    Enregistrez votre besoin directement : une demande officielle sera transmise à
                    l’administration (validation humaine obligatoire).
                  </p>
                  <input
                    required
                    minLength={2}
                    placeholder="Nom complet *"
                    value={quoteForm.fullName}
                    onChange={(e) => setQuoteForm({ ...quoteForm, fullName: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      type="email"
                      placeholder="E-mail *"
                      value={quoteForm.email}
                      onChange={(e) => setQuoteForm({ ...quoteForm, email: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                    />
                    <input
                      required
                      minLength={6}
                      placeholder="Téléphone *"
                      value={quoteForm.phone}
                      onChange={(e) => setQuoteForm({ ...quoteForm, phone: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <input
                    placeholder="Entreprise / Organisation (optionnel)"
                    value={quoteForm.company}
                    onChange={(e) => setQuoteForm({ ...quoteForm, company: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                  />
                  <select
                    value={quoteForm.serviceType}
                    onChange={(e) => setQuoteForm({ ...quoteForm, serviceType: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                  >
                    <option>Développement web / application</option>
                    <option>Intégration Intelligence Artificielle</option>
                    <option>Formation entreprise (LUDO ACADEMY)</option>
                    <option>Transformation digitale & conseil</option>
                    <option>Autre besoin numérique</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      placeholder="Budget estimé"
                      value={quoteForm.estimatedBudget}
                      onChange={(e) =>
                        setQuoteForm({ ...quoteForm, estimatedBudget: e.target.value })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                    />
                    <input
                      placeholder="Délai souhaité"
                      value={quoteForm.requestedDeadline}
                      onChange={(e) =>
                        setQuoteForm({ ...quoteForm, requestedDeadline: e.target.value })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <textarea
                    required
                    minLength={10}
                    rows={3}
                    placeholder="Décrivez brièvement votre projet (min. 10 caractères) *"
                    value={quoteForm.description}
                    onChange={(e) => setQuoteForm({ ...quoteForm, description: e.target.value })}
                    className="w-full p-3 rounded-lg border border-slate-200 bg-white"
                  />
                  <button
                    type="submit"
                    disabled={quoteBusy}
                    className="w-full h-9 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    {quoteBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Envoyer la demande de devis</span>
                  </button>
                </form>
              )}
            </div>
          ) : (
            <>
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F5F7FB]">
                {status && !status.available && !loadingStatus && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-2">
                    <p className="font-semibold">
                      {status.agentStatus === 'paused'
                        ? 'L’assistant IA est momentanément mis en pause par l’administrateur.'
                        : 'L’assistant IA n’est pas disponible pour le moment.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate('/contact');
                      }}
                      className="text-[#1D4ED8] font-semibold underline cursor-pointer"
                    >
                      Nous écrire via la page Contact →
                    </button>
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs ${
                        m.role === 'user'
                          ? 'bg-[#2563EB] text-white rounded-br-sm'
                          : 'bg-white border border-blue-100 text-slate-700 rounded-bl-sm'
                      }`}
                    >
                      {m.role === 'user' ? (
                        <p className="leading-relaxed whitespace-pre-wrap break-words">{m.content}</p>
                      ) : (
                        <SafeMarkdown content={m.content} compact />
                      )}
                    </div>
                  </div>
                ))}

                {sending && (
                  <div className="flex justify-start">
                    <div className="bg-white border border-blue-100 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-500 inline-flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                      <span>LUDO AI CLIENT prépare sa réponse...</span>
                    </div>
                  </div>
                )}

                {chatError && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-700">
                    {chatError}
                  </div>
                )}

                {messages.length <= 1 && status?.available && (
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    {STARTER_CHIPS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void sendMessage(q)}
                        className="text-left text-[11px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#EFF6FF] border border-blue-200/80 text-[#102A56] transition-colors cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
                className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
              >
                <input
                  value={input}
                  disabled={sending || (status !== null && !status.available)}
                  onChange={(e) => setInput(e.target.value)}
                  maxLength={1500}
                  placeholder={
                    status && !status.available
                      ? 'Assistant indisponible'
                      : 'Posez votre question...'
                  }
                  className="flex-1 h-9 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs text-[#0B1537] focus:outline-none focus:border-[#2563EB] disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={
                    sending || !input.trim() || (status !== null && !status.available)
                  }
                  aria-label="Envoyer"
                  className="w-9 h-9 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Floating toggle button — bottom-left to never collide with ToastBanner (bottom-right) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-2.5 h-12 px-4 rounded-2xl bg-[#0B1537] hover:bg-[#102A56] text-white border border-blue-400/30 shadow-xl transition-transform hover:-translate-y-0.5 cursor-pointer"
      >
        <span className="w-7 h-7 rounded-xl bg-[#2563EB] flex items-center justify-center">
          {open ? <X className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
        </span>
        <span className="text-xs font-bold tracking-tight hidden sm:inline">
          {open ? 'Fermer l’assistant' : 'Assistant IA Client'}
        </span>
      </button>
    </div>
  );
}
