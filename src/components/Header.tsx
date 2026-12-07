import { useState } from 'react';
import { Menu, Shield, ShoppingBag, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './pwa/PWAInstallButton';

export function Header() {
  const { path, navigate, t, profile, settings, cartCount, setCartOpen, lang, setLang } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: '/', label: t.navHome },
    { href: '/academy', label: t.navAcademy },
    { href: '/solutions', label: t.navSolutions },
    { href: '/market', label: t.navMarket },
    { href: '/contact', label: t.navContact },
  ];

  const isActive = (href: string) => {
    if (href === '/') return path === '/';
    return path === href || path.startsWith(`${href}/`);
  };

  const handleNav = (href: string) => {
    setMobileOpen(false);
    navigate(href);
  };

  const primaryActionTarget = profile ? '/espace' : '/auth';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark + customizable logo slot (single line) */}
        <BrandMark logoUrl={settings?.logoUrl} onClick={() => handleNav('/')} />

        {/* Zone 2: 5 concise single-line navigation links */}
        <nav aria-label="Navigation principale" className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.href);
                }}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'text-[#0B132B]' : 'text-slate-600 hover:text-[#0B132B]'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 right-0 -bottom-[21px] h-[2px] transition-opacity ${
                    active ? 'bg-[#2563EB] opacity-100' : 'bg-transparent opacity-0'
                  }`}
                />
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Primary action (+ compact cart icon only when items > 0 or on market) */}
        <div className="flex items-center gap-3 shrink-0">
          {(cartCount > 0 || path.startsWith('/market')) && (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`${t.cart} (${cartCount})`}
              className="relative inline-flex items-center justify-center h-10 px-2.5 text-slate-700 hover:text-[#0B132B] rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-[18px] h-[18px]" />
              {cartCount > 0 && (
                <span className="ml-1.5 text-xs font-mono font-semibold tabular-nums text-[#2563EB]">
                  {cartCount}
                </span>
              )}
            </button>
          )}

          <div className="hidden lg:block shrink-0">
            <PWAInstallButton variant="header" />
          </div>

          {profile?.role === 'admin' && (
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                handleNav('/admin');
              }}
              title={t.adminSpace}
              className={`hidden sm:inline-flex items-center justify-center gap-1.5 h-10 px-3 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                path.startsWith('/admin')
                  ? 'bg-[#0B132B] text-white border-[#0B132B]'
                  : 'border-slate-200 text-[#0B132B] hover:bg-slate-100'
              }`}
            >
              <Shield className="w-4 h-4 text-[#C5A059]" aria-hidden="true" />
              <span>Admin</span>
            </a>
          )}

          <a
            href={primaryActionTarget}
            onClick={(e) => {
              e.preventDefault();
              handleNav(primaryActionTarget);
            }}
            className="hidden sm:inline-flex items-center justify-center h-10 px-4 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {profile ? t.mySpace : t.signIn}
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 text-[#0B132B] rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation panel */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-slate-200 px-4 pt-3 pb-5 space-y-1">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.href);
                }}
                className={`block px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-slate-100 text-[#0B132B]' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </a>
            );
          })}

          {profile?.role === 'admin' && (
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                handleNav('/admin');
              }}
              className="block px-3 py-3 rounded-lg text-sm font-medium text-[#0B132B] hover:bg-slate-50"
            >
              {t.adminSpace}
            </a>
          )}

          <div className="pt-3 mt-3 border-t border-slate-200 space-y-2.5">
            <PWAInstallButton variant="mobile" onActionComplete={() => setMobileOpen(false)} />
            <div className="flex items-center justify-between gap-3">
              <a
                href={primaryActionTarget}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(primaryActionTarget);
                }}
                className="flex-1 inline-flex items-center justify-center h-11 px-4 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors"
              >
                {profile ? t.mySpace : t.signIn}
              </a>
              <button
                type="button"
                onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
                className="h-11 px-3.5 text-xs font-mono font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {lang === 'fr' ? 'EN' : 'FR'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
