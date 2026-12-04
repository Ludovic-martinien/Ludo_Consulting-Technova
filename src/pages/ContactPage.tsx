import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildWhatsAppUrl, sanitizeHref } from '../lib/format';

export function ContactPage() {
  const { lang, t, settings, profile, apiFetch, showToast } = useApp();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName((v) => v || profile.fullName || '');
      setEmail((v) => v || profile.email || '');
      setPhone((v) => v || profile.phone || '');
    }
  }, [profile]);

  const waUrl = buildWhatsAppUrl(
    settings?.whatsappNumber,
    lang === 'fr'
      ? 'Bonjour Ludo_Consulting_Technolova, je vous contacte depuis la plateforme web.'
      : 'Hello Ludo_Consulting_Technolova, reaching out from your website.'
  );

  const socials = [
    { label: 'LinkedIn', url: sanitizeHref(settings?.linkedinUrl) },
    { label: 'Facebook', url: sanitizeHref(settings?.facebookUrl) },
    { label: 'Instagram', url: sanitizeHref(settings?.instagramUrl) },
    { label: 'X / Twitter', url: sanitizeHref(settings?.xUrl) },
    { label: 'YouTube', url: sanitizeHref(settings?.youtubeUrl) },
  ].filter((s): s is { label: string; url: string } => Boolean(s.url));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/contact', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, phone, subject, message }),
      });
      setSent(true);
      setSubject('');
      setMessage('');
      showToast(
        lang === 'fr' ? 'Message envoyé avec succès.' : 'Message sent successfully.',
        'success'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’envoi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F8FAFC] pb-20">
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-18">
          <p className="text-xs font-medium text-[#C5A059] tracking-wide mb-3">
            Ludo_Consulting_Technolova · {settings?.cityCountry || 'Libreville, Gabon'}
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight">
            {lang === 'fr' ? 'Contactez notre équipe' : 'Contact our team'}
          </h1>
          <p className="mt-4 text-base text-slate-300 max-w-2xl leading-relaxed">
            {lang === 'fr'
              ? 'Questions sur une formation Ludo Academy, suivi de commande, partenariat ou projet sur mesure : écrivez-nous via le formulaire ou sur WhatsApp.'
              : 'Questions about Ludo Academy courses, order verification, partnerships, or custom engineering: write to us below or via WhatsApp.'}
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Form */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-7 sm:p-9">
          <h2 className="text-xl font-bold text-[#0B132B] mb-6">
            {lang === 'fr' ? 'Envoyer un message' : 'Send a message'}
          </h2>

          {sent ? (
            <div className="p-6 bg-[#F8FAFC] border border-emerald-200 rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  {lang === 'fr'
                    ? 'Merci ! Votre message a été enregistré.'
                    : 'Thank you! Your message has been received.'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {lang === 'fr'
                  ? 'Notre équipe le consultera depuis le tableau de bord administrateur et vous répondra rapidement.'
                  : 'Our team will review it in the Admin Dashboard and get back to you promptly.'}
              </p>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
              >
                {lang === 'fr' ? 'Écrire un autre message' : 'Write another message'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="c-name" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                    {lang === 'fr' ? 'Nom complet *' : 'Full name *'}
                  </label>
                  <input
                    id="c-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                  />
                </div>
                <div>
                  <label htmlFor="c-email" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                    {lang === 'fr' ? 'Adresse e-mail *' : 'Email address *'}
                  </label>
                  <input
                    id="c-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="c-phone" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                    {lang === 'fr' ? 'Téléphone (facultatif)' : 'Phone (optional)'}
                  </label>
                  <input
                    id="c-phone"
                    type="tel"
                    placeholder="+241 ..."
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                  />
                </div>
                <div>
                  <label htmlFor="c-subject" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                    {lang === 'fr' ? 'Objet *' : 'Subject *'}
                  </label>
                  <input
                    id="c-subject"
                    type="text"
                    required
                    minLength={3}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="c-message" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                  {lang === 'fr' ? 'Message *' : 'Message *'}
                </label>
                <textarea
                  id="c-message"
                  required
                  minLength={10}
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center h-11 px-6 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {submitting
                  ? lang === 'fr'
                    ? 'Envoi en cours...'
                    : 'Sending...'
                  : lang === 'fr'
                    ? 'Envoyer le message'
                    : 'Send message'}
              </button>
            </form>
          )}
        </div>

        {/* Configurable coordinates */}
        <aside id="assistance" className="lg:col-span-5 space-y-6 scroll-mt-24">
          <div className="bg-white border border-slate-200 rounded-xl p-7 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-[#0B132B]">
                {lang === 'fr' ? 'Assistance & coordonnées officielles' : 'Support & official contact'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'fr'
                  ? 'Renseignées et modifiables depuis l’espace administrateur.'
                  : 'Configurable directly from the Admin Settings panel.'}
              </p>
            </div>

            <dl className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 text-[#2563EB] mt-1 shrink-0" />
                <div>
                  <dt className="text-xs text-slate-500">E-mail</dt>
                  <dd className="text-[#0B132B] font-medium">
                    <a
                      href={`mailto:${settings?.contactEmail || 'ludo.consulting3@gmail.com'}`}
                      className="hover:text-[#2563EB] transition-colors break-all"
                    >
                      {settings?.contactEmail || 'ludo.consulting3@gmail.com'}
                    </a>
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#2563EB] mt-1 shrink-0" />
                <div>
                  <dt className="text-xs text-slate-500">{lang === 'fr' ? 'Téléphone' : 'Phone'}</dt>
                  <dd className="text-[#0B132B] font-mono text-xs sm:text-sm tabular-nums">
                    <a
                      href={`tel:${(settings?.contactPhone || '+241 06 65 42 35').replace(/[^\d+]/g, '')}`}
                      className="hover:text-[#2563EB] transition-colors"
                    >
                      {settings?.contactPhone || '+241 06 65 42 35'}
                    </a>
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#2563EB] mt-1 shrink-0" />
                <div>
                  <dt className="text-xs text-slate-500">{lang === 'fr' ? 'Localisation' : 'Location'}</dt>
                  <dd className="text-[#0B132B]">
                    {settings?.address || 'Libreville, Gabon'}
                  </dd>
                </div>
              </div>
            </dl>

            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <a
                href={waUrl || 'https://wa.me/24106654235'}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                {t.whatsappCta}
              </a>
              <div className="grid grid-cols-2 gap-2.5">
                <a
                  href="https://whatsapp.com/channel/0029Vb89zwc84OmE3NfiNV28"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1 h-9 px-3 text-xs font-medium text-[#0B132B] border border-slate-200 hover:border-emerald-600 hover:text-emerald-700 rounded-lg transition-colors"
                >
                  {lang === 'fr' ? 'Chaîne WhatsApp' : 'Channel'}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
                <a
                  href="https://wa.me/c/24106654235"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1 h-9 px-3 text-xs font-medium text-[#0B132B] border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] rounded-lg transition-colors"
                >
                  {lang === 'fr' ? 'Catalogue' : 'Catalog'}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-7 space-y-3">
            <h3 className="text-sm font-bold text-[#0B132B]">
              {lang === 'fr' ? 'Réseaux sociaux' : 'Social channels'}
            </h3>
            {socials.length > 0 ? (
              <div className="flex flex-wrap gap-3">
                {socials.map((s) => (
                  <a
                    key={s.label}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#0B132B] border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] rounded-lg transition-colors"
                  >
                    {s.label}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 leading-relaxed">
                {lang === 'fr'
                  ? 'Ajoutez vos liens officiels (LinkedIn, Facebook, Instagram, X, YouTube) dans Administration → Paramètres du site.'
                  : 'Add your official social profile URLs in Admin → Site Settings.'}
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
