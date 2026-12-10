import React from 'react';
import { X } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { PwaProvider } from './context/PwaContext';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { LudoClientAssistantWidget } from './components/LudoClientAssistantWidget';
import { PwaGlobalOverlays } from './components/pwa/PwaGlobalOverlays';
import { HomePage } from './pages/HomePage';
import { AcademyPage } from './pages/AcademyPage';
import { CourseDetailPage } from './pages/CourseDetailPage';
import { SolutionsPage } from './pages/SolutionsPage';
import { MarketPage } from './pages/MarketPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ContactPage } from './pages/ContactPage';
import { AboutPage } from './pages/AboutPage';
import { FaqPage } from './pages/FaqPage';
import { LegalPage } from './pages/LegalPage';
import { AuthPage } from './pages/AuthPage';
import { ClientSpacePage } from './pages/ClientSpacePage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderPaymentPage } from './pages/OrderPaymentPage';
import { LiveCoursesPage } from './pages/LiveCoursesPage';
import { LiveTeacherDashboardPage } from './pages/LiveTeacherDashboardPage';
import { LiveRoomPage } from './pages/LiveRoomPage';
import { InstallAppPage } from './pages/InstallAppPage';
import { NotFoundPage } from './pages/NotFoundPage';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 text-center">
          <div className="max-w-md bg-white border border-slate-200 rounded-2xl p-8 space-y-4">
            <h1 className="text-xl font-bold text-[#0B132B]">Une erreur d’affichage est survenue</h1>
            <p className="text-sm text-slate-600">
              Veuillez recharger la page. Si le problème persiste, contactez l’équipe LUDO_CONSULTING-TECHNOVA.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ToastBanner() {
  const { toast, dismissToast } = useApp();
  if (!toast) return null;

  const toneClasses =
    toast.tone === 'success'
      ? 'bg-[#0B132B] text-white border-emerald-500/40'
      : toast.tone === 'error'
        ? 'bg-red-900 text-white border-red-400/40'
        : 'bg-[#0B132B] text-white border-white/15';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-[60] max-w-sm w-[calc(100%-2.5rem)] px-4 py-3.5 rounded-xl border shadow-lg flex items-start justify-between gap-3 text-sm ${toneClasses}`}
    >
      <p className="leading-snug">{toast.message}</p>
      <button
        type="button"
        onClick={dismissToast}
        aria-label="Fermer la notification"
        className="text-white/70 hover:text-white shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function RouterShell() {
  const { path } = useApp();

  if (path === '/admin') {
    return (
      <>
        <AdminDashboardPage />
        <PwaGlobalOverlays />
        <ToastBanner />
      </>
    );
  }

  if (path.startsWith('/live/salle/')) {
    const code = decodeURIComponent(path.slice('/live/salle/'.length)).split('/')[0] || '';
    return (
      <>
        <LiveRoomPage sessionCode={code} />
        <PwaGlobalOverlays />
        <ToastBanner />
      </>
    );
  }

  let page: React.ReactNode;
  if (path === '/') {
    page = <HomePage />;
  } else if (path === '/a-propos') {
    page = <AboutPage />;
  } else if (path === '/academy') {
    page = <AcademyPage />;
  } else if (path.startsWith('/academy/')) {
    const slug = decodeURIComponent(path.slice('/academy/'.length));
    page = <CourseDetailPage slug={slug} />;
  } else if (path === '/solutions') {
    page = <SolutionsPage />;
  } else if (path === '/market') {
    page = <MarketPage />;
  } else if (path.startsWith('/market/')) {
    const slug = decodeURIComponent(path.slice('/market/'.length));
    page = <ProductDetailPage slug={slug} />;
  } else if (path === '/contact') {
    page = <ContactPage />;
  } else if (path === '/faq') {
    page = <FaqPage />;
  } else if (path === '/confidentialite') {
    page = <LegalPage variant="privacy" />;
  } else if (path === '/cgu') {
    page = <LegalPage variant="terms" />;
  } else if (path === '/mentions-legales') {
    page = <LegalPage variant="legal" />;
  } else if (path === '/auth') {
    page = <AuthPage />;
  } else if (path === '/espace') {
    page = <ClientSpacePage />;
  } else if (path === '/live') {
    page = <LiveCoursesPage />;
  } else if (path === '/live/enseignant') {
    page = <LiveTeacherDashboardPage />;
  } else if (path === '/commande') {
    page = <CheckoutPage />;
  } else if (path.startsWith('/commande/')) {
    const ref = decodeURIComponent(path.slice('/commande/'.length));
    page = <OrderPaymentPage reference={ref} />;
  } else if (path.startsWith('/paiement/')) {
    const ref = decodeURIComponent(path.slice('/paiement/'.length));
    page = <OrderPaymentPage reference={ref} />;
  } else if (path === '/installer') {
    page = <InstallAppPage />;
  } else {
    page = <NotFoundPage />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0B132B] print:bg-white">
      <div className="print:hidden">
        <Header />
      </div>
      <main className="flex-1">{page}</main>
      <div className="print:hidden">
        <Footer />
        <CartDrawer />
        <LudoClientAssistantWidget />
        <PwaGlobalOverlays />
        <ToastBanner />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AppProvider>
          <PwaProvider>
            <RouterShell />
          </PwaProvider>
        </AppProvider>
      </MotionConfig>
    </AppErrorBoundary>
  );
}
