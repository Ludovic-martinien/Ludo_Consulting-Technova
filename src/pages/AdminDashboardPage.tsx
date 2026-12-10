import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  BadgePercent,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  Home,
  LineChart,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  MessageSquareQuote,
  Package,
  Phone,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  User,
  UserCheck,
  Users,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  AdminCoursesPanel,
  AdminProductsPanel,
  AdminServicesPanel,
} from '../components/admin/AdminCatalogPanels';
import {
  AdminOverviewView,
  statusChipClasses,
  type AdminSectionKey,
} from '../components/admin/AdminOverviewView';
import { AdminAnalyticsCenter } from '../components/admin/AdminAnalyticsCenter';
import { AdminAiAssistantPanel } from '../components/admin/AdminAiAssistantPanel';
import { AdminAiManagerPanel } from '../components/admin/AdminAiManagerPanel';
import { AdminLiveClassPanel } from '../components/admin/AdminLiveClassPanel';
import { PwaVersionSettingsCard } from '../components/pwa/PwaVersionSettingsCard';
import { AdminTransactionsPanel } from '../components/admin/AdminTransactionsPanel';
import {
  AdminBeneficiariesPanel,
  AdminFeesPanel,
  AdminReportsPanel,
} from '../components/admin/AdminFintechPanels';
import {
  AdminClientsPanel,
  AdminNotificationsPanel,
  AdminSecurityPanel,
} from '../components/admin/AdminSecurityClientsPanels';
import { downloadCsv } from '../lib/adminCsv';
import { formatDateTime, formatXaf, paymentStatusMeta } from '../lib/format';
import type {
  AdminAnalyticsResponse,
  AdminClientSummary,
  AdminTransactionRecord,
  AnalyticsPeriod,
  AuditLogRecord,
  BeneficiaryHistoryEntry,
  ContactMessageRecord,
  Course,
  EnrollmentRecord,
  FeeHistoryEntry,
  FeeRule,
  FraudAlertRecord,
  NotificationRecord,
  OrderRecord,
  PaymentBeneficiary,
  Product,
  ServiceItem,
  ServiceRequestRecord,
  SiteSettings,
  Testimonial,
} from '../types/platform';
import { OFFICIAL_BRAND_NAME, OFFICIAL_SITE_URL } from '../lib/siteConfig';

const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb89zwc84OmE3NfiNV28';

interface GlobalSearchResult {
  clients: Array<{ id: number; fullName: string; email: string; role: string }>;
  transactions: Array<{
    id: number;
    transactionReference: string;
    userName?: string;
    amount: number;
    paymentStatus: string;
    itemLabel: string;
  }>;
  courses: Array<{ id: number; title: string; price: number; status: string }>;
  products: Array<{ id: number; title: string; price: number; status: string }>;
}

interface FeesApiResponse {
  bounds: { minPercent: number; maxPercent: number };
  summary: {
    totalBaseXaf: number;
    totalFeesCollectedXaf: number;
    totalGrossXaf: number;
    netCollectedXaf: number;
    pendingFeesXaf: number;
    paidCount: number;
  };
  rules: FeeRule[];
  history: FeeHistoryEntry[];
}

type NavGroupKey = 'pilotage' | 'communaute' | 'ecosysteme' | 'finance' | 'systeme';

interface NavItemConfig {
  key: AdminSectionKey;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  badgeTone?: 'red' | 'amber' | 'blue';
}

interface NavGroupConfig {
  id: NavGroupKey;
  label: string;
  items: NavItemConfig[];
}

interface CollapsedTooltipState {
  label: string;
  badge?: number;
  top: number;
}

const EMPTY_FEES_SUMMARY: FeesApiResponse['summary'] = {
  totalBaseXaf: 0,
  totalFeesCollectedXaf: 0,
  totalGrossXaf: 0,
  netCollectedXaf: 0,
  pendingFeesXaf: 0,
  paidCount: 0,
};

const PERIOD_SELECT_OPTIONS: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: 'today', label: 'Aujourd’hui' },
  { value: 'week', label: '7 jours' },
  { value: 'month', label: '30 jours' },
  { value: 'quarter', label: '90 jours' },
  { value: 'year', label: '12 mois' },
  { value: 'custom', label: 'Perso' },
];

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'AD').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function enrollmentStatusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'Actif';
    case 'completed':
      return 'Terminé';
    case 'cancelled':
      return 'Annulé';
    default:
      return 'En attente';
  }
}

