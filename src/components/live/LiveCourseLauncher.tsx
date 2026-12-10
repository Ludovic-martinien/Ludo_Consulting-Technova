import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileUp,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  List,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PenTool,
  Phone,
  Play,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { formatDateTime } from '../../lib/format';
import type {
  LiveCourseLearnerItem,
  LiveCourseRosterResponse,
  LiveLearnerProfileDetail,
  LiveManageCourseOption, 
} from '../../lib/liveClass/types';

export interface LiveCourseLauncherProps {
  apiFetch: <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<T>;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onNavigate: (to: string) => void;
  onSessionCreated?: () => void;
  isAdmin: boolean;
  currentUserName?: string;
  variant?: 'page' | 'admin';
  initialCourseId?: number | null;
}

interface ManageCoursesResponse {
  courses: LiveManageCourseOption[];
  totalAuthorized: number;
  categories: string[];
  scope: 'admin_all' | 'teacher_assigned';
}

interface CreatedSessionResponse {
  id: number;
  sessionCode: string;
  title: string;
  status: string;
  notifiedCount?: number;
  joinUrl?: string;
}

function defaultStartInputValue(): string {
  const d = new Date(Date.now() + 30 * 60_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getInitials(name: string, email: string): string {
  const source = (name || email || 'LC').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatShortDate(iso: string | null): string {
  if (!iso) return 'Jamais';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatRelativeLogin(iso: string | null): string {
  if (!iso) return 'Aucune connexion récente';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 0) return 'À l’instant';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) return 'À l’instant';
  if (mins < 60) return `Il y a ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Il y a ${days} j`;
  return formatShortDate(iso);
}

function formatDurationSec(seconds: number): string {
  if (!seconds || seconds <= 0) return '0 min';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}

function courseStatusLabel(status: string): { text: string; tone: string } {
  const s = (status || '').toLowerCase();
  if (s === 'published' || s === 'active') {
    return { text: 'Active', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (s === 'draft') {
    return { text: 'Brouillon', tone: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  if (s === 'archived') {
    return { text: 'Archivée', tone: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  return { text: status || 'Publiée', tone: 'bg-blue-50 text-[#1D4ED8] border-blue-200' };
}

function LearnerAvatar({
  avatarUrl,
  fullName,
  email,
  size = 'sm',
}: {
  avatarUrl: string;
  fullName: string;
  email: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dims =
    size === 'lg'
      ? 'w-14 h-14 text-base'
      : size === 'md'
        ? 'w-10 h-10 text-xs'
        : 'w-9 h-9 text-[11px]';

  const safeSrc =
    avatarUrl && (avatarUrl.startsWith('https://') || avatarUrl.startsWith('/')) ? avatarUrl : '';

  useEffect(() => {
    setImgFailed(false);
  }, [safeSrc]);

  if (safeSrc && !imgFailed) {
    return (
      <img
        src={safeSrc}
        alt={fullName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} rounded-xl bg-gradient-to-br from-[#0B1537] to-[#1E3A8A] text-white font-bold flex items-center justify-center shrink-0 border border-[#2563EB]/25 tracking-wide`}
    >
      {getInitials(fullName, email)}
    </div>
  );
}

export function LiveCourseLauncher({
  apiFetch,
  showToast,
  onNavigate,
  onSessionCreated,
  isAdmin,
  currentUserName,
  variant = 'page',
  initialCourseId = null,
}: LiveCourseLauncherProps) {
  // Zone 1: Interactive Course Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [courseResults, setCourseResults] = useState<LiveManageCourseOption[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [totalAuthorized, setTotalAuthorized] = useState(0);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Selected course & Zone 2 + 3: Roster state
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(initialCourseId);
  const [roster, setRoster] = useState<LiveCourseRosterResponse | null>(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterRefreshing, setRosterRefreshing] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);

  // Roster filters, view mode & pagination
  const [learnerSearch, setLearnerSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [presenceFilter, setPresenceFilter] = useState<'all' | 'in_live' | 'online' | 'offline'>(
    'all'
  );
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [page, setPage] = useState(1);

  // Participant selection (all active enrolled learners pre-selected on course change)
  const [selectedUserIds, setSelectedUserIds] = useState<Set<number>>(new Set());
  const [knownLearnerNames, setKnownLearnerNames] = useState<Record<number, string>>({});
  const lastPreselectedCourseRef = useRef<number | null>(null);

  // Learner profile detail modal
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileDetail, setProfileDetail] = useState<LiveLearnerProfileDetail | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Zone 4: Launch / Schedule Configuration Modal
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [launchMode, setLaunchMode] = useState<'immediate' | 'schedule'>('immediate');
  const [submitting, setSubmitting] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formTeacherId, setFormTeacherId] = useState<number | ''>('');
  const [formStartAt, setFormStartAt] = useState(defaultStartInputValue);
  const [formDuration, setFormDuration] = useState(90);
  const [formEarlyJoin, setFormEarlyJoin] = useState(15);
  const [formMaxParticipants, setFormMaxParticipants] = useState(50);
  const [formRestrictToSelected, setFormRestrictToSelected] = useState(false);
  const [formAllowMic, setFormAllowMic] = useState(true);
  const [formMuteOnEntry, setFormMuteOnEntry] = useState(true);
  const [formAllowCamera, setFormAllowCamera] = useState(true);
  const [formAllowScreenShare, setFormAllowScreenShare] = useState(false);
  const [formChatEnabled, setFormChatEnabled] = useState(true);
  const [formQaEnabled, setFormQaEnabled] = useState(true);
  const [formWhiteboardEnabled, setFormWhiteboardEnabled] = useState(true);
  const [formAllowLearnerWhiteboard, setFormAllowLearnerWhiteboard] = useState(false);
  const [formDocument, setFormDocument] = useState<File | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync external initialCourseId if parent selects a course card
  useEffect(() => {
    if (initialCourseId && initialCourseId !== selectedCourseId) {
      setSelectedCourseId(initialCourseId);
      setPage(1);
    }
  }, [initialCourseId, selectedCourseId]);

  // Close course dropdown on outside click
  useEffect(() => {
    const handlePointerDown = (evt: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(evt.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  // Fetch authorized courses (debounced 180ms on query/category change)
  const fetchCourses = useCallback(
    async (q: string, cat: string) => {
      setCoursesLoading(true);
      setCoursesError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (cat && cat !== 'all') params.set('category', cat);
        const url = `/api/live/manage/courses${params.toString() ? `?${params.toString()}` : ''}`;
        const res = await apiFetch<ManageCoursesResponse>(url, { requireAuth: true });
        setCourseResults(res.courses || []);
        setTotalAuthorized(res.totalAuthorized || 0);
        setCategories(res.categories || []);
        setHighlightedIdx(0);
      } catch (err) {
        setCoursesError(
          err instanceof Error ? err.message : 'Impossible de rechercher les formations autorisées.'
        );
      } finally {
        setCoursesLoading(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchCourses(searchQuery, categoryFilter);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery, categoryFilter, fetchCourses]);

  // Fetch real enrolled learners roster for selected course
  const fetchRoster = useCallback(
    async (
      courseId: number,
      opts: {
        q: string;
        status: 'all' | 'active' | 'completed';
        presence: 'all' | 'in_live' | 'online' | 'offline';
        pageNum: number;
        silent?: boolean;
      }
    ) => {
      if (opts.silent) setRosterRefreshing(true);
      else setRosterLoading(true);
      setRosterError(null);
      try {
        const params = new URLSearchParams();
        if (opts.q.trim()) params.set('q', opts.q.trim());
        if (opts.status !== 'all') params.set('status', opts.status);
        if (opts.presence !== 'all') params.set('presence', opts.presence);
        params.set('page', String(opts.pageNum));
        params.set('pageSize', '24');

        const res = await apiFetch<LiveCourseRosterResponse>(
          `/api/live/manage/courses/${courseId}/learners?${params.toString()}`,
          { requireAuth: true }
        );
        setRoster(res);

        // Cache learner names for preview inside the launch modal across pages
        setKnownLearnerNames((prev) => {
          const next = { ...prev };
          for (const l of res.learners) {
            next[l.userId] = l.fullName;
          }
          return next;
        });

        // Pre-select ALL active validated learners automatically whenever a NEW course is selected
        if (lastPreselectedCourseRef.current !== courseId) {
          lastPreselectedCourseRef.current = courseId;
          setSelectedUserIds(new Set(res.allActiveUserIds));
        } else {
          // Prune any user IDs that are no longer valid enrolled learners after refresh
          const validSet = new Set(res.allValidUserIds);
          setSelectedUserIds((prev) => {
            const next = new Set<number>();
            for (const id of prev) {
              if (validSet.has(id)) next.add(id);
            }
            return next;
          });
        }
      } catch (err) {
        setRosterError(
          err instanceof Error
            ? err.message
            : 'Impossible de charger la liste des apprenants inscrits.'
        );
        if (!opts.silent) setRoster(null);
      } finally {
        setRosterLoading(false);
        setRosterRefreshing(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    if (!selectedCourseId) {
      setRoster(null);
      setRosterError(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchRoster(selectedCourseId, {
        q: learnerSearch,
        status: statusFilter,
        presence: presenceFilter,
        pageNum: page,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [selectedCourseId, learnerSearch, statusFilter, presenceFilter, page, fetchRoster]);

  const handleSelectCourse = (course: LiveManageCourseOption) => {
    setSelectedCourseId(course.id);
    setSearchQuery(course.title);
    setDropdownOpen(false);
    setLearnerSearch('');
    setStatusFilter('all');
    setPresenceFilter('all');
    setPage(1);
    setKnownLearnerNames({});
  };

  const handleClearCourse = () => {
    setSelectedCourseId(null);
    setSearchQuery('');
    setRoster(null);
    setSelectedUserIds(new Set());
    lastPreselectedCourseRef.current = null;
    setDropdownOpen(true);
    window.setTimeout(() => searchInputRef.current?.focus(), 0);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setDropdownOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      return;
    }
    if (!dropdownOpen || courseResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % courseResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 + courseResults.length) % courseResults.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = courseResults[highlightedIdx];
      if (target) handleSelectCourse(target);
    }
  };

  const toggleLearner = (userId: number) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const selectAllValid = () => {
    if (!roster) return;
    setSelectedUserIds(new Set(roster.allValidUserIds));
  };

  const selectAllActive = () => {
    if (!roster) return;
    setSelectedUserIds(new Set(roster.allActiveUserIds));
  };

  const deselectAll = () => {
    setSelectedUserIds(new Set());
  };

  const handleTogglePageLearners = () => {
    if (!roster) return;
    const selectableOnPage = roster.learners
      .filter((l) => l.accountStatus === 'active')
      .map((l) => l.userId);
    if (selectableOnPage.length === 0) return;
    const allPageSelected = selectableOnPage.every((id) => selectedUserIds.has(id));
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        selectableOnPage.forEach((id) => next.delete(id));
      } else {
        selectableOnPage.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleOpenProfile = async (learner: LiveCourseLearnerItem) => {
    if (!selectedCourseId) return;
    setProfileModalOpen(true);
    setProfileLoading(true);
    setProfileError(null);
    setProfileDetail(null);
    try {
      const detail = await apiFetch<LiveLearnerProfileDetail>(
        `/api/live/manage/courses/${selectedCourseId}/learners/${learner.userId}`,
        { requireAuth: true }
      );
      setProfileDetail(detail);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Impossible de charger le profil de cet apprenant.'
      );
    } finally {
      setProfileLoading(false);
    }
  };

  const openLaunchModal = (mode: 'immediate' | 'schedule') => {
    if (!roster) return;
    setLaunchMode(mode);
    const todayLabel = new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
    }).format(new Date());
    setFormTitle(
      mode === 'immediate'
        ? `Session en direct — ${roster.course.title} (${todayLabel})`
        : `Cours programmé — ${roster.course.title}`
    );
    setFormDescription('');
    setFormStartAt(defaultStartInputValue());
    setFormDuration(90);
    setFormEarlyJoin(15);
    setFormMaxParticipants(Math.max(50, roster.summary.totalValidEnrolled + 10));

    // Pre-select default assigned teacher when admin
    const defaultTeacher = roster.course.teachers[0]?.id ?? roster.teachers[0]?.id ?? '';
    setFormTeacherId(defaultTeacher);

    // If teacher deliberately selected a partial subset (>0 and < total), suggest restrict toggle off by default
    // so they can consciously activate private small-group mode
    setFormRestrictToSelected(false);
    setFormAllowMic(true);
    setFormMuteOnEntry(true);
    setFormAllowCamera(true);
    setFormAllowScreenShare(false);
    setFormChatEnabled(true);
    setFormQaEnabled(true);
    setFormWhiteboardEnabled(true);
    setFormAllowLearnerWhiteboard(false);
    setFormDocument(null);
    setLaunchModalOpen(true);
  };

  const handleSubmitLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roster) return;
    const cleanTitle = formTitle.trim();
    if (cleanTitle.length < 3) {
      showToast('Veuillez saisir un titre de cours d’au moins 3 caractères.', 'error');
      return;
    }

    const selectedArray = Array.from(selectedUserIds);
    if (formRestrictToSelected && selectedArray.length === 0) {
      showToast(
        'Sélectionnez au moins un apprenant inscrit ou désactivez la restriction au sous-groupe.',
        'error'
      );
      return;
    }

    let isoStart: string | undefined;
    if (launchMode === 'schedule') {
      const parsedDate = new Date(formStartAt);
      if (Number.isNaN(parsedDate.getTime())) {
        showToast('Veuillez choisir une date et une heure de début valides.', 'error');
        return;
      }
      isoStart = parsedDate.toISOString();
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        courseId: roster.course.id,
        title: cleanTitle,
        description: formDescription.trim(),
        startImmediately: launchMode === 'immediate',
        durationMinutes: formDuration,
        earlyJoinMinutes: formEarlyJoin,
        maxParticipants: formMaxParticipants,
        selectedUserIds: selectedArray,
        restrictToSelected: formRestrictToSelected,
        allowMic: formAllowMic,
        muteOnEntry: formAllowMic ? formMuteOnEntry : true,
        allowCamera: formAllowCamera,
        allowLearnerScreenShare: formAllowScreenShare,
        chatEnabled: formChatEnabled,
        qaEnabled: formQaEnabled,
        whiteboardEnabled: formWhiteboardEnabled,
        allowLearnerWhiteboard: formWhiteboardEnabled ? formAllowLearnerWhiteboard : false,
      };
      if (isoStart) payload.scheduledStartAt = isoStart;
      if (isAdmin && formTeacherId) payload.teacherId = Number(formTeacherId);

      const created = await apiFetch<CreatedSessionResponse>('/api/live/sessions', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify(payload),
      });

      // Optional initial document attachment (10 Mo max)
      if (formDocument) {
        if (formDocument.size > 10 * 1024 * 1024) {
          showToast(
            'Séance créée, mais le document joint dépasse 10 Mo et a été ignoré.',
            'info'
          );
        } else {
          try {
            const b64 = await readFileAsBase64(formDocument);
            await apiFetch(`/api/live/sessions/${created.id}/documents`, {
              method: 'POST',
              requireAuth: true,
              body: JSON.stringify({
                title:
                  formDocument.name.replace(/\.[^/.]+$/, '').slice(0, 120) || 'Support de cours',
                fileName: formDocument.name,
                mimeType: formDocument.type || 'application/octet-stream',
                fileBase64: b64,
                presentNow: launchMode === 'immediate',
              }),
            });
          } catch (docErr) {
            showToast(
              `Séance créée, support non joint : ${docErr instanceof Error ? docErr.message : 'erreur'}`,
              'info'
            );
          }
        }
      }

      const notified = typeof created.notifiedCount === 'number' ? created.notifiedCount : 0;
      setLaunchModalOpen(false);
      setFormDocument(null);
      onSessionCreated?.();
      void fetchCourses(searchQuery, categoryFilter);

      if (launchMode === 'immediate') {
        showToast(
          `Direct lancé (${created.sessionCode}) · ${notified} apprenant(s) inscrit(s) notifié(s).`,
          'success'
        );
        onNavigate(`/live/salle/${encodeURIComponent(created.sessionCode)}`);
      } else {
        showToast(
          `Cours programmé (${created.sessionCode}) · ${notified} apprenant(s) inscrit(s) notifié(s).`,
          'success'
        );
        void fetchRoster(roster.course.id, {
          q: learnerSearch,
          status: statusFilter,
          presence: presenceFilter,
          pageNum: page,
          silent: true,
        });
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de créer la séance en direct.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const copyRoomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Code salle ${code} copié.`, 'info');
    } catch {
      showToast(`Code salle : ${code}`, 'info');
    }
  };

  const selectedCount = selectedUserIds.size;
  const totalValidCount = roster?.allValidUserIds.length ?? 0;

  const selectedPreviewNames = useMemo(() => {
    const names: string[] = [];
    for (const id of selectedUserIds) {
      if (knownLearnerNames[id]) names.push(knownLearnerNames[id]);
      if (names.length >= 6) break;
    }
    return names;
  }, [selectedUserIds, knownLearnerNames]);

  const allPageSelected = useMemo(() => {
    if (!roster) return false;
    const selectable = roster.learners.filter((l) => l.accountStatus === 'active');
    return selectable.length > 0 && selectable.every((l) => selectedUserIds.has(l.userId));
  }, [roster, selectedUserIds]);

  const activeStep = !selectedCourseId
    ? 1
    : rosterLoading && !roster
      ? 2
      : launchModalOpen
        ? 5
        : selectedCount > 0
          ? 4
          : 3;

  const cardSurface =
    variant === 'admin'
      ? 'v7-glass-card rounded-2xl border border-slate-200/80'
      : 'bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-[0_8px_30px_rgba(11,21,55,0.04)]';

  return (
    <div className="space-y-6">
      {/* Compact workflow guide strip */}
      <div className="bg-gradient-to-r from-[#0B1537] via-[#102A56] to-[#0B1537] text-white rounded-2xl px-5 py-3.5 border border-[#2563EB]/25 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB]/25 border border-[#60A5FA]/40 flex items-center justify-center shrink-0">
            <Radio className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#E5C17B]">
              {isAdmin ? 'Supervision & lancement rapide' : 'Lancement rapide de cours en direct'}
            </p>
            <p className="text-[11px] text-slate-300">
              {isAdmin
                ? 'Accès complet à toutes les formations et listes officielles d’apprenants validés.'
                : 'Seules vos formations attribuées et leurs inscriptions confirmées sont accessibles.'}
            </p>
          </div>
        </div>
        <ol className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
          {[
            { step: 1, label: 'Rechercher' },
            { step: 2, label: 'Formation' },
            { step: 3, label: 'Inscrits' },
            { step: 4, label: 'Participants' },
            { step: 5, label: 'Direct' },
          ].map((item, idx) => {
            const done = activeStep > item.step;
            const current = activeStep === item.step;
            return (
              <li key={item.step} className="inline-flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors ${
                    current
                      ? 'bg-[#2563EB] text-white border-[#60A5FA]/70 font-semibold'
                      : done
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                        : 'bg-white/5 text-slate-300 border-white/10'
                  }`}
                >
                  <span className="tabular-nums text-[10px] font-bold">
                    {done ? '✓' : item.step}
                  </span>
                  <span>{item.label}</span>
                </span>
                {idx < 4 && <span className="text-white/25 hidden sm:inline">→</span>}
              </li>
            );
          })}
        </ol>
      </div>

      {/* ===================================================================== */}
      {/* ZONE 1 — SÉLECTION DE FORMATION (BARRE DE RECHERCHE INTERACTIVE)      */}
      {/* ===================================================================== */}
      <section className={`${cardSurface} p-5 sm:p-6 space-y-4 relative z-20`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#0B1537] text-white text-[10px] font-bold tabular-nums">
                1
              </span>
              <h2 className="text-sm font-bold text-[#0B1537]">
                Sélectionner une formation
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cliquez dans la barre pour afficher les formations disponibles ou recherchez par nom,
              catégorie, domaine ou niveau.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {totalAuthorized} formation{totalAuthorized > 1 ? 's' : ''} autorisée
            {totalAuthorized > 1 ? 's' : ''}
          </span>
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          {/* Interactive searchable combobox */}
          <div ref={searchBoxRef} className="relative flex-1">
            <div
              className={`flex items-center h-12 px-3.5 rounded-xl border bg-slate-50/70 transition-all ${
                dropdownOpen
                  ? 'border-[#2563EB] bg-white ring-4 ring-[#2563EB]/10'
                  : 'border-slate-200 hover:border-[#60A5FA]'
              }`}
            >
              <Search className="w-4 h-4 text-[#2563EB] shrink-0 mr-2.5" />
              <input
                ref={searchInputRef}
                type="text"
                role="combobox"
                aria-expanded={dropdownOpen}
                aria-controls="live-course-search-listbox"
                aria-label="Rechercher une formation pour lancer un cours en direct"
                value={searchQuery}
                onFocus={() => setDropdownOpen(true)}
                onClick={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Ex. Python, Développement web, IA, Bureautique, Débutant..."
                className="flex-1 min-w-0 bg-transparent text-sm text-[#0B1537] placeholder:text-slate-400 focus:outline-none"
              />
              {coursesLoading && (
                <RefreshCw className="w-3.5 h-3.5 text-slate-400 animate-spin mr-2 shrink-0" />
              )}
              {(searchQuery || selectedCourseId) && (
                <button
                  type="button"
                  onClick={handleClearCourse}
                  title="Effacer la sélection"
                  aria-label="Effacer la recherche"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#0B1537] hover:bg-slate-100 cursor-pointer mr-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setDropdownOpen((o) => !o)}
                aria-label="Afficher la liste des formations"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#0B1537] hover:bg-slate-100 cursor-pointer"
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>

            {/* Dropdown results */}
            <AnimatePresence>
              {dropdownOpen && (
                <motion.div
                  id="live-course-search-listbox"
                  role="listbox"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.14 }}
                  className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-[0_20px_50px_rgba(11,21,55,0.14)] overflow-hidden z-40"
                >
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {coursesLoading
                        ? 'Recherche en cours...'
                        : `${courseResults.length} résultat${courseResults.length > 1 ? 's' : ''}`}
                    </span>
                    <span className="hidden sm:inline text-slate-400">
                      ↑↓ naviguer · Entrée sélectionner · Échap fermer
                    </span>
                  </div>

                  {coursesError ? (
                    <div className="p-5 text-xs text-red-600 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{coursesError}</span>
                    </div>
                  ) : courseResults.length === 0 ? (
                    <div className="p-6 text-center space-y-1.5">
                      <BookOpen className="w-6 h-6 text-slate-300 mx-auto" />
                      <p className="text-xs font-semibold text-[#0B1537]">
                        {totalAuthorized === 0
                          ? 'Aucune formation attribuée à votre compte'
                          : 'Aucune formation ne correspond à votre recherche'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {totalAuthorized === 0
                          ? 'Demandez à un administrateur LUDO_CONSULTING de vous assigner une formation.'
                          : 'Essayez un autre mot-clé ou réinitialisez le filtre de catégorie.'}
                      </p>
                    </div>
                  ) : (
                    <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {courseResults.map((course, index) => {
                        const isSelected = course.id === selectedCourseId;
                        const isHighlighted = index === highlightedIdx;
                        const st = courseStatusLabel(course.status);
                        return (
                          <li key={course.id} role="option" aria-selected={isSelected}>
                            <button
                              type="button"
                              onMouseEnter={() => setHighlightedIdx(index)}
                              onClick={() => handleSelectCourse(course)}
                              className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#EFF6FF]'
                                  : isHighlighted
                                    ? 'bg-slate-50'
                                    : 'bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-[#0B1537] truncate">
                                    {course.title}
                                  </span>
                                  {course.activeLiveSession && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                      Direct ({course.activeLiveSession.connectedCount})
                                    </span>
                                  )}
                                  {isSelected && (
                                    <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                  <span className="font-medium text-[#1E3A8A]">
                                    {course.category}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span>{course.level}</span>
                                  <span className="text-slate-300">·</span>
                                  <span
                                    className={`inline-flex items-center px-1.5 py-0.2 rounded border text-[10px] font-medium ${st.tone}`}
                                  >
                                    {st.text}
                                  </span>
                                  {course.teachers.length > 0 && (
                                    <>
                                      <span className="text-slate-300 hidden sm:inline">·</span>
                                      <span className="hidden sm:inline truncate max-w-[200px]">
                                        {course.teachers.map((t) => t.fullName).join(', ')}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-col items-end shrink-0">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B1537]/5 border border-[#0B1537]/10 text-xs font-bold text-[#0B1537] tabular-nums">
                                  <Users className="w-3.5 h-3.5 text-[#2563EB]" />
                                  {course.enrolledCount}
                                </span>
                                <span className="text-[10px] text-slate-400 mt-0.5">
                                  inscrit{course.enrolledCount > 1 ? 's' : ''} validé
                                  {course.enrolledCount > 1 ? 's' : ''}
                                </span>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Category / domain filter */}
          {categories.length > 0 && (
            <div className="md:w-56 shrink-0">
              <select
                aria-label="Filtrer par catégorie ou domaine"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setDropdownOpen(true);
                }}
                className="w-full h-12 px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#60A5FA] text-xs font-semibold text-[#0B1537] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10 focus:border-[#2563EB] focus:bg-white cursor-pointer"
              >
                <option value="all">Toutes les catégories ({totalAuthorized})</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Quick-pick grid when no course is selected yet */}
        {!selectedCourseId && !coursesLoading && courseResults.length > 0 && (
          <div className="pt-2 space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Accès rapide aux formations disponibles
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {courseResults.slice(0, 6).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCourse(c)}
                  className="group text-left p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB] hover:bg-[#EFF6FF]/40 transition-all cursor-pointer flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#2563EB] truncate">
                        {c.category}
                      </span>
                      {c.activeLiveSession ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          En direct
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">{c.level}</span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-[#0B1537] group-hover:text-[#1D4ED8] transition-colors line-clamp-2">
                      {c.title}
                    </h3>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B1537] tabular-nums">
                      <Users className="w-3.5 h-3.5 text-[#2563EB]" />
                      {c.enrolledCount} inscrit{c.enrolledCount > 1 ? 's' : ''}
                    </span>
                    <span className="text-[#2563EB] font-semibold group-hover:translate-x-0.5 transition-transform">
                      Sélectionner →
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Explicit empty state if teacher has zero assigned courses */}
        {!selectedCourseId && !coursesLoading && totalAuthorized === 0 && !coursesError && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-900">
            <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Aucune formation ne vous est encore attribuée</p>
              <p className="text-amber-800/90 mt-0.5">
                Par mesure de confidentialité et d’isolation stricte, vous ne pouvez rechercher et
                lancer un direct que sur les formations officiellement assignées à votre compte.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Loading skeleton when fetching roster for newly selected course */}
      {selectedCourseId && rosterLoading && !roster && (
        <div className="space-y-4">
          <div className="h-44 bg-slate-200/70 rounded-2xl animate-pulse" />
          <div className="h-64 bg-slate-200/70 rounded-2xl animate-pulse" />
        </div>
      )}

      {/* Error state if roster request was forbidden or failed */}
      {selectedCourseId && rosterError && !roster && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-6 flex items-start gap-3 text-sm text-red-900">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <p className="font-bold">Impossible d’afficher la liste des apprenants</p>
            <p className="text-xs text-red-800">{rosterError}</p>
            <button
              type="button"
              onClick={handleClearCourse}
              className="h-8 px-3 text-xs font-semibold bg-white border border-red-200 text-red-700 hover:bg-red-100/50 rounded-lg cursor-pointer"
            >
              Choisir une autre formation
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ZONES 2, 3 & 4 — ONCE A COURSE IS SELECTED                            */}
      {/* ===================================================================== */}
      {roster && (
        <motion.div
          key={roster.course.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="space-y-6"
        >
          {/* ZONE 2 — INFORMATIONS DE LA FORMATION */}
          <section className={`${cardSurface} overflow-hidden`}>
            <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
              <div className="space-y-2.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#0B1537] text-white text-[10px] font-bold tabular-nums">
                    2
                  </span>
                  <span className="text-xs font-semibold text-[#2563EB]">
                    {roster.course.category}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs text-slate-600">{roster.course.level}</span>
                  {roster.course.duration && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs text-slate-600">{roster.course.duration}</span>
                    </>
                  )}
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${courseStatusLabel(roster.course.status).tone}`}
                  >
                    {courseStatusLabel(roster.course.status).text}
                  </span>
                </div>

                <h3 className="text-xl sm:text-2xl font-bold text-[#0B1537] tracking-tight">
                  {roster.course.title}
                </h3>

                {roster.course.description && (
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-3xl line-clamp-2">
                    {roster.course.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-600">
                  <div className="inline-flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4 text-[#C5A059]" />
                    <span className="text-slate-500">Enseignant(s) :</span>
                    <span className="font-semibold text-[#0B1537]">
                      {roster.course.teachers.length > 0
                        ? roster.course.teachers.map((t) => t.fullName).join(', ')
                        : isAdmin
                          ? 'Aucun enseignant assigné (supervision admin)'
                          : currentUserName || 'Vous'}
                    </span>
                  </div>

                  {roster.course.roomCode && (
                    <button
                      type="button"
                      onClick={() => void copyRoomCode(roster.course.roomCode!)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-[11px] font-mono font-semibold text-[#0B1537] cursor-pointer transition-colors"
                    >
                      <Lock className="w-3 h-3 text-[#2563EB]" />
                      <span>Salle : {roster.course.roomCode}</span>
                      <Copy className="w-3 h-3 text-slate-400" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleClearCourse}
                  className="h-9 px-3 text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:text-[#0B1537] rounded-xl cursor-pointer transition-colors"
                >
                  Changer de formation
                </button>
              </div>
            </div>

            {/* Active live banner if a session is already running for this course */}
            {roster.course.activeLiveSession && (
              <div className="px-5 sm:px-6 py-3 bg-emerald-50 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-emerald-900">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <div>
                    <span className="font-bold">Séance actuellement en direct : </span>
                    <span>« {roster.course.activeLiveSession.title} »</span>
                    <span className="text-emerald-700 font-semibold ml-2 tabular-nums">
                      ({roster.course.activeLiveSession.connectedCount} connecté
                      {roster.course.activeLiveSession.connectedCount > 1 ? 's' : ''})
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      `/live/salle/${encodeURIComponent(roster.course.activeLiveSession!.sessionCode)}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer shrink-0 transition-colors"
                >
                  <Video className="w-3.5 h-3.5" />
                  Rejoindre la salle active
                </button>
              </div>
            )}

            {/* 4 real KPI indicators */}
            <div className="p-5 sm:p-6 bg-slate-50/60 space-y-3">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Total inscrits</span>
                    <Users className="w-4 h-4 text-[#0B1537]/60" />
                  </div>
                  <p className="text-2xl font-bold text-[#0B1537] tabular-nums mt-1.5">
                    {roster.summary.totalValidEnrolled}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Inscriptions payées &amp; validées
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Inscriptions actives</span>
                    <UserCheck className="w-4 h-4 text-[#2563EB]" />
                  </div>
                  <p className="text-2xl font-bold text-[#2563EB] tabular-nums mt-1.5">
                    {roster.summary.activeEnrolled}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {roster.summary.completedEnrolled > 0
                      ? `+ ${roster.summary.completedEnrolled} terminée(s)`
                      : 'Pré-sélectionnés par défaut'}
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Présents dans le direct</span>
                    <Radio className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-bold text-emerald-600 tabular-nums mt-1.5">
                    {roster.summary.presentInLive}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {roster.summary.onlineNow > 0
                      ? `${roster.summary.onlineNow} en ligne sur le site`
                      : 'Présence temps réel'}
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Non connectés</span>
                    <Clock className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold text-slate-700 tabular-nums mt-1.5">
                    {roster.summary.notConnected}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Hors salle en ce moment
                  </p>
                </div>
              </div>

              {roster.summary.excludedUnconfirmed > 0 && (
                <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
                  <span>
                    {roster.summary.excludedUnconfirmed} commande
                    {roster.summary.excludedUnconfirmed > 1 ? 's' : ''} ou inscription
                    {roster.summary.excludedUnconfirmed > 1 ? 's' : ''} en attente de paiement
                    automatiquement exclue{roster.summary.excludedUnconfirmed > 1 ? 's' : ''} pour
                    garantir l’isolation de la salle.
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* ZONE 4 — BARRE D'ACTIONS (STICKY / HIGH VISIBILITY ABOVE OR BELOW ROSTER — placed cleanly above & mirrored succinctly below) */}
          <section className="bg-gradient-to-r from-[#EFF6FF] via-white to-[#EFF6FF] border border-[#2563EB]/25 rounded-2xl p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 shadow-[0_6px_24px_rgba(37,99,235,0.06)]">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#0B1537] text-white text-sm font-bold tabular-nums">
                  {selectedCount}
                </span>
                <div>
                  <p className="text-xs font-bold text-[#0B1537] tabular-nums">
                    {selectedCount} / {totalValidCount} participant
                    {selectedCount > 1 ? 's' : ''} sélectionné{selectedCount > 1 ? 's' : ''}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedCount > 0
                      ? 'Seront notifiés avec un bouton direct pour rejoindre la salle.'
                      : 'Aucun apprenant sélectionné (vous pourrez tout de même ouvrir la salle).'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:pl-3 sm:border-l sm:border-slate-200">
                <button
                  type="button"
                  disabled={totalValidCount === 0 || selectedCount === totalValidCount}
                  onClick={selectAllValid}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold text-[#0B1537] bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                  Sélectionner tous
                </button>
                {roster.summary.completedEnrolled > 0 && roster.summary.activeEnrolled > 0 && (
                  <button
                    type="button"
                    onClick={selectAllActive}
                    className="inline-flex items-center gap-1 h-8 px-2.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer transition-colors"
                  >
                    Actifs seuls ({roster.allActiveUserIds.length})
                  </button>
                )}
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={deselectAll}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                  Tout désélectionner
                </button>
                <button
                  type="button"
                  disabled={rosterRefreshing}
                  onClick={() =>
                    void fetchRoster(roster.course.id, {
                      q: learnerSearch,
                      status: statusFilter,
                      presence: presenceFilter,
                      pageNum: page,
                      silent: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${rosterRefreshing ? 'animate-spin' : ''}`} />
                  Actualiser la liste
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => openLaunchModal('schedule')}
                className="inline-flex items-center justify-center gap-2 h-11 px-4 text-xs font-semibold text-[#0B1537] bg-white hover:bg-slate-50 border border-slate-300 rounded-xl cursor-pointer transition-colors whitespace-nowrap"
              >
                <Calendar className="w-4 h-4 text-[#2563EB]" />
                Programmer un cours
              </button>
              <button
                type="button"
                onClick={() => openLaunchModal('immediate')}
                className="inline-flex items-center justify-center gap-2 h-11 px-5 text-xs font-bold tracking-wide text-white bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] rounded-xl shadow-[0_8px_20px_rgba(37,99,235,0.28)] cursor-pointer transition-all whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                DÉMARRER UN COURS EN DIRECT
              </button>
            </div>
          </section>

          {/* ZONE 3 — LISTE DYNAMIQUE DES APPRENANTS INSCRITS */}
          <section className={`${cardSurface} overflow-hidden`}>
            {/* Header + filters toolbar */}
            <div className="p-5 sm:p-6 border-b border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#0B1537] text-white text-[10px] font-bold tabular-nums">
                    3
                  </span>
                  <h3 className="text-sm font-bold text-[#0B1537]">
                    Apprenants effectivement inscrits
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-[#0B1537] tabular-nums">
                    {roster.pagination.totalFiltered}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Lock className="w-3 h-3 text-[#2563EB]" />
                  Aucun ajout manuel hors inscription payée et validée
                </span>
              </div>

              <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                {/* Search inside enrolled learners */}
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={learnerSearch}
                    onChange={(e) => {
                      setLearnerSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Rechercher un apprenant par nom, email ou n° d’inscription..."
                    className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-[#0B1537] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                  />
                  {learnerSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setLearnerSearch('');
                        setPage(1);
                      }}
                      aria-label="Effacer le filtre apprenant"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1537] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Enrollment status filter */}
                <select
                  aria-label="Filtrer par statut d'inscription"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'all' | 'active' | 'completed');
                    setPage(1);
                  }}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#0B1537] focus:outline-none focus:border-[#2563EB] cursor-pointer"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="active">Inscriptions actives</option>
                  <option value="completed">Formations terminées</option>
                </select>

                {/* Real availability / presence filter */}
                <select
                  aria-label="Filtrer par présence"
                  value={presenceFilter}
                  onChange={(e) => {
                    setPresenceFilter(
                      e.target.value as 'all' | 'in_live' | 'online' | 'offline'
                    );
                    setPage(1);
                  }}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#0B1537] focus:outline-none focus:border-[#2563EB] cursor-pointer"
                >
                  <option value="all">Toute disponibilité</option>
                  <option value="in_live">Présents dans le direct</option>
                  <option value="online">En ligne sur la plateforme</option>
                  <option value="offline">Hors ligne</option>
                </select>

                {/* View switcher: Table / Cards */}
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200 shrink-0 self-start lg:self-auto">
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      viewMode === 'table'
                        ? 'bg-white text-[#0B1537] shadow-xs'
                        : 'text-slate-500 hover:text-[#0B1537]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    Tableau
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      viewMode === 'cards'
                        ? 'bg-white text-[#0B1537] shadow-xs'
                        : 'text-slate-500 hover:text-[#0B1537]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Cartes
                  </button>
                </div>
              </div>
            </div>

            {/* Empty states */}
            {roster.learners.length === 0 ? (
              <div className="p-12 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Users className="w-6 h-6" />
                </div>
                {roster.summary.totalValidEnrolled === 0 ? (
                  <>
                    <p className="text-sm font-bold text-[#0B1537]">
                      Aucun apprenant inscrit et validé pour cette formation
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Dès qu’un apprenant finalise son inscription et que son paiement est confirmé,
                      il apparaît automatiquement ici.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-[#0B1537]">
                      Aucun apprenant ne correspond aux filtres appliqués
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setLearnerSearch('');
                        setStatusFilter('all');
                        setPresenceFilter('all');
                        setPage(1);
                      }}
                      className="h-9 px-4 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer mt-1"
                    >
                      Réinitialiser les filtres
                    </button>
                  </>
                )}
              </div>
            ) : viewMode === 'table' ? (
              /* TABLE VIEW */
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="pl-5 pr-2 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={handleTogglePageLearners}
                          aria-label="Sélectionner tous les apprenants de cette page"
                          className="w-4 h-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                        />
                      </th>
                      <th className="px-3 py-3">Apprenant</th>
                      <th className="px-3 py-3 hidden md:table-cell">Formation</th>
                      <th className="px-3 py-3">Inscription</th>
                      <th className="px-3 py-3">Statut</th>
                      <th className="px-3 py-3">Disponibilité</th>
                      <th className="px-3 py-3 hidden lg:table-cell">Présence direct</th>
                      <th className="pl-3 pr-5 py-3 text-right">Profil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {roster.learners.map((learner) => {
                      const isSuspended = learner.accountStatus !== 'active';
                      const isChecked = selectedUserIds.has(learner.userId);
                      return (
                        <tr
                          key={learner.userId}
                          className={`transition-colors ${
                            isChecked
                              ? 'bg-[#EFF6FF]/45 hover:bg-[#EFF6FF]/75'
                              : 'bg-white hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="pl-5 pr-2 py-3.5 align-middle">
                            <input
                              type="checkbox"
                              disabled={isSuspended}
                              checked={isChecked}
                              onChange={() => toggleLearner(learner.userId)}
                              aria-label={`Sélectionner ${learner.fullName}`}
                              className="w-4 h-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-3 py-3.5">
                            <div className="flex items-center gap-3 min-w-[200px]">
                              <LearnerAvatar
                                avatarUrl={learner.avatarUrl}
                                fullName={learner.fullName}
                                email={learner.email}
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-[#0B1537] truncate">
                                  {learner.fullName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {learner.email}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 hidden md:table-cell">
                            <p className="text-slate-700 font-medium truncate max-w-[200px]">
                              {learner.courseTitle}
                            </p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {learner.enrollmentNumber}
                            </p>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <p className="text-slate-700 tabular-nums">
                              {formatShortDate(learner.enrolledAt)}
                            </p>
                            <p className="text-[10px] text-slate-400 tabular-nums">
                              Progression : {learner.progress}%
                            </p>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                  learner.enrollmentStatus === 'active'
                                    ? 'bg-blue-50 text-[#1D4ED8] border-blue-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {learner.enrollmentStatus === 'active' ? 'Active' : 'Terminée'}
                              </span>
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                Payée
                              </span>
                              {isSuspended && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200 text-[10px] font-semibold">
                                  Suspendu
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            {learner.availabilityStatus === 'in_live' ? (
                              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                En direct
                              </span>
                            ) : learner.availabilityStatus === 'online' ? (
                              <span className="inline-flex items-center gap-1.5 text-[#2563EB] font-semibold">
                                <span className="w-2 h-2 rounded-full bg-[#2563EB]" />
                                En ligne
                              </span>
                            ) : (
                              <div>
                                <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                                  <span className="w-2 h-2 rounded-full bg-slate-300" />
                                  Hors ligne
                                </span>
                                <p className="text-[10px] text-slate-400">
                                  {formatRelativeLogin(learner.lastLoginAt)}
                                </p>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3.5 hidden lg:table-cell whitespace-nowrap">
                            {learner.inLiveSession ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                <Radio className="w-3 h-3" />
                                Présent ({learner.currentSessionCode})
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">Non connecté</span>
                            )}
                          </td>
                          <td className="pl-3 pr-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleOpenProfile(learner)}
                              className="h-8 px-3 text-[11px] font-semibold text-[#0B1537] bg-white hover:bg-[#EFF6FF] hover:text-[#1D4ED8] border border-slate-200 hover:border-[#60A5FA] rounded-lg cursor-pointer transition-colors"
                            >
                              Voir profil
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              /* CARDS VIEW */
              <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {roster.learners.map((learner) => {
                  const isSuspended = learner.accountStatus !== 'active';
                  const isChecked = selectedUserIds.has(learner.userId);
                  return (
                    <div
                      key={learner.userId}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3.5 transition-all ${
                        isChecked
                          ? 'border-[#2563EB] bg-[#EFF6FF]/35 ring-1 ring-[#2563EB]/20'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <LearnerAvatar
                            avatarUrl={learner.avatarUrl}
                            fullName={learner.fullName}
                            email={learner.email}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#0B1537] truncate">
                              {learner.fullName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">{learner.email}</p>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          disabled={isSuspended}
                          checked={isChecked}
                          onChange={() => toggleLearner(learner.userId)}
                          aria-label={`Sélectionner ${learner.fullName}`}
                          className="w-4 h-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer mt-1 shrink-0 disabled:opacity-40"
                        />
                      </div>

                      <div className="space-y-1.5 text-[11px] text-slate-600">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Statut</span>
                          <div className="flex items-center gap-1">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                learner.enrollmentStatus === 'active'
                                  ? 'bg-blue-50 text-[#1D4ED8] border-blue-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {learner.enrollmentStatus === 'active' ? 'Active' : 'Terminée'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                              Payée
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Inscrit le</span>
                          <span className="font-medium tabular-nums">
                            {formatShortDate(learner.enrolledAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Disponibilité</span>
                          {learner.availabilityStatus === 'in_live' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              Présent en direct
                            </span>
                          ) : learner.availabilityStatus === 'online' ? (
                            <span className="inline-flex items-center gap-1 text-[#2563EB] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                              En ligne
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              {formatRelativeLogin(learner.lastLoginAt)}
                            </span>
                          )}
                        </div>
                        <div className="pt-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                            <span>Progression</span>
                            <span className="font-semibold text-[#0B1537] tabular-nums">
                              {learner.progress}%
                            </span>
                          </div>
                          <progress
                            value={learner.progress}
                            max={100}
                            className="w-full h-1.5 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-[#2563EB] [&::-moz-progress-bar]:bg-[#2563EB]"
                          />
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-slate-400 truncate">
                          {learner.enrollmentNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleOpenProfile(learner)}
                          className="h-7 px-2.5 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-50 rounded-lg cursor-pointer transition-colors shrink-0"
                        >
                          Voir profil
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination bar */}
            {roster.pagination.totalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-4 text-xs">
                <span className="text-slate-500 tabular-nums">
                  Page {roster.pagination.page} / {roster.pagination.totalPages} ·{' '}
                  {roster.pagination.totalFiltered} apprenant
                  {roster.pagination.totalFiltered > 1 ? 's' : ''}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={roster.pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Précédent
                  </button>
                  <button
                    type="button"
                    disabled={roster.pagination.page >= roster.pagination.totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(roster.pagination.totalPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    Suivant
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </motion.div>
      )}

      {/* ===================================================================== */}
      {/* MODALE : PROFIL DÉTAILLÉ DE L'APPRENANT & HISTORIQUE DE PRÉSENCE      */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {profileModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#0B1537]/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setProfileModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
            >
              <div className="px-6 py-4 bg-[#0B1537] text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#C5A059]" />
                  <h3 className="text-sm font-bold">Fiche apprenant &amp; présences live</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  aria-label="Fermer la fiche"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5">
                {profileLoading ? (
                  <div className="space-y-3">
                    <div className="h-16 bg-slate-100 rounded-xl animate-pulse" />
                    <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
                    <div className="h-32 bg-slate-100 rounded-xl animate-pulse" />
                  </div>
                ) : profileError ? (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                    {profileError}
                  </div>
                ) : profileDetail ? (
                  <>
                    <div className="flex items-center gap-4">
                      <LearnerAvatar
                        avatarUrl={profileDetail.user.avatarUrl}
                        fullName={profileDetail.user.fullName}
                        email={profileDetail.user.email}
                        size="lg"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-bold text-[#0B1537] truncate">
                            {profileDetail.user.fullName}
                          </h4>
                          {profileDetail.attendanceSummary.currentlyInLive && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              En direct
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3.5 h-3.5" />
                            {profileDetail.user.email}
                          </span>
                          {profileDetail.user.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5" />
                              {profileDetail.user.phone}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Dernière connexion : {formatRelativeLogin(profileDetail.user.lastLoginAt)}
                        </p>
                      </div>
                    </div>

                    {/* Enrollment summary */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-semibold text-[#2563EB]">
                            Inscription validée · {profileDetail.enrollment.enrollmentNumber}
                          </p>
                          <p className="text-sm font-bold text-[#0B1537] mt-0.5">
                            {profileDetail.enrollment.courseTitle}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase">
                          {profileDetail.enrollment.enrollmentStatus === 'active'
                            ? 'Active · Payée'
                            : 'Terminée · Payée'}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600">
                            Progression ({profileDetail.enrollment.completedLessonsCount} /{' '}
                            {profileDetail.enrollment.totalLessonsCount} leçons)
                          </span>
                          <span className="font-bold text-[#0B1537] tabular-nums">
                            {profileDetail.enrollment.progress}%
                          </span>
                        </div>
                        <progress
                          value={profileDetail.enrollment.progress}
                          max={100}
                          className="w-full h-2 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-[#2563EB] [&::-moz-progress-bar]:bg-[#2563EB]"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-3 pt-1 text-center">
                        <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                          <p className="text-[10px] text-slate-500">Inscrit le</p>
                          <p className="text-xs font-bold text-[#0B1537] tabular-nums mt-0.5">
                            {formatShortDate(profileDetail.enrollment.enrolledAt)}
                          </p>
                        </div>
                        <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                          <p className="text-[10px] text-slate-500">Séances suivies</p>
                          <p className="text-xs font-bold text-[#2563EB] tabular-nums mt-0.5">
                            {profileDetail.attendanceSummary.sessionsAttended}
                          </p>
                        </div>
                        <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                          <p className="text-[10px] text-slate-500">Temps cumulé</p>
                          <p className="text-xs font-bold text-[#0B1537] tabular-nums mt-0.5">
                            {formatDurationSec(profileDetail.attendanceSummary.totalDurationSeconds)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Real attendance history */}
                    <div className="space-y-2">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Historique réel des présences en direct
                      </h5>
                      {profileDetail.recentAttendance.length === 0 ? (
                        <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                          Aucune participation en visioconférence enregistrée pour cette formation.
                        </div>
                      ) : (
                        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                          {profileDetail.recentAttendance.map((att) => (
                            <li
                              key={att.id}
                              className="px-4 py-3 bg-white flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-[#0B1537] truncate">
                                  {att.sessionTitle}
                                </p>
                                <p className="text-[11px] text-slate-400 tabular-nums">
                                  Rejoint : {formatDateTime(att.joinedAt, 'fr')}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                {att.leftAt ? (
                                  <span className="font-semibold text-slate-700 tabular-nums">
                                    {formatDurationSec(att.durationSeconds)}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    En cours
                                  </span>
                                )}
                                <p className="text-[10px] font-mono text-slate-400">
                                  {att.sessionCode}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                ) : null}
              </div>

              <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="h-9 px-4 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* MODALE : CONFIGURATION & LANCEMENT DU COURS EN DIRECT                 */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {launchModalOpen && roster && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#0B1537]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !submitting && setLaunchModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 bg-gradient-to-r from-[#0B1537] to-[#102A56] text-white flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#2563EB] flex items-center justify-center shrink-0">
                    {launchMode === 'immediate' ? (
                      <Play className="w-4 h-4 fill-current text-white" />
                    ) : (
                      <Calendar className="w-4 h-4 text-white" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold truncate">
                      {launchMode === 'immediate'
                        ? 'Démarrer un cours en direct'
                        : 'Programmer une séance en direct'}
                    </h3>
                    <p className="text-[11px] text-blue-200 truncate">{roster.course.title}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setLaunchModalOpen(false)}
                  aria-label="Fermer la configuration"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitLaunch} className="overflow-y-auto p-6 space-y-5">
                {/* Mode switcher */}
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setLaunchMode('immediate')}
                    className={`h-10 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      launchMode === 'immediate'
                        ? 'bg-[#2563EB] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#0B1537]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Démarrer immédiatement
                  </button>
                  <button
                    type="button"
                    onClick={() => setLaunchMode('schedule')}
                    className={`h-10 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      launchMode === 'schedule'
                        ? 'bg-[#0B1537] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#0B1537]'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Programmer pour plus tard
                  </button>
                </div>

                {/* Course & Teacher */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-[#0B1537] mb-1">
                      Formation concernée
                    </label>
                    <div className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center text-xs font-semibold text-[#0B1537] truncate">
                      {roster.course.title}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="launch-teacher-select"
                      className="block text-[11px] font-bold text-[#0B1537] mb-1"
                    >
                      Enseignant responsable
                    </label>
                    {isAdmin && roster.teachers.length > 0 ? (
                      <select
                        id="launch-teacher-select"
                        value={formTeacherId}
                        onChange={(e) =>
                          setFormTeacherId(e.target.value ? Number(e.target.value) : '')
                        }
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#0B1537] focus:outline-none focus:border-[#2563EB]"
                      >
                        {roster.teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.fullName} ({t.roleLabel})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center text-xs font-medium text-slate-700 truncate">
                        {currentUserName || roster.course.teachers[0]?.fullName || 'Enseignant connecté'}
                      </div>
                    )}
                  </div>
                </div>

                {/* Title & Description */}
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="launch-title"
                      className="block text-[11px] font-bold text-[#0B1537] mb-1"
                    >
                      Titre de la séance *
                    </label>
                    <input
                      id="launch-title"
                      type="text"
                      required
                      minLength={3}
                      maxLength={140}
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Ex. Atelier pratique — API & Sécurité"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs text-[#0B1537] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="launch-desc"
                      className="block text-[11px] font-bold text-[#0B1537] mb-1"
                    >
                      Description / objectifs pédagogiques
                    </label>
                    <textarea
                      id="launch-desc"
                      rows={2}
                      maxLength={600}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="Points abordés, prérequis ou exercices prévus pendant la séance..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-[#0B1537] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 resize-none"
                    />
                  </div>
                </div>

                {/* Timing & Capacity */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {launchMode === 'schedule' && (
                    <div className="sm:col-span-3">
                      <label
                        htmlFor="launch-start"
                        className="block text-[11px] font-bold text-[#0B1537] mb-1"
                      >
                        Date et heure de début *
                      </label>
                      <input
                        id="launch-start"
                        type="datetime-local"
                        required
                        value={formStartAt}
                        onChange={(e) => setFormStartAt(e.target.value)}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs text-[#0B1537] focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                  )}
                  <div>
                    <label
                      htmlFor="launch-duration"
                      className="block text-[11px] font-bold text-[#0B1537] mb-1"
                    >
                      Durée estimée (min)
                    </label>
                    <input
                      id="launch-duration"
                      type="number"
                      min={15}
                      max={480}
                      step={15}
                      value={formDuration}
                      onChange={(e) => setFormDuration(Math.max(15, Number(e.target.value) || 60))}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-[#0B1537] tabular-nums focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="launch-early"
                      className="block text-[11px] font-bold text-[#0B1537] mb-1"
                    >
                      Ouverture anticipée (min)
                    </label>
                    <input
                      id="launch-early"
                      type="number"
                      min={0}
                      max={60}
                      value={formEarlyJoin}
                      onChange={(e) => setFormEarlyJoin(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-[#0B1537] tabular-nums focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="launch-max"
                      className="block text-[11px] font-bold text-[#0B1537] mb-1"
                    >
                      Capacité maximale
                    </label>
                    <input
                      id="launch-max"
                      type="number"
                      min={2}
                      max={500}
                      value={formMaxParticipants}
                      onChange={(e) =>
                        setFormMaxParticipants(Math.max(2, Number(e.target.value) || 50))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-[#0B1537] tabular-nums focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>

                {/* Invited participants + strict subset restriction */}
                <div className="rounded-xl border border-[#2563EB]/25 bg-[#EFF6FF]/60 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0B1537]">
                      <Users className="w-4 h-4 text-[#2563EB]" />
                      <span>
                        Participants invités :{' '}
                        <span className="text-[#2563EB] tabular-nums">{selectedCount}</span>{' '}
                        apprenant{selectedCount > 1 ? 's' : ''} validé{selectedCount > 1 ? 's' : ''}
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                      Vérifié côté serveur
                    </span>
                  </div>

                  {selectedPreviewNames.length > 0 && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {selectedPreviewNames.join(', ')}
                      {selectedCount > selectedPreviewNames.length &&
                        ` et ${selectedCount - selectedPreviewNames.length} autre(s)`}
                    </p>
                  )}

                  <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={selectedCount === 0}
                      checked={formRestrictToSelected}
                      onChange={(e) => setFormRestrictToSelected(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#2563EB] mt-0.5 cursor-pointer disabled:opacity-40"
                    />
                    <span className="text-[11px] text-slate-700 leading-snug">
                      <span className="font-semibold text-[#0B1537]">
                        Limiter l’accès uniquement aux {selectedCount} apprenant
                        {selectedCount > 1 ? 's' : ''} sélectionné{selectedCount > 1 ? 's' : ''}
                      </span>{' '}
                      (mode sous-groupe privé). Sinon, tous les apprenants inscrits et actifs de
                      cette formation restent autorisés à rejoindre. Les utilisateurs non inscrits
                      sont toujours bloqués.
                    </span>
                  </label>
                </div>

                {/* Room Permissions Grid */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Autorisations de la salle virtuelle
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      {
                        key: 'mic',
                        label: 'Autoriser le microphone',
                        icon: <Mic className="w-3.5 h-3.5 text-[#2563EB]" />,
                        checked: formAllowMic,
                        onChange: (v: boolean) => setFormAllowMic(v),
                      },
                      {
                        key: 'mute',
                        label: 'Couper micro à l’entrée',
                        icon: <MicOff className="w-3.5 h-3.5 text-slate-500" />,
                        checked: formAllowMic ? formMuteOnEntry : true,
                        disabled: !formAllowMic,
                        onChange: (v: boolean) => setFormMuteOnEntry(v),
                      },
                      {
                        key: 'cam',
                        label: 'Autoriser la caméra',
                        icon: <Camera className="w-3.5 h-3.5 text-[#2563EB]" />,
                        checked: formAllowCamera,
                        onChange: (v: boolean) => setFormAllowCamera(v),
                      },
                      {
                        key: 'screen',
                        label: 'Partage d’écran apprenants',
                        icon: <MonitorUp className="w-3.5 h-3.5 text-[#2563EB]" />,
                        checked: formAllowScreenShare,
                        onChange: (v: boolean) => setFormAllowScreenShare(v),
                      },
                      {
                        key: 'chat',
                        label: 'Activer le chat en direct',
                        icon: <MessageSquare className="w-3.5 h-3.5 text-[#2563EB]" />,
                        checked: formChatEnabled,
                        onChange: (v: boolean) => setFormChatEnabled(v),
                      },
                      {
                        key: 'qa',
                        label: 'Activer Questions & Réponses',
                        icon: <HelpCircle className="w-3.5 h-3.5 text-[#2563EB]" />,
                        checked: formQaEnabled,
                        onChange: (v: boolean) => setFormQaEnabled(v),
                      },
                      {
                        key: 'wb',
                        label: 'Activer le tableau blanc',
                        icon: <PenTool className="w-3.5 h-3.5 text-[#2563EB]" />,
                        checked: formWhiteboardEnabled,
                        onChange: (v: boolean) => setFormWhiteboardEnabled(v),
                      },
                      {
                        key: 'lwb',
                        label: 'Tableau blanc collaboratif',
                        icon: <Check className="w-3.5 h-3.5 text-slate-500" />,
                        checked: formWhiteboardEnabled ? formAllowLearnerWhiteboard : false,
                        disabled: !formWhiteboardEnabled,
                        onChange: (v: boolean) => setFormAllowLearnerWhiteboard(v),
                      },
                    ].map((perm) => (
                      <label
                        key={perm.key}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          perm.disabled
                            ? 'bg-slate-50 border-slate-100 opacity-50 cursor-not-allowed'
                            : perm.checked
                              ? 'bg-blue-50/50 border-[#2563EB]/30 text-[#0B1537]'
                              : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 font-medium">
                          {perm.icon}
                          {perm.label}
                        </span>
                        <input
                          type="checkbox"
                          disabled={perm.disabled}
                          checked={perm.checked}
                          onChange={(e) => perm.onChange(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 text-[#2563EB] cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Optional initial document attachment */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-[#0B1537]">
                    Document pédagogique initial (optionnel · 10 Mo max)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      ref={docFileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.ppt,.pptx,.doc,.docx,.txt,.md,.csv"
                      onChange={(e) => setFormDocument(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => docFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 h-9 px-3.5 rounded-xl border border-dashed border-slate-300 hover:border-[#2563EB] text-xs font-semibold text-slate-700 hover:text-[#2563EB] bg-slate-50 cursor-pointer transition-colors"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      {formDocument ? 'Changer le fichier' : 'Joindre un support (PDF, image, doc)'}
                    </button>
                    {formDocument && (
                      <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                        <span className="truncate max-w-[200px] font-medium">
                          {formDocument.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormDocument(null)}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="Retirer le document"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer buttons */}
                <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setLaunchModalOpen(false)}
                    className="h-10 px-4 text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`inline-flex items-center justify-center gap-2 h-10 px-5 text-xs font-bold text-white rounded-xl cursor-pointer disabled:opacity-55 transition-colors ${
                      launchMode === 'immediate'
                        ? 'bg-[#2563EB] hover:bg-[#1D4ED8] shadow-sm'
                        : 'bg-[#0B1537] hover:bg-[#102A56]'
                    }`}
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        Création en cours...
                      </>
                    ) : launchMode === 'immediate' ? (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Lancer et ouvrir la salle
                      </>
                    ) : (
                      <>
                        <Calendar className="w-3.5 h-3.5" />
                        Confirmer la programmation
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