export function AdminDashboardPage() {
  const {
    profile,
    authLoading,
    navigate,
    apiFetch,
    showToast,
    settings,
    refreshSettings,
    signOutUser,
  } = useApp();

  const [section, setSection] = useState<AdminSectionKey>('overview');
  const [aiManagerBadge, setAiManagerBadge] = useState<{
    pendingApprovals: number;
    unreadAlerts: number;
  }>({ pendingApprovals: 0, unreadAlerts: 0 });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<NavGroupKey, boolean>>({
    pilotage: true,
    communaute: true,
    ecosysteme: true,
    finance: true,
    systeme: true,
  });
  const [collapsedTooltip, setCollapsedTooltip] = useState<CollapsedTooltipState | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Real browser connectivity state (no fake ping/latency)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Analytics period state (shared across Topbar, Overview, Analytics, Shop, Reports)
  const [period, setPeriod] = useState<AnalyticsPeriod>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [appliedCustom, setAppliedCustom] = useState<{ from: string; to: string }>({
    from: '',
    to: '',
  });

  // Loading, syncing & error states
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Sub-tabs inside consolidated sections
  const [servicesSubTab, setServicesSubTab] = useState<'catalog' | 'quotes'>('catalog');
  const [settingsSubTab, setSettingsSubTab] = useState<'site' | 'messages' | 'testimonials' | 'pwa'>('site');

  // Data stores (100% real PostgreSQL records)
  const [analytics, setAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const [transactions, setTransactions] = useState<AdminTransactionRecord[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<PaymentBeneficiary[]>([]);
  const [beneficiaryHistory, setBeneficiaryHistory] = useState<BeneficiaryHistoryEntry[]>([]);
  const [feesSummary, setFeesSummary] = useState<FeesApiResponse['summary']>(EMPTY_FEES_SUMMARY);
  const [feeRules, setFeeRules] = useState<FeeRule[]>([]);
  const [feeHistory, setFeeHistory] = useState<FeeHistoryEntry[]>([]);
  const [clients, setClients] = useState<AdminClientSummary[]>([]);
  const [fraudAlerts, setFraudAlerts] = useState<FraudAlertRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentRecord[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [quotes, setQuotes] = useState<ServiceRequestRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [storageFiles, setStorageFiles] = useState<string[]>([]);
  const [settingsForm, setSettingsForm] = useState<SiteSettings | null>(null);

  // Transaction deep-inspection drawer passed from Overview or Global Search
  const [externalSelectedTx, setExternalSelectedTx] = useState<AdminTransactionRecord | null>(null);

  // Local filters for Orders, Enrollments, Quotes
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderPage, setOrderPage] = useState(1);

  const [enrollSearch, setEnrollSearch] = useState('');
  const [enrollStatusFilter, setEnrollStatusFilter] = useState('all');
  const [enrollPayFilter, setEnrollPayFilter] = useState('all');

  const [quoteSearch, setQuoteSearch] = useState('');
  const [quoteStatusFilter, setQuoteStatusFilter] = useState('all');

  // New testimonial draft
  const [tAuthor, setTAuthor] = useState('');
  const [tRole, setTRole] = useState('');
  const [tOrg, setTOrg] = useState('');
  const [tQuote, setTQuote] = useState('');
  const [tContext, setTContext] = useState('Ludo Academy');

  // Global search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResult | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  // Top bar popovers
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const sessionPingedRef = useRef(false);

  // Reset avatar fallback if URL changes
  useEffect(() => {
    setAvatarFailed(false);
  }, [profile?.avatarUrl]);

  // Listen to real browser connectivity changes
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Close popovers on outside click / Escape
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifPopoverOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifPopoverOpen(false);
        setProfileMenuOpen(false);
        setSidebarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Clear collapsed tooltip when expanding sidebar
  useEffect(() => {
    if (!sidebarCollapsed) {
      setCollapsedTooltip(null);
    }
  }, [sidebarCollapsed]);

  // Build analytics query URL
  const analyticsUrl = useMemo(() => {
    const params = new URLSearchParams({ period });
    if (period === 'custom' && appliedCustom.from && appliedCustom.to) {
      params.set('from', appliedCustom.from);
      params.set('to', appliedCustom.to);
    }
    return `/api/admin/analytics?${params.toString()}`;
  }, [period, appliedCustom]);

  // Fetch core analytics silently (keeps badges + charts synced)
  const fetchAnalytics = useCallback(async () => {
    const data = await apiFetch<AdminAnalyticsResponse>(analyticsUrl, { requireAuth: true });
    setAnalytics(data);
    return data;
  }, [apiFetch, analyticsUrl]);

  // Load current section data from PostgreSQL APIs
  const loadSection = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      try {
        if (
          section === 'overview' ||
          section === 'analytics' ||
          section === 'reports' ||
          section === 'ai' ||
          section === 'ai_manager' ||
          section === 'live_class'
        ) {
          const [aData, nData] = await Promise.all([
            fetchAnalytics(),
            apiFetch<NotificationRecord[]>('/api/admin/notifications', { requireAuth: true }),
          ]);
          setAnalytics(aData);
          setNotifications(nData);
          apiFetch<{ kpis?: { pendingApprovals?: number; unreadNotifications?: number } }>(
            '/api/admin/ai-manager/overview',
            { requireAuth: true }
          )
            .then((aiOv) => {
              setAiManagerBadge({
                pendingApprovals: aiOv?.kpis?.pendingApprovals ?? 0,
                unreadAlerts: aiOv?.kpis?.unreadNotifications ?? 0,
              });
            })
            .catch(() => undefined);
        } else if (section === 'users' || section === 'clients') {
          const [cRows] = await Promise.all([
            apiFetch<AdminClientSummary[]>('/api/admin/clients', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setClients(cRows);
        } else if (section === 'shop') {
          const [pRows, oRows] = await Promise.all([
            apiFetch<Product[]>('/api/admin/products', { requireAuth: true }),
            apiFetch<OrderRecord[]>('/api/admin/orders', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setProducts(pRows);
          setOrders(oRows);
        } else if (section === 'orders') {
          const [oRows] = await Promise.all([
            apiFetch<OrderRecord[]>('/api/admin/orders', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setOrders(oRows);
        } else if (section === 'beneficiaries') {
          const [bRes] = await Promise.all([
            apiFetch<{ items: PaymentBeneficiary[]; history: BeneficiaryHistoryEntry[] }>(
              '/api/admin/beneficiaries',
              { requireAuth: true }
            ),
            fetchAnalytics(),
          ]);
          setBeneficiaries(bRes.items);
          setBeneficiaryHistory(bRes.history);
        } else if (section === 'courses') {
          const [cRows, files] = await Promise.all([
            apiFetch<Course[]>('/api/admin/courses', { requireAuth: true }),
            apiFetch<string[]>('/api/admin/storage-files', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setCourses(cRows);
          setStorageFiles(files);
        } else if (section === 'enrollments') {
          const [eRows] = await Promise.all([
            apiFetch<EnrollmentRecord[]>('/api/admin/enrollments', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setEnrollments(eRows);
        } else if (section === 'services') {
          const [sRows, qRows] = await Promise.all([
            apiFetch<ServiceItem[]>('/api/admin/services', { requireAuth: true }),
            apiFetch<ServiceRequestRecord[]>('/api/admin/service-requests', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setServices(sRows);
          setQuotes(qRows);
        } else if (section === 'products') {
          const [pRows, files] = await Promise.all([
            apiFetch<Product[]>('/api/admin/products', { requireAuth: true }),
            apiFetch<string[]>('/api/admin/storage-files', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setProducts(pRows);
          setStorageFiles(files);
        } else if (section === 'transactions' || section === 'proofs') {
          const [txRows, bRes] = await Promise.all([
            apiFetch<AdminTransactionRecord[]>('/api/admin/transactions', { requireAuth: true }),
            apiFetch<{ items: PaymentBeneficiary[]; history: BeneficiaryHistoryEntry[] }>(
              '/api/admin/beneficiaries',
              { requireAuth: true }
            ),
            fetchAnalytics(),
          ]);
          setTransactions(txRows);
          setBeneficiaries(bRes.items);
          setBeneficiaryHistory(bRes.history);
        } else if (section === 'fees') {
          const [fRes, cRows, pRows] = await Promise.all([
            apiFetch<FeesApiResponse>('/api/admin/fees', { requireAuth: true }),
            apiFetch<Course[]>('/api/admin/courses', { requireAuth: true }),
            apiFetch<Product[]>('/api/admin/products', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setFeesSummary(fRes.summary);
          setFeeRules(fRes.rules);
          setFeeHistory(fRes.history);
          setCourses(cRows);
          setProducts(pRows);
        } else if (section === 'notifications') {
          const [nRows] = await Promise.all([
            apiFetch<NotificationRecord[]>('/api/admin/notifications', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setNotifications(nRows);
        } else if (section === 'settings') {
          const [sData, mRows, tRows] = await Promise.all([
            apiFetch<SiteSettings>('/api/admin/settings', { requireAuth: true }),
            apiFetch<ContactMessageRecord[]>('/api/admin/messages', { requireAuth: true }),
            apiFetch<Testimonial[]>('/api/admin/testimonials', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setSettingsForm(sData);
          setMessages(mRows);
          setTestimonials(tRows);
        } else if (section === 'security') {
          const [fRows, lRows] = await Promise.all([
            apiFetch<FraudAlertRecord[]>('/api/admin/fraud-alerts', { requireAuth: true }),
            apiFetch<AuditLogRecord[]>('/api/admin/audit-logs', { requireAuth: true }),
            fetchAnalytics(),
          ]);
          setFraudAlerts(fRows);
          setAuditLogs(lRows);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Erreur de chargement du back-office.';
        setLoadError(message);
        showToast(message, 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, fetchAnalytics, section, showToast]
  );

  // Trigger section load on mount / section change / period change
  useEffect(() => {
    if (!authLoading && profile?.role === 'admin') {
      void loadSection();
    }
  }, [authLoading, profile?.role, loadSection]);

  // One-time admin session audit ping
  useEffect(() => {
    if (!authLoading && profile?.role === 'admin' && !sessionPingedRef.current) {
      sessionPingedRef.current = true;
      void apiFetch('/api/admin/session-ping', { method: 'POST', requireAuth: true }).catch(
        () => undefined
      );
    }
  }, [authLoading, profile?.role, apiFetch]);

  // Silent 60-second background polling for live counters & analytics
  useEffect(() => {
    if (authLoading || profile?.role !== 'admin') return;
    const interval = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void fetchAnalytics().catch(() => undefined);
      void apiFetch<NotificationRecord[]>('/api/admin/notifications', { requireAuth: true })
        .then(setNotifications)
        .catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [authLoading, profile?.role, fetchAnalytics, apiFetch]);

  // Debounced global search
  useEffect(() => {
    if (authLoading || profile?.role !== 'admin') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      setSearchBusy(false);
      return;
    }
    setSearchBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<GlobalSearchResult>(
          `/api/admin/search?q=${encodeURIComponent(trimmed)}`,
          { requireAuth: true }
        );
        setSearchResults(res);
        setSearchOpen(true);
      } catch {
        setSearchResults(null);
      } finally {
        setSearchBusy(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery, apiFetch, authLoading, profile?.role]);

  // Helper to inspect a transaction from Overview or Global Search
  const handleInspectTransaction = useCallback((tx: AdminTransactionRecord) => {
    setExternalSelectedTx(tx);
    setSection('transactions');
  }, []);

  const handleInspectTransactionById = useCallback(
    async (txId: number) => {
      setSearchOpen(false);
      try {
        const list =
          transactions.length > 0
            ? transactions
            : await apiFetch<AdminTransactionRecord[]>('/api/admin/transactions', {
                requireAuth: true,
              });
        setTransactions(list);
        const found = list.find((t) => t.id === txId);
        if (found) {
          setExternalSelectedTx(found);
        }
        setSection('transactions');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Impossible d’ouvrir la transaction.',
          'error'
        );
      }
    },
    [apiFetch, showToast, transactions]
  );

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.orderStatus !== orderStatusFilter) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.userName || ''} ${o.userEmail || ''} ${o.items
          .map((i) => i.productTitle)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const orderPageSize = 10;
  const orderTotalPages = Math.max(1, Math.ceil(filteredOrders.length / orderPageSize));
  const safeOrderPage = Math.min(orderPage, orderTotalPages);
  const paginatedOrders = filteredOrders.slice(
    (safeOrderPage - 1) * orderPageSize,
    safeOrderPage * orderPageSize
  );

  // Filtered Enrollments
  const filteredEnrollments = useMemo(() => {
    const q = enrollSearch.trim().toLowerCase();
    return enrollments.filter((e) => {
      if (enrollStatusFilter !== 'all' && e.enrollmentStatus !== enrollStatusFilter) return false;
      if (enrollPayFilter !== 'all' && e.paymentStatus !== enrollPayFilter) return false;
      if (q) {
        const hay = `${e.enrollmentNumber} ${e.userName || ''} ${e.userEmail || ''} ${
          e.courseTitle || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrollments, enrollSearch, enrollStatusFilter, enrollPayFilter]);

  // Filtered Quote Requests
  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    return quotes.filter((item) => {
      if (quoteStatusFilter !== 'all' && item.requestStatus !== quoteStatusFilter) return false;
      if (q) {
        const hay = `${item.referenceCode} ${item.fullName} ${item.company || ''} ${item.email} ${
          item.serviceType
        } ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [quotes, quoteSearch, quoteStatusFilter]);

  const handleApplyCustomPeriod = useCallback(() => {
    if (!customFrom || !customTo) {
      showToast('Sélectionnez une date de début et une date de fin.', 'info');
      return;
    }
    setAppliedCustom({ from: customFrom, to: customTo });
  }, [customFrom, customTo, showToast]);

  // Auth loading state
  if (authLoading) {
    return (
      <div className="min-h-screen v7-canvas flex items-center justify-center p-8">
        <div className="w-80 space-y-3">
          <div className="h-4 w-44 bg-blue-200/60 rounded-full animate-pulse mx-auto" />
          <div className="h-28 v7-glass-card rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  // RBAC Non-admin protection screen
  if (!profile || profile.role !== 'admin') {
    return (
      <div className="min-h-screen v7-hero-banner flex items-center justify-center p-6">
        <div className="max-w-md w-full v7-glass-card rounded-3xl p-8 text-center space-y-5 shadow-2xl">
          <img
            src="/images/branding/ludo-emblem-light.webp"
            alt="LUDO_CONSULTING"
            width={257}
            height={200}
            decoding="async"
            className="h-12 w-auto mx-auto object-contain"
          />
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
              Administration V7
            </p>
            <h1 className="text-xl font-bold text-[#0B1537]">Accès administrateur protégé</h1>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Ce tableau de bord est réservé aux comptes disposant du rôle{' '}
              <span className="font-mono font-semibold text-[#0B1537]">admin</span>. Aucun mot de
              passe administrateur public n’existe : connectez-vous avec un compte autorisé via
              Firebase Auth.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="h-10 px-4 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer transition-colors"
            >
              Retour au site
            </button>
            <button
              type="button"
              onClick={() => navigate(profile ? '/espace' : '/auth')}
              className="h-10 px-5 text-xs font-semibold text-white bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] hover:opacity-95 rounded-xl shadow-[0_8px_20px_-8px_rgba(37,99,235,0.7)] cursor-pointer transition-opacity"
            >
              {profile ? 'Mon espace client' : 'Se connecter'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Live counters from analytics
  const unreadNotifCount =
    analytics?.kpis.unreadAdminNotifications ?? notifications.filter((n) => !n.isRead).length;
  const processingProofsCount = analytics?.kpis.processingPayments ?? 0;
  const openFraudCount = analytics?.kpis.openFraudAlerts ?? 0;
  const newQuotesCount = analytics?.kpis.newServiceRequests ?? 0;
  const unreadMsgCount = analytics?.kpis.unreadMessages ?? 0;

  // V7 grouped sidebar with collapsible dropdown submenus
  const navGroups: NavGroupConfig[] = [
    {
      id: 'pilotage',
      label: 'Pilotage',
      items: [
        { key: 'overview', label: 'Tableau de bord', icon: <Home className="w-[17px] h-[17px]" /> },
        {
          key: 'analytics',
          label: 'Analyses avancées',
          icon: <LineChart className="w-[17px] h-[17px]" />,
        },
        {
          key: 'ai_manager',
          label: 'LUDO AI Manager',
          icon: <Sparkles className="w-[17px] h-[17px]" />,
          badge:
            aiManagerBadge.pendingApprovals + aiManagerBadge.unreadAlerts > 0
              ? aiManagerBadge.pendingApprovals + aiManagerBadge.unreadAlerts
              : undefined,
          badgeTone: aiManagerBadge.pendingApprovals > 0 ? 'amber' : 'blue',
        },
        { key: 'ai', label: 'Assistant IA rapide', icon: <Bot className="w-[17px] h-[17px]" /> },
      ],
    },
    {
      id: 'communaute',
      label: 'Communauté',
      items: [
        { key: 'users', label: 'Utilisateurs', icon: <Users className="w-[17px] h-[17px]" /> },
        { key: 'clients', label: 'Clients', icon: <UserCheck className="w-[17px] h-[17px]" /> },
        {
          key: 'enrollments',
          label: 'Apprenants',
          icon: <GraduationCap className="w-[17px] h-[17px]" />,
        },
      ],
    },
    {
      id: 'ecosysteme',
      label: 'Écosystème LUDO',
      items: [
        {
          key: 'courses',
          label: 'Formations',
          icon: <GraduationCap className="w-[17px] h-[17px]" />,
        },
        {
          key: 'live_class',
          label: 'LUDO Live Class',
          icon: <Video className="w-[17px] h-[17px]" />,
        },
        {
          key: 'services',
          label: 'Ludo Tech',
          icon: <Briefcase className="w-[17px] h-[17px]" />,
          badge: newQuotesCount > 0 ? newQuotesCount : undefined,
          badgeTone: 'blue',
        },
        { key: 'shop', label: 'Ludo Shop', icon: <Store className="w-[17px] h-[17px]" /> },
        { key: 'products', label: 'Produits', icon: <ShoppingBag className="w-[17px] h-[17px]" /> },
      ],
    },
    {
      id: 'finance',
      label: 'Finance & Paiements',
      items: [
        { key: 'orders', label: 'Commandes', icon: <ShoppingCart className="w-[17px] h-[17px]" /> },
        {
          key: 'beneficiaries',
          label: 'Paiements',
          icon: <CreditCard className="w-[17px] h-[17px]" />,
        },
        {
          key: 'transactions',
          label: 'Transactions',
          icon: <ArrowLeftRight className="w-[17px] h-[17px]" />,
        },
        {
          key: 'proofs',
          label: 'Justificatifs',
          icon: <CheckSquare className="w-[17px] h-[17px]" />,
          badge: processingProofsCount > 0 ? processingProofsCount : undefined,
          badgeTone: 'amber',
        },
        {
          key: 'fees',
          label: 'Frais de service',
          icon: <BadgePercent className="w-[17px] h-[17px]" />,
        },
        {
          key: 'reports',
          label: 'Rapports financiers',
          icon: <BarChart3 className="w-[17px] h-[17px]" />,
        },
      ],
    },
    {
      id: 'systeme',
      label: 'Système',
      items: [
        {
          key: 'notifications',
          label: 'Notifications',
          icon: <Bell className="w-[17px] h-[17px]" />,
          badge: unreadNotifCount > 0 ? unreadNotifCount : undefined,
          badgeTone: 'red',
        },
        {
          key: 'settings',
          label: 'Paramètres',
          icon: <Settings className="w-[17px] h-[17px]" />,
          badge: unreadMsgCount > 0 ? unreadMsgCount : undefined,
          badgeTone: 'blue',
        },
        {
          key: 'security',
          label: 'Sécurité & Audit',
          icon: <ShieldCheck className="w-[17px] h-[17px]" />,
          badge: openFraudCount > 0 ? openFraudCount : undefined,
          badgeTone: analytics?.kpis.criticalFraudAlerts ? 'red' : 'amber',
        },
      ],
    },
  ];

  // Resolve active breadcrumb metadata
  let activeGroupLabel = 'Pilotage';
  let activeItemLabel = 'Tableau de bord';
  for (const g of navGroups) {
    const found = g.items.find((i) => i.key === section);
    if (found) {
      activeGroupLabel = g.label;
      activeItemLabel = found.label;
      break;
    }
  }

  const handleSelectSection = (next: AdminSectionKey, isMobile = false) => {
    setSection(next);
    if (next !== 'transactions') {
      setExternalSelectedTx(null);
    }
    setCollapsedTooltip(null);
    if (isMobile) setSidebarOpen(false);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    try {
      const updated = await apiFetch<SiteSettings>('/api/admin/settings', {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({
          brandName: settingsForm.brandName,
          sloganFr: settingsForm.sloganFr,
          sloganEn: settingsForm.sloganEn,
          logoUrl: settingsForm.logoUrl || '',
          heroTitleFr: settingsForm.heroTitleFr,
          heroTitleEn: settingsForm.heroTitleEn,
          heroSubtitleFr: settingsForm.heroSubtitleFr,
          heroSubtitleEn: settingsForm.heroSubtitleEn,
          contactEmail: settingsForm.contactEmail || '',
          contactPhone: settingsForm.contactPhone || '',
          whatsappNumber: settingsForm.whatsappNumber || '',
          address: settingsForm.address || '',
          cityCountry: settingsForm.cityCountry || '',
          linkedinUrl: settingsForm.linkedinUrl || '',
          facebookUrl: settingsForm.facebookUrl || '',
          instagramUrl: settingsForm.instagramUrl || '',
          xUrl: settingsForm.xUrl || '',
          youtubeUrl: settingsForm.youtubeUrl || '',
          airtelMoneyInstructions: settingsForm.airtelMoneyInstructions || '',
          moovMoneyInstructions: settingsForm.moovMoneyInstructions || '',
          bankTransferInstructions: settingsForm.bankTransferInstructions || '',
          manualPaymentNoticeFr: settingsForm.manualPaymentNoticeFr || '',
          manualPaymentNoticeEn: settingsForm.manualPaymentNoticeEn || '',
        }),
      });
      setSettingsForm(updated);
      await refreshSettings();
      showToast('Paramètres du site enregistrés avec succès.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur sauvegarde paramètres.', 'error');
    }
  };

  const handleExportOrdersCsv = () => {
    if (filteredOrders.length === 0) {
      showToast('Aucune commande à exporter.', 'info');
      return;
    }
    downloadCsv(
      `ludo-commandes-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Commande',
        'Client',
        'Email',
        'Articles',
        'Montant de base (FCFA)',
        'Frais service (FCFA)',
        'Total TTC (FCFA)',
        'Statut',
        'Date',
      ],
      filteredOrders.map((o) => [
        o.orderNumber,
        o.userName || '',
        o.userEmail || '',
        o.items.map((i) => `${i.productTitle} (x${i.quantity})`).join(' ; '),
        o.baseAmount && o.baseAmount > 0 ? o.baseAmount : o.totalAmount - (o.serviceFeeAmount || 0),
        o.serviceFeeAmount || 0,
        o.totalAmount,
        paymentStatusMeta(o.orderStatus, 'fr').label,
        formatDateTime(o.createdAt, 'fr'),
      ])
    );
    showToast(`${filteredOrders.length} commande(s) exportée(s) en CSV.`, 'success');
  };

  const handleExportEnrollmentsCsv = () => {
    if (filteredEnrollments.length === 0) {
      showToast('Aucune inscription à exporter.', 'info');
      return;
    }
    downloadCsv(
      `ludo-apprenants-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Référence',
        'Apprenant',
        'Email',
        'Formation',
        'Montant de base (FCFA)',
        'Frais service (FCFA)',
        'Total dû (FCFA)',
        'Paiement',
        'Statut inscription',
        'Progression (%)',
        'Date',
      ],
      filteredEnrollments.map((e) => [
        e.enrollmentNumber,
        e.userName || '',
        e.userEmail || '',
        e.courseTitle || '',
        e.baseAmount && e.baseAmount > 0 ? e.baseAmount : e.amountDue - (e.serviceFeeAmount || 0),
        e.serviceFeeAmount || 0,
        e.amountDue,
        paymentStatusMeta(e.paymentStatus, 'fr').label,
        enrollmentStatusLabel(e.enrollmentStatus),
        e.progress,
        formatDateTime(e.createdAt, 'fr'),
      ])
    );
    showToast(`${filteredEnrollments.length} inscription(s) exportée(s) en CSV.`, 'success');
  };

  const handleExportQuotesCsv = () => {
    if (filteredQuotes.length === 0) {
      showToast('Aucune demande de devis à exporter.', 'info');
      return;
    }
    downloadCsv(
      `ludo-devis-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Référence',
        'Nom complet',
        'Entreprise',
        'Email',
        'Téléphone',
        'Type de service',
        'Budget estimatif',
        'Délai souhaité',
        'Statut',
        'Date',
      ],
      filteredQuotes.map((q) => [
        q.referenceCode,
        q.fullName,
        q.company || '',
        q.email,
        q.phone,
        q.serviceType,
        q.estimatedBudget || 'Non précisé',
        q.requestedDeadline,
        q.requestStatus,
        formatDateTime(q.createdAt, 'fr'),
      ])
    );
    showToast(`${filteredQuotes.length} devis exporté(s) en CSV.`, 'success');
  };

  const displayAdminName = profile.fullName?.trim() || 'Administrateur';
  const shortAdminName = displayAdminName.split(/\s+/)[0] || 'Admin';

  const livePhone = settings?.contactPhone || '+241 06 65 42 35';
  const liveEmail = settings?.contactEmail || 'ludo.consulting3@gmail.com';
  const liveWhatsapp = (settings?.whatsappNumber || '24106654235').replace(/\D/g, '');
  const totalSearchHits = searchResults
    ? searchResults.clients.length +
      searchResults.transactions.length +
      searchResults.courses.length +
      searchResults.products.length
    : 0;

  // Real Ludo Shop hub metrics computed strictly from PostgreSQL rows
  const shopPoleStat = analytics?.polePerformance?.find(
    (p) => p.key === 'shop' || p.label.toLowerCase().includes('shop')
  );
  const publishedProductsCount = products.filter((p) => p.status === 'published').length;
  const paidOrdersCount = orders.filter((o) => o.orderStatus === 'paid').length;
  const pendingOrdersCount = orders.filter(
    (o) => o.orderStatus === 'pending' || o.orderStatus === 'processing'
  ).length;
  const shopConfirmedRevenueXaf =
    shopPoleStat?.revenueXaf ??
    orders.filter((o) => o.orderStatus === 'paid').reduce((sum, o) => sum + o.totalAmount, 0);

  const renderBadge = (count: number | undefined, tone: 'red' | 'amber' | 'blue' = 'red') => {
    if (!count || count <= 0) return null;
    const toneCls =
      tone === 'red'
        ? 'bg-[#EF4444] text-white shadow-[0_2px_8px_rgba(239,68,68,0.5)]'
        : tone === 'amber'
          ? 'bg-[#F59E0B] text-[#0B1537]'
          : 'bg-[#60A5FA]/20 text-[#BFDBFE] border border-[#60A5FA]/40';
    return (
      <span
        className={`ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10.5px] font-bold tabular-nums shrink-0 ${toneCls}`}
      >
        {count > 99 ? '99+' : count}
      </span>
    );
  };

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex flex-col h-full v7-sidebar-surface text-slate-200 select-none border-r border-white/[0.08]">
      {/* Brand header */}
      <div
        className={`relative flex items-center border-b border-white/[0.08] ${
          collapsed ? 'justify-center py-4 px-2' : 'gap-3 py-4 px-4'
        }`}
      >
        {isMobile && (
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fermer le menu"
            className="absolute top-3.5 right-3 p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => handleSelectSection('overview', isMobile)}
          className={`flex items-center ${
            collapsed ? 'justify-center' : 'gap-3 text-left pr-6'
          } group cursor-pointer focus:outline-none min-w-0`}
          aria-label="Accueil tableau de bord Ludo_Consulting-Academy"
        >
          <img
            src="/images/branding/ludo-emblem-dark.webp"
            alt="Logo Ludo_Consulting-Academy"
            width={257}
            height={200}
            decoding="async"
            className={`${
              collapsed ? 'h-9' : 'h-10'
            } w-auto shrink-0 object-contain drop-shadow-[0_4px_14px_rgba(37,99,235,0.45)] transition-transform duration-200 group-hover:scale-105`}
          />
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-[12.5px] font-extrabold tracking-tight text-white truncate leading-tight">
                Ludo_Consulting-Academy
              </p>
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#60A5FA] mt-0.5 truncate">
                ADMINISTRATION V7
              </p>
            </div>
          )}
        </button>
      </div>

      {/* Grouped navigation with collapsible dropdown submenus */}
      <nav
        className={`flex-1 overflow-y-auto v7-scroll ${
          collapsed ? 'px-2 py-3 space-y-2' : 'px-3 py-3 space-y-3'
        }`}
        aria-label="Navigation administration V7"
      >
        {navGroups.map((group) => {
          const isOpen = openGroups[group.id];
          const groupAlertCount = group.items.reduce((sum, i) => sum + (i.badge || 0), 0);

          if (collapsed) {
            return (
              <div
                key={group.id}
                className="space-y-1 pb-2 border-b border-white/[0.06] last:border-b-0"
              >
                {group.items.map((item) => {
                  const isActive = section === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-label={item.label}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setCollapsedTooltip({
                          label: item.label,
                          badge: item.badge,
                          top: rect.top + rect.height / 2,
                        });
                      }}
                      onMouseLeave={() => setCollapsedTooltip(null)}
                      onFocus={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setCollapsedTooltip({
                          label: item.label,
                          badge: item.badge,
                          top: rect.top + rect.height / 2,
                        });
                      }}
                      onBlur={() => setCollapsedTooltip(null)}
                      onClick={() => handleSelectSection(item.key, isMobile)}
                      className={`relative w-full h-10 flex items-center justify-center rounded-xl transition-all duration-150 cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white shadow-[0_8px_20px_-8px_rgba(37,99,235,0.85)]'
                          : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      {item.icon}
                      {item.badge && item.badge > 0 && (
                        <span
                          className={`absolute top-1.5 right-2 w-2 h-2 rounded-full ring-2 ring-[#0B1537] ${
                            item.badgeTone === 'red'
                              ? 'bg-[#EF4444]'
                              : item.badgeTone === 'amber'
                                ? 'bg-[#F59E0B]'
                                : 'bg-[#60A5FA]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          }

          return (
            <div key={group.id} className="space-y-1">
              <button
                type="button"
                onClick={() =>
                  setOpenGroups((prev) => ({
                    ...prev,
                    [group.id]: !prev[group.id],
                  }))
                }
                aria-expanded={isOpen}
                className="w-full flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              >
                <span className="truncate">{group.label}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {!isOpen && groupAlertCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#2563EB]/30 text-[#93C5FD] text-[9.5px] font-bold tabular-nums">
                      {groupAlertCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      isOpen ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </span>
              </button>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="overflow-hidden space-y-0.5"
                  >
                    {group.items.map((item) => {
                      const isActive = section === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => handleSelectSection(item.key, isMobile)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-all duration-150 text-left cursor-pointer ${
                            isActive
                              ? 'bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white font-semibold shadow-[0_8px_20px_-8px_rgba(37,99,235,0.85)]'
                              : 'text-slate-300/95 hover:bg-white/[0.07] hover:text-white'
                          }`}
                        >
                          <span
                            className={`shrink-0 ${
                              isActive ? 'text-white' : 'text-[#93C5FD]/85'
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="truncate leading-snug">{item.label}</span>
                          {renderBadge(item.badge, item.badgeTone)}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>

      {/* Bottom quick card — LUDO AI ADMIN */}
      <div className={`${collapsed ? 'p-2' : 'p-3'} border-t border-white/[0.08]`}>
        {collapsed ? (
          <button
            type="button"
            aria-label="Ouvrir LUDO AI ADMIN"
            onMouseEnter={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setCollapsedTooltip({
                label: 'LUDO AI ADMIN (Lecture seule)',
                top: rect.top + rect.height / 2,
              });
            }}
            onMouseLeave={() => setCollapsedTooltip(null)}
            onClick={() => handleSelectSection('ai', isMobile)}
            className="w-full h-10 rounded-xl bg-white/[0.06] border border-[#60A5FA]/35 flex items-center justify-center text-[#60A5FA] hover:bg-[#2563EB]/25 hover:text-white transition-colors cursor-pointer"
          >
            <Bot className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleSelectSection('ai', isMobile)}
            className="w-full text-left rounded-2xl bg-gradient-to-br from-[#102A56]/90 to-[#0B1537] border border-[#60A5FA]/25 hover:border-[#60A5FA]/55 p-3.5 transition-all group cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#2563EB]/25 border border-[#60A5FA]/40 flex items-center justify-center text-[#60A5FA]">
                <Bot className="w-4 h-4" />
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
            </div>
            <p className="mt-2.5 text-[12px] font-bold text-white tracking-tight">
              LUDO AI ADMIN
            </p>
            <p className="text-[10.5px] text-slate-300/80 leading-snug mt-0.5">
              Synthèse financière &amp; alertes en lecture seule sur vos données réelles.
            </p>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col v7-canvas text-[#0B1537]">
        {/* Floating tooltip for collapsed desktop rail (outside overflow-y-auto so never clipped) */}
        <AnimatePresence>
          {sidebarCollapsed && collapsedTooltip && (
            <motion.div
              role="tooltip"
              initial={{ opacity: 0, x: -6, y: collapsedTooltip.top - 16 }}
              animate={{ opacity: 1, x: 0, y: collapsedTooltip.top - 16 }}
              exit={{ opacity: 0, x: -4 }}
              transition={{ duration: 0.12 }}
              className="hidden lg:flex fixed left-[84px] top-0 z-50 pointer-events-none items-center gap-2 px-3 h-8 rounded-xl bg-[#0B1537] text-white text-xs font-semibold shadow-xl border border-white/15 whitespace-nowrap"
            >
              <span>{collapsedTooltip.label}</span>
              {collapsedTooltip.badge && collapsedTooltip.badge > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-[#2563EB] text-[10px] font-bold tabular-nums">
                  {collapsedTooltip.badge}
                </span>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Split Shell */}
        <div className="flex-1 flex min-h-0">
          {/* Desktop Collapsible Sidebar V7 */}
          <aside
            className={`hidden lg:flex lg:flex-col shrink-0 sticky top-0 h-screen transition-[width] duration-200 ease-out z-30 ${
              sidebarCollapsed ? 'w-[76px]' : 'w-[266px]'
            }`}
          >
            {renderSidebarContent(sidebarCollapsed, false)}
          </aside>

          {/* Mobile Slide-Over Sidebar Drawer */}
          <AnimatePresence>
            {sidebarOpen && (
              <div className="fixed inset-0 z-50 lg:hidden flex">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="fixed inset-0 bg-[#0B1537]/65 backdrop-blur-xs"
                  onClick={() => setSidebarOpen(false)}
                />
                <motion.aside
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                  className="relative z-10 w-[274px] max-w-[86vw] h-full shadow-2xl"
                >
                  {renderSidebarContent(false, true)}
                </motion.aside>
              </div>
            )}
          </AnimatePresence>

          {/* Right Workspace Column */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Smart Glass Topbar V7 */}
            <header className="h-16 sticky top-0 z-30 v7-glass-topbar px-3 sm:px-5 flex items-center justify-between gap-2.5 sm:gap-3">
              {/* Left: Sidebar Toggle + Dynamic Breadcrumb */}
              <div className="flex items-center gap-2.5 min-w-0 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (window.innerWidth < 1024) {
                      setSidebarOpen(true);
                    } else {
                      setSidebarCollapsed((prev) => !prev);
                    }
                  }}
                  aria-label="Basculer le menu latéral"
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-[#0B1537] hover:bg-[#EFF6FF] hover:text-[#2563EB] transition-colors shrink-0 cursor-pointer"
                >
                  <Menu className="w-5 h-5" />
                </button>

                <nav
                  aria-label="Fil d'Ariane"
                  className="hidden xl:flex items-center gap-1.5 text-xs whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSection('overview')}
                    className="font-semibold text-[#64748B] hover:text-[#2563EB] transition-colors cursor-pointer"
                  >
                    Admin V7
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[#64748B]">{activeGroupLabel}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-bold text-[#0B1537]">{activeItemLabel}</span>
                </nav>
              </div>

              {/* Center: Global Live Search */}
              <div ref={searchBoxRef} className="relative flex-1 max-w-md min-w-0">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => {
                    if (searchResults && searchQuery.trim().length >= 2) setSearchOpen(true);
                  }}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher transaction, utilisateur, formation..."
                  aria-label="Recherche globale back-office"
                  className="w-full h-9 sm:h-10 pl-10 pr-8 rounded-full bg-white/90 border border-slate-200/90 focus:border-[#2563EB]/60 focus:bg-white focus:ring-2 focus:ring-[#2563EB]/15 text-[12.5px] sm:text-[13px] text-[#0B1537] placeholder:text-slate-400 outline-none transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults(null);
                      setSearchOpen(false);
                    }}
                    aria-label="Effacer la recherche"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#0B1537] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Grouped Live Search Results Popover */}
                {searchOpen && searchQuery.trim().length >= 2 && (
                  <div className="absolute left-0 right-0 mt-2 bg-white/98 backdrop-blur-xl border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-50 max-h-[420px] overflow-y-auto">
                    {searchBusy ? (
                      <p className="p-4 text-xs text-[#64748B] text-center">Recherche en cours…</p>
                    ) : !searchResults || totalSearchHits === 0 ? (
                      <p className="p-4 text-xs text-[#64748B] text-center">
                        Aucun résultat pour « {searchQuery.trim()} ».
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {searchResults.transactions.length > 0 && (
                          <div className="p-2">
                            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Transactions
                            </p>
                            {searchResults.transactions.map((tx) => (
                              <button
                                key={tx.id}
                                type="button"
                                onClick={() => void handleInspectTransactionById(tx.id)}
                                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#EFF6FF] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                              >
                                <div className="min-w-0">
                                  <p className="font-mono font-semibold text-[#0B1537] truncate">
                                    {tx.transactionReference}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] truncate">
                                    {tx.userName || 'Client'} · {tx.itemLabel}
                                  </p>
                                </div>
                                <span className="font-mono font-semibold text-[#0B1537] tabular-nums shrink-0">
                                  {formatXaf(tx.amount, 'fr')}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.clients.length > 0 && (
                          <div className="p-2">
                            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Utilisateurs
                            </p>
                            {searchResults.clients.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  handleSelectSection('users');
                                  setSearchOpen(false);
                                }}
                                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#EFF6FF] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#0B1537] truncate">
                                    {c.fullName || c.email}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] truncate">{c.email}</p>
                                </div>
                                <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 shrink-0">
                                  {c.role}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.courses.length > 0 && (
                          <div className="p-2">
                            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Formations
                            </p>
                            {searchResults.courses.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  handleSelectSection('courses');
                                  setSearchOpen(false);
                                }}
                                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#EFF6FF] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                              >
                                <span className="font-medium text-[#0B1537] truncate">
                                  {c.title}
                                </span>
                                <span className="font-mono text-[#64748B] tabular-nums shrink-0">
                                  {formatXaf(c.price, 'fr')}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.products.length > 0 && (
                          <div className="p-2">
                            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Produits
                            </p>
                            {searchResults.products.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  handleSelectSection('products');
                                  setSearchOpen(false);
                                }}
                                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#EFF6FF] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                              >
                                <span className="font-medium text-[#0B1537] truncate">
                                  {p.title}
                                </span>
                                <span className="font-mono text-[#64748B] tabular-nums shrink-0">
                                  {formatXaf(p.price, 'fr')}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right: Period + Refresh + Notifications + Real Connection + Profile */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Period selector */}
                <select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as AnalyticsPeriod)}
                  aria-label="Période d'analyse"
                  className="hidden sm:block h-9 px-2.5 text-xs font-semibold text-[#0B1537] bg-white/90 border border-slate-200/90 hover:border-[#60A5FA] focus:border-[#2563EB] rounded-xl outline-none cursor-pointer whitespace-nowrap"
                >
                  {PERIOD_SELECT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {/* Manual Refresh */}
                <button
                  type="button"
                  onClick={() => void loadSection({ silent: true })}
                  title="Actualiser les données"
                  aria-label="Actualiser les données"
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-[#64748B] bg-white/75 border border-slate-200/80 hover:bg-[#EFF6FF] hover:text-[#2563EB] transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing || loading ? 'animate-spin' : ''}`} />
                </button>

                {/* Notifications Bell with Popover */}
                <div ref={notifRef} className="relative">
                  <button
                    type="button"
                    onClick={async () => {
                      const next = !notifPopoverOpen;
                      setNotifPopoverOpen(next);
                      setProfileMenuOpen(false);
                      if (next) {
                        try {
                          const rows = await apiFetch<NotificationRecord[]>(
                            '/api/admin/notifications',
                            { requireAuth: true }
                          );
                          setNotifications(rows);
                        } catch {
                          // silent fallback if offline
                        }
                      }
                    }}
                    aria-label="Notifications administrateur"
                    className="relative w-9 h-9 rounded-xl flex items-center justify-center text-[#0B1537] bg-white/75 border border-slate-200/80 hover:bg-[#EFF6FF] hover:text-[#2563EB] transition-colors cursor-pointer"
                  >
                    <Bell className="w-[17px] h-[17px]" />
                    {unreadNotifCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center shadow-sm tabular-nums">
                        {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                      </span>
                    )}
                  </button>

                  <AnimatePresence>
                    {notifPopoverOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.98 }}
                        transition={{ duration: 0.14 }}
                        className="absolute right-0 mt-2 w-80 sm:w-96 bg-white/98 backdrop-blur-xl border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-50"
                      >
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                          <p className="text-xs font-bold text-[#0B1537]">
                            Notifications ({unreadNotifCount} non lue
                            {unreadNotifCount > 1 ? 's' : ''})
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setNotifPopoverOpen(false);
                              handleSelectSection('notifications');
                            }}
                            className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                          >
                            Tout voir →
                          </button>
                        </div>
                        {notifications.length === 0 ? (
                          <p className="p-6 text-center text-xs text-[#64748B]">
                            Aucune notification pour le moment.
                          </p>
                        ) : (
                          <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                            {notifications.slice(0, 5).map((n) => (
                              <li
                                key={n.id}
                                onClick={() => {
                                  setNotifPopoverOpen(false);
                                  handleSelectSection('notifications');
                                }}
                                className={`px-4 py-3 cursor-pointer hover:bg-[#EFF6FF]/60 transition-colors ${
                                  !n.isRead ? 'bg-[#EFF6FF]/50' : ''
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-xs font-semibold text-[#0B1537] leading-snug">
                                    {n.title}
                                  </p>
                                  {!n.isRead && (
                                    <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0 mt-1" />
                                  )}
                                </div>
                                <p className="text-[11px] text-[#64748B] mt-0.5 line-clamp-2">
                                  {n.message}
                                </p>
                                <p className="text-[10px] text-slate-400 mt-1 font-mono">
                                  {formatDateTime(n.createdAt, 'fr')}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Truthful connection status indicator (navigator.onLine + real syncing state) */}
                <div
                  title={
                    !isOnline
                      ? 'Connexion réseau interrompue'
                      : refreshing || loading
                        ? 'Synchronisation PostgreSQL en cours'
                        : analytics?.syncedAt
                          ? `Connecté · dernière sync ${formatDateTime(analytics.syncedAt, 'fr')}`
                          : 'Connecté'
                  }
                  className={`hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap ${
                    !isOnline
                      ? 'bg-red-50 border-red-200 text-[#EF4444]'
                      : refreshing || loading
                        ? 'bg-[#EFF6FF] border-blue-200 text-[#2563EB]'
                        : 'bg-emerald-50/80 border-emerald-200/90 text-emerald-700'
                  }`}
                >
                  {!isOnline ? (
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Wifi className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {!isOnline ? 'Hors ligne' : refreshing || loading ? 'Sync…' : 'En ligne'}
                  </span>
                </div>

                <div className="hidden sm:block h-6 w-px bg-slate-200/90 mx-0.5" />

                {/* Connected Admin Profile Menu */}
                <div ref={profileRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen((prev) => !prev);
                      setNotifPopoverOpen(false);
                    }}
                    className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-full hover:bg-[#EFF6FF] transition-colors cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      {profile.avatarUrl && !avatarFailed ? (
                        <img
                          src={profile.avatarUrl}
                          alt={displayAdminName}
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarFailed(true)}
                          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-br from-[#0B1537] to-[#2563EB] text-white text-xs font-bold flex items-center justify-center border border-white shadow-xs">
                          {getInitials(profile.fullName, profile.email)}
                        </div>
                      )}
                      <span
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-white ${
                          isOnline ? 'bg-[#10B981]' : 'bg-[#EF4444]'
                        }`}
                      />
                    </div>
                    <div className="hidden md:block text-left leading-tight">
                      <p className="text-[12.5px] font-bold text-[#0B1537] truncate max-w-[112px]">
                        {shortAdminName}
                      </p>
                      <p className="text-[10.5px] text-[#64748B]">Administrateur</p>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-[#64748B] hidden md:block" />
                  </button>

                  <AnimatePresence>
                    {profileMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.98 }}
                        transition={{ duration: 0.14 }}
                        className="absolute right-0 mt-2 w-60 bg-white/98 backdrop-blur-xl border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-50 py-1.5 text-xs"
                      >
                        <div className="px-4 py-2.5 border-b border-slate-100">
                          <p className="font-bold text-[#0B1537] truncate">{displayAdminName}</p>
                          <p className="text-[11px] text-[#64748B] truncate">{profile.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            navigate('/');
                          }}
                          className="w-full px-4 py-2.5 text-left text-slate-700 hover:bg-[#EFF6FF] flex items-center gap-2.5 cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#64748B]" />
                          Voir le site public
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            navigate('/espace');
                          }}
                          className="w-full px-4 py-2.5 text-left text-slate-700 hover:bg-[#EFF6FF] flex items-center gap-2.5 cursor-pointer"
                        >
                          <User className="w-3.5 h-3.5 text-[#64748B]" />
                          Mon espace client
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            handleSelectSection('ai');
                          }}
                          className="w-full px-4 py-2.5 text-left text-[#2563EB] font-semibold hover:bg-[#EFF6FF] flex items-center gap-2.5 cursor-pointer"
                        >
                          <Bot className="w-3.5 h-3.5" />
                          LUDO AI ADMIN
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            handleSelectSection('settings');
                          }}
                          className="w-full px-4 py-2.5 text-left text-slate-700 hover:bg-[#EFF6FF] flex items-center gap-2.5 cursor-pointer"
                        >
                          <Settings className="w-3.5 h-3.5 text-[#64748B]" />
                          Paramètres
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            handleSelectSection('security');
                          }}
                          className="w-full px-4 py-2.5 text-left text-slate-700 hover:bg-[#EFF6FF] flex items-center gap-2.5 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#64748B]" />
                          Sécurité &amp; Audit
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={async () => {
                            setProfileMenuOpen(false);
                            await signOutUser();
                            navigate('/');
                          }}
                          className="w-full px-4 py-2.5 text-left text-[#EF4444] hover:bg-red-50 flex items-center gap-2.5 font-semibold cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Déconnexion
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </header>

            {/* Main Workspace Canvas */}
            <main className="flex-1 p-4 sm:p-6 max-w-[1480px] w-full mx-auto space-y-5">
              {/* Compact mobile/tablet breadcrumb + custom period helper when needed */}
              {section !== 'overview' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
                    <button
                      type="button"
                      onClick={() => handleSelectSection('overview')}
                      className="hover:text-[#2563EB] cursor-pointer"
                    >
                      Tableau de bord
                    </button>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    <span className="hidden sm:inline">{activeGroupLabel}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
                    <span className="font-bold text-[#0B1537]">{activeItemLabel}</span>
                  </div>
                  <span className="text-[11px] text-[#64748B] font-mono hidden sm:inline">
                    FCFA (XAF)
                    {analytics?.syncedAt
                      ? ` · Sync ${formatDateTime(analytics.syncedAt, 'fr')}`
                      : ''}
                  </span>
                </div>
              )}

              {/* Real error state banner with retry action */}
              {loadError && (
                <div
                  role="alert"
                  className="v7-glass-card rounded-2xl border-red-200/90 bg-red-50/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-800"
                >
                  <div className="flex items-center gap-2.5">
                    <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
                    <span>
                      <strong>Synchronisation incomplète :</strong> {loadError}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadSection({ silent: false })}
                    className="h-8 px-3.5 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white font-semibold shrink-0 cursor-pointer self-start sm:self-auto"
                  >
                    Réessayer
                  </button>
                </div>
              )}

              {loading ? (
                <div className="space-y-5">
                  <div className="h-36 v7-glass-card rounded-3xl animate-pulse" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div key={i} className="h-28 v7-glass-card rounded-2xl animate-pulse" />
                    ))}
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="lg:col-span-2 h-80 v7-glass-card rounded-2xl animate-pulse" />
                    <div className="h-80 v7-glass-card rounded-2xl animate-pulse" />
                  </div>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={section}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                  >
                    {/* 1. TABLEAU DE BORD PRINCIPAL */}
                    {section === 'overview' && (
                      <AdminOverviewView
                        analytics={analytics}
                        adminName={shortAdminName}
                        period={period}
                        customFrom={customFrom}
                        customTo={customTo}
                        onChangePeriod={(p) => setPeriod(p)}
                        onChangeCustomFrom={setCustomFrom}
                        onChangeCustomTo={setCustomTo}
                        onApplyCustom={handleApplyCustomPeriod}
                        onNavigateSection={(s) => handleSelectSection(s)}
                        onInspectTransaction={handleInspectTransaction}
                      />
                    )}

                    {/* 2. ANALYSES AVANCÉES (5 graphiques interactifs Recharts) */}
                    {section === 'analytics' && (
                      <AdminAnalyticsCenter
                        analytics={analytics}
                        period={period}
                        customFrom={customFrom}
                        customTo={customTo}
                        onChangePeriod={(p) => setPeriod(p)}
                        onChangeCustomFrom={setCustomFrom}
                        onChangeCustomTo={setCustomTo}
                        onApplyCustom={handleApplyCustomPeriod}
                        onRefresh={() => loadSection({ silent: true })}
                        onNavigateBeneficiaries={() => handleSelectSection('beneficiaries')}
                        showToast={showToast}
                      />
                    )}

                    {/* 2B. LUDO AI MANAGER — CENTRE DE CONTRÔLE MULTI-AGENTS */}
                    {section === 'ai_manager' && (
                      <AdminAiManagerPanel
                        apiFetch={apiFetch}
                        showToast={showToast}
                        onBadgesChange={setAiManagerBadge}
                      />
                    )}

                    {/* 2C. LUDO LIVE CLASS — SUPERVISION VISIOCONFÉRENCES */}
                    {section === 'live_class' && (
                      <AdminLiveClassPanel
                        apiFetch={apiFetch}
                        showToast={showToast}
                        onNavigate={navigate}
                      />
                    )}

                    {/* 3. ASSISTANT IA — LUDO AI ADMIN */}
                    {section === 'ai' && (
                      <AdminAiAssistantPanel
                        adminName={shortAdminName}
                        apiFetch={apiFetch}
                        showToast={showToast}
                      />
                    )}

                    {/* 4. UTILISATEURS (tous les rôles) */}
                    {section === 'users' && (
                      <AdminClientsPanel
                        key="users"
                        mode="users"
                        clients={clients}
                        currentAdminId={profile.id}
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                      />
                    )}

                    {/* 5. CLIENTS */}
                    {section === 'clients' && (
                      <AdminClientsPanel
                        key="clients"
                        mode="clients"
                        clients={clients}
                        currentAdminId={profile.id}
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                      />
                    )}

                    {/* 6. APPRENANTS & INSCRIPTIONS */}
                    {section === 'enrollments' && (
                      <div className="space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h1 className="text-xl font-bold text-[#0B1537]">
                              Gestion des apprenants &amp; inscriptions
                            </h1>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Suivi des accès LUDO ACADEMY, statuts de paiement et progression
                              réelle des apprenants.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleExportEnrollmentsCsv}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#60A5FA] rounded-xl shadow-xs cursor-pointer self-start sm:self-auto whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Exporter CSV
                          </button>
                        </div>

                        <div className="v7-glass-card rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
                          <div className="relative flex-1">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={enrollSearch}
                              onChange={(e) => setEnrollSearch(e.target.value)}
                              placeholder="Rechercher référence, apprenant, e-mail, formation..."
                              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-[#2563EB]"
                            />
                          </div>
                          <select
                            value={enrollPayFilter}
                            onChange={(e) => setEnrollPayFilter(e.target.value)}
                            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl text-[#0B1537]"
                          >
                            <option value="all">Tous paiements</option>
                            <option value="paid">Payé / Confirmé</option>
                            <option value="processing">En cours de vérif.</option>
                            <option value="pending">En attente</option>
                            <option value="failed">Refusé</option>
                          </select>
                          <select
                            value={enrollStatusFilter}
                            onChange={(e) => setEnrollStatusFilter(e.target.value)}
                            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl text-[#0B1537]"
                          >
                            <option value="all">Tous statuts ({enrollments.length})</option>
                            <option value="pending">En attente</option>
                            <option value="active">Actif</option>
                            <option value="completed">Terminé</option>
                            <option value="cancelled">Annulé</option>
                          </select>
                        </div>

                        <div className="v7-glass-card rounded-2xl overflow-hidden">
                          {filteredEnrollments.length === 0 ? (
                            <div className="p-12 text-center space-y-2">
                              <Users className="w-8 h-8 text-slate-300 mx-auto" />
                              <p className="text-sm font-semibold text-[#0B1537]">
                                Aucune inscription trouvée
                              </p>
                              <p className="text-xs text-[#64748B]">
                                Les inscriptions aux formations LUDO ACADEMY apparaîtront ici dès
                                validation client.
                              </p>
                            </div>
                          ) : (
                            <>
                              {/* Mobile cards (<md) */}
                              <div className="md:hidden divide-y divide-slate-100">
                                {filteredEnrollments.map((e) => {
                                  const payChip = statusChipClasses(e.paymentStatus);
                                  const pct = Math.min(100, Math.max(0, e.progress));
                                  return (
                                    <div key={e.id} className="p-4 space-y-2.5 text-xs">
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <p className="font-mono font-bold text-[#0B1537]">
                                            {e.enrollmentNumber}
                                          </p>
                                          <p className="font-semibold text-[#0B1537] truncate">
                                            {e.userName || '—'}
                                          </p>
                                          <p className="text-[11px] text-[#64748B] truncate">
                                            {e.userEmail}
                                          </p>
                                        </div>
                                        <span
                                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${payChip.cls}`}
                                        >
                                          {payChip.label}
                                        </span>
                                      </div>
                                      <p className="text-slate-700 font-medium">{e.courseTitle}</p>
                                      <div className="flex items-center justify-between gap-3">
                                        <span className="font-mono font-bold text-[#0B1537] tabular-nums">
                                          {formatXaf(e.amountDue, 'fr')}
                                        </span>
                                        <select
                                          value={e.enrollmentStatus}
                                          aria-label={`Statut inscription ${e.enrollmentNumber}`}
                                          onChange={async (ev) => {
                                            try {
                                              await apiFetch(`/api/admin/enrollments/${e.id}`, {
                                                method: 'PATCH',
                                                requireAuth: true,
                                                body: JSON.stringify({
                                                  enrollmentStatus: ev.target.value,
                                                }),
                                              });
                                              showToast(
                                                'Statut d’inscription mis à jour.',
                                                'success'
                                              );
                                              await loadSection({ silent: true });
                                            } catch (err) {
                                              showToast(
                                                err instanceof Error ? err.message : 'Erreur.',
                                                'error'
                                              );
                                            }
                                          }}
                                          className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white font-medium text-[#0B1537]"
                                        >
                                          <option value="pending">En attente</option>
                                          <option value="active">Actif</option>
                                          <option value="completed">Terminé</option>
                                          <option value="cancelled">Annulé</option>
                                        </select>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <progress
                                          value={pct}
                                          max={100}
                                          className="flex-1 h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-[#2563EB] [&::-moz-progress-bar]:bg-[#2563EB]"
                                        />
                                        <span className="font-mono font-semibold tabular-nums text-[#0B1537]">
                                          {pct}%
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Desktop table */}
                              <div className="hidden md:block overflow-x-auto">
                                <table className="w-full text-left border-collapse min-w-[860px]">
                                  <thead>
                                    <tr className="border-b border-slate-200/80 bg-[#EFF6FF]/60 text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
                                      <th className="py-3 px-4">Réf.</th>
                                      <th className="py-3 px-4">Apprenant</th>
                                      <th className="py-3 px-4">Formation</th>
                                      <th className="py-3 px-4 text-right">Montant TTC</th>
                                      <th className="py-3 px-4">Paiement</th>
                                      <th className="py-3 px-4">Statut accès</th>
                                      <th className="py-3 px-4 text-right">Progression</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 text-xs">
                                    {filteredEnrollments.map((e) => {
                                      const payChip = statusChipClasses(e.paymentStatus);
                                      const pct = Math.min(100, Math.max(0, e.progress));
                                      return (
                                        <tr
                                          key={e.id}
                                          className="hover:bg-[#EFF6FF]/45 transition-colors"
                                        >
                                          <td className="py-3.5 px-4 font-mono font-semibold text-[#0B1537]">
                                            {e.enrollmentNumber}
                                          </td>
                                          <td className="py-3.5 px-4">
                                            <p className="font-semibold text-[#0B1537]">
                                              {e.userName || '—'}
                                            </p>
                                            <p className="text-[11px] text-[#64748B]">
                                              {e.userEmail}
                                            </p>
                                          </td>
                                          <td className="py-3.5 px-4 text-slate-700 font-medium">
                                            {e.courseTitle}
                                          </td>
                                          <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                            <p className="font-bold text-[#0B1537]">
                                              {formatXaf(e.amountDue, 'fr')}
                                            </p>
                                            {e.serviceFeeAmount && e.serviceFeeAmount > 0 ? (
                                              <p className="text-[10px] text-[#A9833C]">
                                                dont {formatXaf(e.serviceFeeAmount, 'fr')} frais
                                              </p>
                                            ) : null}
                                          </td>
                                          <td className="py-3.5 px-4">
                                            <span
                                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${payChip.cls}`}
                                            >
                                              {payChip.label}
                                            </span>
                                          </td>
                                          <td className="py-3.5 px-4">
                                            <select
                                              value={e.enrollmentStatus}
                                              onChange={async (ev) => {
                                                try {
                                                  await apiFetch(`/api/admin/enrollments/${e.id}`, {
                                                    method: 'PATCH',
                                                    requireAuth: true,
                                                    body: JSON.stringify({
                                                      enrollmentStatus: ev.target.value,
                                                    }),
                                                  });
                                                  showToast(
                                                    'Statut d’inscription mis à jour.',
                                                    'success'
                                                  );
                                                  await loadSection({ silent: true });
                                                } catch (err) {
                                                  showToast(
                                                    err instanceof Error ? err.message : 'Erreur.',
                                                    'error'
                                                  );
                                                }
                                              }}
                                              className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white font-medium text-[#0B1537]"
                                            >
                                              <option value="pending">En attente</option>
                                              <option value="active">Actif</option>
                                              <option value="completed">Terminé</option>
                                              <option value="cancelled">Annulé</option>
                                            </select>
                                          </td>
                                          <td className="py-3.5 px-4 text-right">
                                            <div className="inline-flex items-center gap-2">
                                              <progress
                                                value={pct}
                                                max={100}
                                                className="w-16 h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-[#2563EB] [&::-moz-progress-bar]:bg-[#2563EB]"
                                              />
                                              <span className="font-mono font-semibold tabular-nums text-[#0B1537] w-8 text-right">
                                                {pct}%
                                              </span>
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* 7. FORMATIONS (Revenus par formation + CRUD catalogue) */}
                    {section === 'courses' && (
                      <div className="space-y-6">
                        {analytics && analytics.revenueByCourse.length > 0 && (
                          <div className="v7-glass-card rounded-2xl p-5 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <h2 className="text-sm font-bold text-[#0B1537]">
                                  Performance financière par formation (LUDO ACADEMY)
                                </h2>
                                <p className="text-xs text-[#64748B]">
                                  Revenus confirmés, frais collectés et inscrits actifs issus de la
                                  base PostgreSQL.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSelectSection('fees')}
                                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold text-[#2563EB] bg-[#EFF6FF] hover:bg-blue-100 cursor-pointer self-start sm:self-auto whitespace-nowrap"
                              >
                                <BadgePercent className="w-3.5 h-3.5" />
                                Configurer les frais (5 % – 10 %)
                              </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                              {analytics.revenueByCourse.map((item) => (
                                <div
                                  key={item.courseId}
                                  className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 flex flex-col justify-between gap-2 hover:border-[#60A5FA]/70 transition-colors"
                                >
                                  <p className="text-xs font-bold text-[#0B1537] line-clamp-1">
                                    {item.title}
                                  </p>
                                  <div className="flex items-end justify-between gap-2">
                                    <div>
                                      <p className="text-sm font-mono font-extrabold text-[#0B1537] tabular-nums">
                                        {formatXaf(item.revenueXaf, 'fr')}
                                      </p>
                                      <p className="text-[11px] text-[#64748B]">
                                        dont {formatXaf(item.feesXaf, 'fr')} de frais
                                      </p>
                                    </div>
                                    <div className="text-right text-[11px] text-[#64748B]">
                                      <p className="font-semibold text-[#2563EB]">
                                        {item.activeCount} actif(s)
                                      </p>
                                      <p>{item.enrollmentsCount} inscrit(s)</p>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <AdminCoursesPanel
                          courses={courses}
                          storageFiles={storageFiles}
                          apiFetch={apiFetch}
                          onRefresh={() => loadSection({ silent: true })}
                          showToast={showToast}
                        />
                      </div>
                    )}

                    {/* 8. LUDO TECH — SERVICES & DEVIS */}
                    {section === 'services' && (
                      <div className="space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="inline-flex p-1 v7-glass-card rounded-xl">
                            <button
                              type="button"
                              onClick={() => setServicesSubTab('catalog')}
                              className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                servicesSubTab === 'catalog'
                                  ? 'bg-[#0B1537] text-white'
                                  : 'text-[#64748B] hover:text-[#0B1537]'
                              }`}
                            >
                              <Briefcase className="w-3.5 h-3.5" />
                              Catalogue Services ({services.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setServicesSubTab('quotes')}
                              className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                servicesSubTab === 'quotes'
                                  ? 'bg-[#0B1537] text-white'
                                  : 'text-[#64748B] hover:text-[#0B1537]'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Demandes de devis ({quotes.length})
                              {newQuotesCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-bold">
                                  {newQuotesCount}
                                </span>
                              )}
                            </button>
                          </div>

                          {servicesSubTab === 'quotes' && (
                            <button
                              type="button"
                              onClick={handleExportQuotesCsv}
                              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#60A5FA] rounded-xl shadow-xs cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Exporter CSV
                            </button>
                          )}
                        </div>

                        {servicesSubTab === 'catalog' ? (
                          <AdminServicesPanel
                            services={services}
                            apiFetch={apiFetch}
                            onRefresh={() => loadSection({ silent: true })}
                            showToast={showToast}
                          />
                        ) : (
                          <div className="space-y-4">
                            <div className="v7-glass-card rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
                              <div className="relative flex-1">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={quoteSearch}
                                  onChange={(e) => setQuoteSearch(e.target.value)}
                                  placeholder="Rechercher référence, client, société, service..."
                                  className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-[#2563EB]"
                                />
                              </div>
                              <select
                                value={quoteStatusFilter}
                                onChange={(e) => setQuoteStatusFilter(e.target.value)}
                                className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl text-[#0B1537]"
                              >
                                <option value="all">Tous les statuts</option>
                                <option value="new">Nouvelle</option>
                                <option value="reviewing">À l’étude</option>
                                <option value="quoted">Devis envoyé</option>
                                <option value="accepted">Acceptée</option>
                                <option value="completed">Terminée</option>
                                <option value="declined">Déclinée</option>
                              </select>
                            </div>

                            {filteredQuotes.length === 0 ? (
                              <div className="v7-glass-card rounded-2xl p-12 text-center text-sm text-[#64748B]">
                                Aucune demande de devis reçue pour le moment.
                              </div>
                            ) : (
                              filteredQuotes.map((q) => (
                                <div
                                  key={q.id}
                                  className="v7-glass-card rounded-2xl p-5 space-y-3"
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                      <p className="font-mono text-xs text-[#A9833C] font-bold">
                                        {q.referenceCode}
                                      </p>
                                      <h3 className="text-base font-bold text-[#0B1537]">
                                        {q.fullName} {q.company ? `— ${q.company}` : ''}
                                      </h3>
                                      <p className="text-xs text-[#64748B]">
                                        {q.email} · {q.phone} · {formatDateTime(q.createdAt, 'fr')}
                                      </p>
                                    </div>
                                    <select
                                      value={q.requestStatus}
                                      onChange={async (e) => {
                                        try {
                                          await apiFetch(`/api/admin/service-requests/${q.id}`, {
                                            method: 'PATCH',
                                            requireAuth: true,
                                            body: JSON.stringify({ requestStatus: e.target.value }),
                                          });
                                          showToast('Statut du devis mis à jour.', 'success');
                                          await loadSection({ silent: true });
                                        } catch (err) {
                                          showToast(
                                            err instanceof Error ? err.message : 'Erreur.',
                                            'error'
                                          );
                                        }
                                      }}
                                      className="h-9 px-3 text-xs border border-slate-200 rounded-xl bg-white font-medium text-[#0B1537] self-start"
                                    >
                                      <option value="new">Nouvelle</option>
                                      <option value="reviewing">À l’étude</option>
                                      <option value="quoted">Devis envoyé</option>
                                      <option value="accepted">Acceptée</option>
                                      <option value="completed">Terminée</option>
                                      <option value="declined">Déclinée</option>
                                    </select>
                                  </div>
                                  <p className="text-xs font-semibold text-[#2563EB]">
                                    {q.serviceType}
                                  </p>
                                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                    {q.description}
                                  </p>
                                  <p className="text-xs text-[#64748B] pt-2 border-t border-slate-100">
                                    Budget estimatif :{' '}
                                    <span className="font-semibold text-[#0B1537]">
                                      {q.estimatedBudget || 'Non précisé'}
                                    </span>{' '}
                                    · Délai souhaité :{' '}
                                    <span className="font-semibold text-[#0B1537]">
                                      {q.requestedDeadline}
                                    </span>
                                  </p>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 9. LUDO SHOP — HUB RÉSUMÉ RÉEL */}
                    {section === 'shop' && (
                      <div className="space-y-5">
                        <div className="v7-hero-banner rounded-3xl p-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#93C5FD]">
                              Pôle E-Commerce
                            </p>
                            <h1 className="text-2xl font-extrabold tracking-tight">LUDO SHOP</h1>
                            <p className="text-xs sm:text-sm text-blue-100/90 max-w-xl">
                              Pilotage centralisé des produits numériques, du volume de commandes et
                              du chiffre d’affaires confirmé en FCFA.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSelectSection('products')}
                              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white text-[#0B1537] text-xs font-bold hover:bg-[#EFF6FF] transition-colors cursor-pointer"
                            >
                              <ShoppingBag className="w-4 h-4 text-[#2563EB]" />
                              Gérer les produits
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectSection('orders')}
                              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold hover:bg-white/25 transition-colors cursor-pointer"
                            >
                              <ShoppingCart className="w-4 h-4" />
                              Voir les commandes
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                          <button
                            type="button"
                            onClick={() => handleSelectSection('products')}
                            className="v7-glass-card rounded-2xl p-5 text-left hover:border-[#60A5FA] transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-[#64748B]">
                                Produits publiés
                              </span>
                              <Package className="w-4 h-4 text-[#2563EB]" />
                            </div>
                            <p className="mt-2 text-2xl font-extrabold text-[#0B1537] tabular-nums">
                              {publishedProductsCount}
                              <span className="text-sm font-medium text-[#64748B] ml-1.5">
                                / {products.length}
                              </span>
                            </p>
                            <p className="text-[11px] text-[#64748B] mt-1">
                              Catalogue actif PostgreSQL
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSelectSection('orders')}
                            className="v7-glass-card rounded-2xl p-5 text-left hover:border-[#60A5FA] transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-[#64748B]">
                                Total commandes
                              </span>
                              <ShoppingCart className="w-4 h-4 text-[#2563EB]" />
                            </div>
                            <p className="mt-2 text-2xl font-extrabold text-[#0B1537] tabular-nums">
                              {orders.length}
                            </p>
                            <p className="text-[11px] text-emerald-700 font-medium mt-1">
                              {paidOrdersCount} confirmée(s)
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSelectSection('transactions')}
                            className="v7-glass-card rounded-2xl p-5 text-left hover:border-[#60A5FA] transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-[#64748B]">
                                CA confirmé Shop
                              </span>
                              <BarChart3 className="w-4 h-4 text-[#10B981]" />
                            </div>
                            <p className="mt-2 text-2xl font-mono font-extrabold text-[#0B1537] tabular-nums">
                              {formatXaf(shopConfirmedRevenueXaf, 'fr')}
                            </p>
                            <p className="text-[11px] text-[#64748B] mt-1">
                              Paiements réellement validés
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSelectSection('orders')}
                            className="v7-glass-card rounded-2xl p-5 text-left hover:border-[#60A5FA] transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-[#64748B]">
                                En attente / vérif.
                              </span>
                              <CheckSquare className="w-4 h-4 text-[#F59E0B]" />
                            </div>
                            <p className="mt-2 text-2xl font-extrabold text-[#0B1537] tabular-nums">
                              {pendingOrdersCount}
                            </p>
                            <p className="text-[11px] text-[#64748B] mt-1">
                              Commandes à suivre
                            </p>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                          {/* Recent Products preview */}
                          <div className="v7-glass-card rounded-2xl p-5 space-y-3">
                            <div className="flex items-center justify-between">
                              <h2 className="text-sm font-bold text-[#0B1537]">
                                Produits du catalogue ({products.length})
                              </h2>
                              <button
                                type="button"
                                onClick={() => handleSelectSection('products')}
                                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                              >
                                Gérer →
                              </button>
                            </div>
                            {products.length === 0 ? (
                              <p className="py-8 text-center text-xs text-[#64748B]">
                                Aucun produit enregistré pour le moment.
                              </p>
                            ) : (
                              <div className="divide-y divide-slate-100">
                                {products.slice(0, 5).map((p) => (
                                  <div
                                    key={p.id}
                                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-[#0B1537] truncate">
                                        {p.title}
                                      </p>
                                      <p className="text-[11px] text-[#64748B] truncate">
                                        {p.category || 'Produit numérique'} ·{' '}
                                        {p.status === 'published' ? 'Publié' : 'Brouillon'}
                                      </p>
                                    </div>
                                    <span className="font-mono font-bold text-[#0B1537] tabular-nums shrink-0">
                                      {formatXaf(p.price, 'fr')}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Recent Orders preview */}
                          <div className="v7-glass-card rounded-2xl p-5 space-y-3">
                            <div className="flex items-center justify-between">
                              <h2 className="text-sm font-bold text-[#0B1537]">
                                Dernières commandes ({orders.length})
                              </h2>
                              <button
                                type="button"
                                onClick={() => handleSelectSection('orders')}
                                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                              >
                                Tout voir →
                              </button>
                            </div>
                            {orders.length === 0 ? (
                              <p className="py-8 text-center text-xs text-[#64748B]">
                                Aucune commande boutique enregistrée pour le moment.
                              </p>
                            ) : (
                              <div className="divide-y divide-slate-100">
                                {orders.slice(0, 5).map((o) => {
                                  const chip = statusChipClasses(o.orderStatus);
                                  return (
                                    <div
                                      key={o.id}
                                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <p className="font-mono font-bold text-[#0B1537] truncate">
                                          {o.orderNumber}
                                        </p>
                                        <p className="text-[11px] text-[#64748B] truncate">
                                          {o.userName || o.userEmail || 'Client'} ·{' '}
                                          {formatDateTime(o.createdAt, 'fr')}
                                        </p>
                                      </div>
                                      <div className="text-right shrink-0 space-y-0.5">
                                        <p className="font-mono font-bold text-[#0B1537] tabular-nums">
                                          {formatXaf(o.totalAmount, 'fr')}
                                        </p>
                                        <span
                                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${chip.cls}`}
                                        >
                                          {chip.label}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 10. PRODUITS (LUDO SHOP CRUD) */}
                    {section === 'products' && (
                      <AdminProductsPanel
                        products={products}
                        storageFiles={storageFiles}
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                      />
                    )}

                    {/* 11. COMMANDES */}
                    {section === 'orders' && (
                      <div className="space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h1 className="text-xl font-bold text-[#0B1537]">
                              Gestion des commandes
                            </h1>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Suivi des commandes LUDO SHOP avec ventilation montant de base et
                              frais de service (FCFA).
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleExportOrdersCsv}
                              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#60A5FA] rounded-xl shadow-xs cursor-pointer whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Exporter CSV
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectSection('transactions')}
                              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer whitespace-nowrap"
                            >
                              Voir les transactions
                            </button>
                          </div>
                        </div>

                        <div className="v7-glass-card rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
                          <div className="relative flex-1">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={orderSearch}
                              onChange={(e) => {
                                setOrderSearch(e.target.value);
                                setOrderPage(1);
                              }}
                              placeholder="Rechercher N° commande, client, e-mail, produit..."
                              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-[#2563EB]"
                            />
                          </div>
                          <select
                            value={orderStatusFilter}
                            onChange={(e) => {
                              setOrderStatusFilter(e.target.value);
                              setOrderPage(1);
                            }}
                            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl text-[#0B1537]"
                          >
                            <option value="all">Tous les statuts ({orders.length})</option>
                            <option value="paid">Confirmées</option>
                            <option value="processing">En cours de vérification</option>
                            <option value="pending">En attente</option>
                            <option value="failed">Refusées</option>
                            <option value="cancelled">Annulées</option>
                            <option value="refunded">Remboursées</option>
                          </select>
                        </div>

                        <div className="v7-glass-card rounded-2xl overflow-hidden">
                          {filteredOrders.length === 0 ? (
                            <div className="p-12 text-center space-y-2">
                              <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto" />
                              <p className="text-sm font-semibold text-[#0B1537]">
                                Aucune commande enregistrée pour ce filtre
                              </p>
                              <p className="text-xs text-[#64748B]">
                                Les nouvelles commandes de la boutique apparaîtront automatiquement
                                ici.
                              </p>
                            </div>
                          ) : (
                            <>
                              {/* Mobile cards (<md) */}
                              <div className="md:hidden divide-y divide-slate-100">
                                {paginatedOrders.map((o) => {
                                  const fee = o.serviceFeeAmount || 0;
                                  const base =
                                    o.baseAmount && o.baseAmount > 0
                                      ? o.baseAmount
                                      : o.totalAmount - fee;
                                  const chip = statusChipClasses(o.orderStatus);
                                  return (
                                    <div key={o.id} className="p-4 space-y-2 text-xs">
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <p className="font-mono font-bold text-[#0B1537]">
                                            {o.orderNumber}
                                          </p>
                                          <p className="font-semibold text-[#0B1537] truncate">
                                            {o.userName || '—'}
                                          </p>
                                          <p className="text-[11px] text-[#64748B] truncate">
                                            {o.userEmail}
                                          </p>
                                        </div>
                                        <span
                                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${chip.cls}`}
                                        >
                                          {chip.label}
                                        </span>
                                      </div>
                                      <p className="text-slate-600 line-clamp-2">
                                        {o.items
                                          .map((i) => `${i.productTitle} (×${i.quantity})`)
                                          .join(', ')}
                                      </p>
                                      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                                        <span className="text-[11px] text-[#64748B] font-mono">
                                          Base {formatXaf(base, 'fr')} · Frais{' '}
                                          {formatXaf(fee, 'fr')}
                                        </span>
                                        <span className="font-mono font-bold text-[#0B1537] tabular-nums">
                                          {formatXaf(o.totalAmount, 'fr')}
                                        </span>
                                      </div>
                                      <p className="text-[10.5px] font-mono text-slate-400">
                                        {formatDateTime(o.createdAt, 'fr')}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Desktop table */}
                              <div className="hidden md:block overflow-x-auto">
                                <table className="w-full text-left border-collapse min-w-[860px]">
                                  <thead>
                                    <tr className="border-b border-slate-200/80 bg-[#EFF6FF]/60 text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
                                      <th className="py-3 px-4">Commande</th>
                                      <th className="py-3 px-4">Client</th>
                                      <th className="py-3 px-4">Articles</th>
                                      <th className="py-3 px-4 text-right">Base</th>
                                      <th className="py-3 px-4 text-right">Frais</th>
                                      <th className="py-3 px-4 text-right">Total TTC</th>
                                      <th className="py-3 px-4">Statut</th>
                                      <th className="py-3 px-4 text-right">Date</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 text-xs">
                                    {paginatedOrders.map((o) => {
                                      const fee = o.serviceFeeAmount || 0;
                                      const base =
                                        o.baseAmount && o.baseAmount > 0
                                          ? o.baseAmount
                                          : o.totalAmount - fee;
                                      const chip = statusChipClasses(o.orderStatus);
                                      return (
                                        <tr
                                          key={o.id}
                                          className="hover:bg-[#EFF6FF]/45 transition-colors"
                                        >
                                          <td className="py-3.5 px-4 font-mono font-bold text-[#0B1537]">
                                            {o.orderNumber}
                                          </td>
                                          <td className="py-3.5 px-4">
                                            <p className="font-semibold text-[#0B1537]">
                                              {o.userName || '—'}
                                            </p>
                                            <p className="text-[11px] text-[#64748B]">
                                              {o.userEmail}
                                            </p>
                                          </td>
                                          <td className="py-3.5 px-4 text-slate-600 max-w-[260px]">
                                            <p className="truncate">
                                              {o.items
                                                .map((i) => `${i.productTitle} (×${i.quantity})`)
                                                .join(', ')}
                                            </p>
                                          </td>
                                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600">
                                            {formatXaf(base, 'fr')}
                                          </td>
                                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#A9833C]">
                                            {fee > 0 ? formatXaf(fee, 'fr') : '0 FCFA'}
                                          </td>
                                          <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-[#0B1537]">
                                            {formatXaf(o.totalAmount, 'fr')}
                                          </td>
                                          <td className="py-3.5 px-4">
                                            <span
                                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${chip.cls}`}
                                            >
                                              {chip.label}
                                            </span>
                                          </td>
                                          <td className="py-3.5 px-4 text-right font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                                            {formatDateTime(o.createdAt, 'fr')}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                              {orderTotalPages > 1 && (
                                <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-[#64748B]">
                                  <span>
                                    Page {safeOrderPage} / {orderTotalPages} (
                                    {filteredOrders.length} commandes)
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={safeOrderPage <= 1}
                                      onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                                      aria-label="Page précédente"
                                      className="h-8 w-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
                                    >
                                      <ChevronLeft className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={safeOrderPage >= orderTotalPages}
                                      onClick={() =>
                                        setOrderPage((p) => Math.min(orderTotalPages, p + 1))
                                      }
                                      aria-label="Page suivante"
                                      className="h-8 w-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
                                    >
                                      <ChevronRight className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* 12. PAIEMENTS (Bénéficiaires & Mobile Money provisoire) */}
                    {section === 'beneficiaries' && (
                      <AdminBeneficiariesPanel
                        items={beneficiaries}
                        history={beneficiaryHistory}
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                      />
                    )}

                    {/* 13. TRANSACTIONS */}
                    {section === 'transactions' && (
                      <AdminTransactionsPanel
                        transactions={transactions}
                        beneficiaries={beneficiaries}
                        mode="all"
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                        externalSelectedTx={externalSelectedTx}
                        onClearExternalSelected={() => setExternalSelectedTx(null)}
                      />
                    )}

                    {/* 14. JUSTIFICATIFS */}
                    {section === 'proofs' && (
                      <AdminTransactionsPanel
                        transactions={transactions}
                        beneficiaries={beneficiaries}
                        mode="proofs"
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                        externalSelectedTx={externalSelectedTx}
                        onClearExternalSelected={() => setExternalSelectedTx(null)}
                      />
                    )}

                    {/* 15. FRAIS DE SERVICE (5 % à 10 % serveur uniquement) */}
                    {section === 'fees' && (
                      <AdminFeesPanel
                        summary={feesSummary}
                        rules={feeRules}
                        history={feeHistory}
                        courses={courses}
                        products={products}
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                      />
                    )}

                    {/* 16. RAPPORTS FINANCIERS */}
                    {section === 'reports' && (
                      <AdminReportsPanel
                        analytics={analytics}
                        period={period}
                        customFrom={customFrom}
                        customTo={customTo}
                        onChangePeriod={(p) => setPeriod(p)}
                        onChangeCustomFrom={setCustomFrom}
                        onChangeCustomTo={setCustomTo}
                        onApplyCustom={handleApplyCustomPeriod}
                        showToast={showToast}
                      />
                    )}

                    {/* 17. NOTIFICATIONS */}
                    {section === 'notifications' && (
                      <AdminNotificationsPanel
                        items={notifications}
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                      />
                    )}

                    {/* 18. PARAMÈTRES (+ Messages contact & Témoignages) */}
                    {section === 'settings' && (
                      <div className="space-y-5">
                        <div className="inline-flex flex-wrap p-1 v7-glass-card rounded-xl gap-1">
                          <button
                            type="button"
                            onClick={() => setSettingsSubTab('site')}
                            className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              settingsSubTab === 'site'
                                ? 'bg-[#0B1537] text-white'
                                : 'text-[#64748B] hover:text-[#0B1537]'
                            }`}
                          >
                            <Settings className="w-3.5 h-3.5" />
                            Identité &amp; coordonnées
                          </button>
                          <button
                            type="button"
                            onClick={() => setSettingsSubTab('messages')}
                            className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              settingsSubTab === 'messages'
                                ? 'bg-[#0B1537] text-white'
                                : 'text-[#64748B] hover:text-[#0B1537]'
                            }`}
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Messages contact ({messages.length})
                            {unreadMsgCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#EF4444] text-white text-[10px] font-bold">
                                {unreadMsgCount}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSettingsSubTab('testimonials')}
                            className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              settingsSubTab === 'testimonials'
                                ? 'bg-[#0B1537] text-white'
                                : 'text-[#64748B] hover:text-[#0B1537]'
                            }`}
                          >
                            <MessageSquareQuote className="w-3.5 h-3.5" />
                            Témoignages ({testimonials.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setSettingsSubTab('pwa')}
                            className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              settingsSubTab === 'pwa'
                                ? 'bg-[#0B1537] text-white'
                                : 'text-[#64748B] hover:text-[#0B1537]'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            Application &amp; Version
                          </button>
                        </div>

                        {settingsSubTab === 'pwa' && (
                          <div className="max-w-4xl">
                            <PwaVersionSettingsCard variant="admin" />
                          </div>
                        )}

                        {settingsSubTab === 'site' && settingsForm && (
                          <form onSubmit={handleSaveSettings} className="space-y-5 max-w-4xl">
                            <div className="v7-glass-card rounded-2xl p-6 space-y-4">
                              <h2 className="text-base font-bold text-[#0B1537]">
                                Identité, logo &amp; page d’accueil
                              </h2>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Nom commercial
                                  </label>
                                  <input
                                    type="text"
                                    value={settingsForm.brandName}
                                    onChange={(e) =>
                                      setSettingsForm({
                                        ...settingsForm,
                                        brandName: e.target.value,
                                      })
                                    }
                                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    URL du logo personnalisé (vide = logo officiel intégré)
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="https://... ou /assets/..."
                                    value={settingsForm.logoUrl || ''}
                                    onChange={(e) =>
                                      setSettingsForm({
                                        ...settingsForm,
                                        logoUrl: e.target.value,
                                      })
                                    }
                                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Slogan (FR)
                                  </label>
                                  <input
                                    type="text"
                                    value={settingsForm.sloganFr}
                                    onChange={(e) =>
                                      setSettingsForm({
                                        ...settingsForm,
                                        sloganFr: e.target.value,
                                      })
                                    }
                                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Slogan (EN)
                                  </label>
                                  <input
                                    type="text"
                                    value={settingsForm.sloganEn}
                                    onChange={(e) =>
                                      setSettingsForm({
                                        ...settingsForm,
                                        sloganEn: e.target.value,
                                      })
                                    }
                                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Titre principal Hero (FR)
                                </label>
                                <input
                                  type="text"
                                  value={settingsForm.heroTitleFr}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      heroTitleFr: e.target.value,
                                    })
                                  }
                                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Sous-titre Hero (FR)
                                </label>
                                <textarea
                                  rows={2}
                                  value={settingsForm.heroSubtitleFr}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      heroSubtitleFr: e.target.value,
                                    })
                                  }
                                  className="w-full p-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                              </div>
                            </div>

                            <div className="v7-glass-card rounded-2xl p-6 space-y-4">
                              <h2 className="text-base font-bold text-[#0B1537]">
                                Coordonnées officielles, WhatsApp &amp; réseaux sociaux
                              </h2>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <input
                                  type="email"
                                  placeholder="E-mail pro"
                                  value={settingsForm.contactEmail || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      contactEmail: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="text"
                                  placeholder="Téléphone (+241 ...)"
                                  value={settingsForm.contactPhone || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      contactPhone: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="text"
                                  placeholder="Numéro WhatsApp international (ex. 24106654235)"
                                  value={settingsForm.whatsappNumber || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      whatsappNumber: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="text"
                                  placeholder="Ville / Pays"
                                  value={settingsForm.cityCountry || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      cityCountry: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="text"
                                  placeholder="Adresse complète"
                                  value={settingsForm.address || ''}
                                  onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, address: e.target.value })
                                  }
                                  className="md:col-span-2 h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="url"
                                  placeholder="LinkedIn URL"
                                  value={settingsForm.linkedinUrl || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      linkedinUrl: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="url"
                                  placeholder="Facebook URL"
                                  value={settingsForm.facebookUrl || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      facebookUrl: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="url"
                                  placeholder="Instagram URL"
                                  value={settingsForm.instagramUrl || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      instagramUrl: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="url"
                                  placeholder="YouTube URL"
                                  value={settingsForm.youtubeUrl || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      youtubeUrl: e.target.value,
                                    })
                                  }
                                  className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                              </div>
                            </div>

                            <div className="v7-glass-card rounded-2xl p-6 space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="text-base font-bold text-[#0B1537]">
                                  Mentions d’instructions paiement manuel (FCFA)
                                </h2>
                                <button
                                  type="button"
                                  onClick={() => handleSelectSection('beneficiaries')}
                                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                                >
                                  Gérer les numéros Mobile Money →
                                </button>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Note canal Airtel Money
                                </label>
                                <textarea
                                  rows={2}
                                  value={settingsForm.airtelMoneyInstructions || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      airtelMoneyInstructions: e.target.value,
                                    })
                                  }
                                  className="w-full p-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Note canal Moov Money
                                </label>
                                <textarea
                                  rows={2}
                                  value={settingsForm.moovMoneyInstructions || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      moovMoneyInstructions: e.target.value,
                                    })
                                  }
                                  className="w-full p-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Note virement bancaire / Carte
                                </label>
                                <textarea
                                  rows={2}
                                  value={settingsForm.bankTransferInstructions || ''}
                                  onChange={(e) =>
                                    setSettingsForm({
                                      ...settingsForm,
                                      bankTransferInstructions: e.target.value,
                                    })
                                  }
                                  className="w-full p-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                              </div>
                            </div>

                            <button
                              type="submit"
                              className="h-11 px-6 text-sm font-semibold text-white bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] hover:opacity-95 rounded-xl shadow-[0_8px_20px_-8px_rgba(37,99,235,0.65)] cursor-pointer transition-opacity"
                            >
                              Enregistrer tous les paramètres
                            </button>
                          </form>
                        )}

                        {settingsSubTab === 'messages' && (
                          <div className="space-y-4">
                            <h2 className="text-lg font-bold text-[#0B1537]">
                              Messages reçus via le formulaire de contact
                            </h2>
                            {messages.length === 0 ? (
                              <div className="v7-glass-card rounded-2xl p-12 text-center text-sm text-[#64748B]">
                                Aucun message pour le moment.
                              </div>
                            ) : (
                              messages.map((m) => (
                                <div
                                  key={m.id}
                                  className={`v7-glass-card rounded-2xl p-5 space-y-2 ${
                                    m.status === 'unread' ? 'border-blue-300 ring-1 ring-blue-100' : ''
                                  }`}
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                    <div>
                                      <p className="text-sm font-bold text-[#0B1537]">{m.subject}</p>
                                      <p className="text-xs text-[#64748B]">
                                        {m.fullName} ({m.email})
                                        {m.phone ? ` · ${m.phone}` : ''} ·{' '}
                                        {formatDateTime(m.createdAt, 'fr')}
                                      </p>
                                    </div>
                                    <select
                                      value={m.status}
                                      onChange={async (e) => {
                                        try {
                                          await apiFetch(`/api/admin/messages/${m.id}`, {
                                            method: 'PATCH',
                                            requireAuth: true,
                                            body: JSON.stringify({ status: e.target.value }),
                                          });
                                          showToast('Statut du message mis à jour.', 'success');
                                          await loadSection({ silent: true });
                                        } catch (err) {
                                          showToast(
                                            err instanceof Error ? err.message : 'Erreur.',
                                            'error'
                                          );
                                        }
                                      }}
                                      className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-[#0B1537] self-start"
                                    >
                                      <option value="unread">Non lu</option>
                                      <option value="read">Lu</option>
                                      <option value="replied">Répondu</option>
                                      <option value="archived">Archivé</option>
                                    </select>
                                  </div>
                                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                    {m.message}
                                  </p>
                                </div>
                              ))
                            )}
                          </div>
                        )}

                        {settingsSubTab === 'testimonials' && (
                          <div className="space-y-5">
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                try {
                                  await apiFetch('/api/admin/testimonials', {
                                    method: 'POST',
                                    requireAuth: true,
                                    body: JSON.stringify({
                                      authorName: tAuthor,
                                      authorRole: tRole,
                                      organization: tOrg,
                                      quoteFr: tQuote,
                                      context: tContext,
                                      isVisible: true,
                                      isDemo: false,
                                    }),
                                  });
                                  setTAuthor('');
                                  setTRole('');
                                  setTOrg('');
                                  setTQuote('');
                                  showToast('Témoignage ajouté.', 'success');
                                  await loadSection({ silent: true });
                                } catch (err) {
                                  showToast(
                                    err instanceof Error
                                      ? err.message
                                      : 'Erreur lors de l’ajout.',
                                    'error'
                                  );
                                }
                              }}
                              className="v7-glass-card rounded-2xl p-6 space-y-3"
                            >
                              <h3 className="text-sm font-bold text-[#0B1537]">
                                Ajouter un témoignage vérifié
                              </h3>
                              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                <input
                                  type="text"
                                  required
                                  placeholder="Nom complet *"
                                  value={tAuthor}
                                  onChange={(e) => setTAuthor(e.target.value)}
                                  className="h-9 px-3 text-xs border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="text"
                                  required
                                  placeholder="Fonction *"
                                  value={tRole}
                                  onChange={(e) => setTRole(e.target.value)}
                                  className="h-9 px-3 text-xs border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <input
                                  type="text"
                                  placeholder="Organisation / Ville"
                                  value={tOrg}
                                  onChange={(e) => setTOrg(e.target.value)}
                                  className="h-9 px-3 text-xs border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                                />
                                <select
                                  value={tContext}
                                  onChange={(e) => setTContext(e.target.value)}
                                  className="h-9 px-2.5 text-xs border border-slate-200 rounded-xl bg-white text-[#0B1537]"
                                >
                                  <option value="Ludo Academy">Ludo Academy</option>
                                  <option value="Ludo Tech">Ludo Tech</option>
                                  <option value="Ludo Shop">Ludo Shop</option>
                                </select>
                              </div>
                              <textarea
                                required
                                minLength={10}
                                rows={2}
                                placeholder="Citation du client / apprenant *"
                                value={tQuote}
                                onChange={(e) => setTQuote(e.target.value)}
                                className="w-full p-3 text-xs border border-slate-200 rounded-xl bg-white focus:border-[#2563EB] outline-none"
                              />
                              <button
                                type="submit"
                                className="h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
                              >
                                Publier le témoignage
                              </button>
                            </form>

                            <div className="v7-glass-card rounded-2xl divide-y divide-slate-100">
                              {testimonials.length === 0 ? (
                                <p className="p-10 text-center text-sm text-[#64748B]">
                                  Aucun témoignage enregistré.
                                </p>
                              ) : (
                                testimonials.map((t) => (
                                  <div
                                    key={t.id}
                                    className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                                  >
                                    <div className="space-y-1">
                                      <p className="text-sm font-semibold text-[#0B1537]">
                                        {t.authorName}{' '}
                                        <span className="text-xs font-normal text-[#64748B]">
                                          · {t.authorRole}
                                          {t.organization ? ` (${t.organization})` : ''} ·{' '}
                                          {t.context}
                                        </span>
                                      </p>
                                      <p className="text-xs text-slate-600 leading-relaxed">
                                        {t.quoteFr}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            await apiFetch(`/api/admin/testimonials/${t.id}`, {
                                              method: 'PATCH',
                                              requireAuth: true,
                                              body: JSON.stringify({ isVisible: !t.isVisible }),
                                            });
                                            await loadSection({ silent: true });
                                          } catch (err) {
                                            showToast(
                                              err instanceof Error ? err.message : 'Erreur.',
                                              'error'
                                            );
                                          }
                                        }}
                                        className={`h-8 px-3 text-xs font-medium rounded-lg border cursor-pointer ${
                                          t.isVisible
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                            : 'border-slate-200 bg-slate-50 text-slate-600'
                                        }`}
                                      >
                                        {t.isVisible ? 'Visible' : 'Masqué'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            await apiFetch(`/api/admin/testimonials/${t.id}`, {
                                              method: 'DELETE',
                                              requireAuth: true,
                                            });
                                            showToast('Témoignage supprimé.', 'info');
                                            await loadSection({ silent: true });
                                          } catch (err) {
                                            showToast(
                                              err instanceof Error ? err.message : 'Erreur.',
                                              'error'
                                            );
                                          }
                                        }}
                                        className="h-8 px-2.5 text-xs text-[#EF4444] border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                                      >
                                        Supprimer
                                      </button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 19. SÉCURITÉ, ANTI-FRAUDE & JOURNAL D'AUDIT */}
                    {section === 'security' && (
                      <AdminSecurityPanel
                        alerts={fraudAlerts}
                        logs={auditLogs}
                        apiFetch={apiFetch}
                        onRefresh={() => loadSection({ silent: true })}
                        showToast={showToast}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              )}
            </main>
          </div>
        </div>

        {/* Compact Institutional Midnight-Navy Footer */}
        <footer className="bg-[#0B1537] border-t border-white/10 text-slate-300 px-4 sm:px-6 py-3.5 text-[11.5px]">
          <div className="max-w-[1600px] mx-auto flex flex-col xl:flex-row items-center justify-between gap-3">
            <div className="text-center xl:text-left leading-snug shrink-0">
              <span className="font-semibold text-white">© 2026 {OFFICIAL_BRAND_NAME}.</span>{' '}
              <span className="text-slate-400">Tous droits réservés.</span>
            </div>

            <div className="hidden xl:block h-4 w-px bg-white/15" />

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-slate-200">
              <a
                href={`tel:${livePhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1.5 hover:text-[#60A5FA] transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span className="font-mono text-[11px]">{livePhone}</span>
              </a>
              <a
                href={`mailto:${liveEmail}`}
                className="inline-flex items-center gap-1.5 hover:text-[#60A5FA] transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>{liveEmail}</span>
              </a>
              <a
                href={OFFICIAL_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-[#60A5FA] transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span className="truncate max-w-[240px]">{OFFICIAL_SITE_URL}</span>
              </a>
            </div>

            <div className="hidden xl:block h-4 w-px bg-white/15" />

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`https://wa.me/${liveWhatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                title="WhatsApp Officiel LUDO_CONSULTING"
                aria-label="WhatsApp Officiel"
                className="w-7 h-7 rounded-full border border-white/20 hover:border-[#10B981] hover:bg-[#10B981]/15 flex items-center justify-center text-slate-200 hover:text-white transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
              </a>
              <a
                href={WHATSAPP_CHANNEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                title="Chaîne WhatsApp Officielle"
                aria-label="Chaîne WhatsApp Officielle"
                className="w-7 h-7 rounded-full border border-white/20 hover:border-[#60A5FA] hover:bg-[#60A5FA]/15 flex items-center justify-center text-slate-200 hover:text-white transition-colors"
              >
                <Bell className="w-3.5 h-3.5" />
              </a>
              {settings?.youtubeUrl && (
                <a
                  href={settings.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="YouTube"
                  aria-label="YouTube"
                  className="w-7 h-7 rounded-full border border-white/20 hover:border-white flex items-center justify-center text-slate-200 hover:text-white transition-colors text-[10px] font-bold"
                >
                  YT
                </a>
              )}
              {settings?.facebookUrl && (
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Facebook"
                  aria-label="Facebook"
                  className="w-7 h-7 rounded-full border border-white/20 hover:border-white flex items-center justify-center text-slate-200 hover:text-white transition-colors text-[10px] font-bold"
                >
                  f
                </a>
              )}
              {settings?.linkedinUrl && (
                <a
                  href={settings.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="LinkedIn"
                  aria-label="LinkedIn"
                  className="w-7 h-7 rounded-full border border-white/20 hover:border-white flex items-center justify-center text-slate-200 hover:text-white transition-colors text-[10px] font-bold"
                >
                  in
                </a>
              )}
            </div>

            <div className="hidden xl:block h-4 w-px bg-white/15" />

            <p className="italic text-slate-300 tracking-wide shrink-0">
              Ensemble, construisons un avenir numérique meilleur.
            </p>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
