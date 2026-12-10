import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Calendar, Users } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { MediaFrame } from '../components/MediaFrame';
import { pickAssetAlt, resolveCourseImage } from '../config/imageAssets';
import {
  CatalogErrorBanner,
  classifyCatalogNetworkError,
  classifyCatalogResponseError,
} from '../components/CatalogErrorBanner';
import { formatDate, formatXaf } from '../lib/format';
import { resolveApiUrl } from '../lib/apiUrl';
import { pickLang } from '../lib/i18n';
import type { Course } from '../types/platform';

export function AcademyPage() {
  const { navigate, lang, t } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'coming_soon'>('all');
  const mountedRef = useRef(true);
  const langRef = useRef(lang);
  langRef.current = lang;

  const loadCourses = useCallback(async (isRetry = false) => {
    if (isRetry) {
      setRetrying(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(resolveApiUrl('/api/public/courses'));
      if (!res.ok) {
        const message = await classifyCatalogResponseError(
          res,
          langRef.current,
          'Impossible de charger le catalogue des formations.',
          'Unable to load the courses catalog.',
        );
        if (mountedRef.current) setError(message);
        return;
      }
      const data = (await res.json()) as Course[];
      if (mountedRef.current) {
        setCourses(data);
        setError(null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(
          classifyCatalogNetworkError(
            err,
            langRef.current,
            'Impossible de charger le catalogue des formations.',
            'Unable to load the courses catalog.',
          ),
        );
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRetrying(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadCourses(false);
    return () => {
      mountedRef.current = false;
    };
  }, [loadCourses]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return courses;
    return courses.filter((c) => c.status === statusFilter);
  }, [courses, statusFilter]);

  const allSessions = useMemo(
    () =>
      courses.flatMap((c) =>
        (c.sessions || []).map((s) => ({
          ...s,
          courseTitle: pickLang(lang, c.title, c.titleEn),
          courseSlug: c.slug,
          coursePrice: c.price,
        }))
      ),
    [courses, lang]
  );

  return (
    <div className="bg-[#F8FAFC] pb-20">
      {/* Page banner */}
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-18">
          <p className="text-xs font-medium text-[#C5A059] tracking-wide mb-3">
            01. Ludo Academy · {lang === 'fr' ? 'Formation professionnelle en ligne' : 'Online professional academy'}
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight max-w-3xl">
            {lang === 'fr'
              ? 'Développez des compétences numériques concrètes et actuelles'
              : 'Build practical, modern digital and AI capabilities'}
          </h1>
          <p className="mt-4 text-base text-slate-300 max-w-2xl leading-relaxed">
            {lang === 'fr'
              ? 'Sessions en direct, ateliers guidés, ressources pédagogiques téléchargeables et suivi de progression. Les dates et tarifs sont configurables depuis le tableau de bord administrateur.'
              : 'Live cohorts, guided workshops, downloadable resources, and progress tracking. Dates and tariffs are configurable by the administrator.'}
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 space-y-16">
        {/* Interactive Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg self-start" role="tablist">
            {[
              { key: 'all', fr: 'Toutes les formations', en: 'All courses' },
              { key: 'published', fr: 'Inscriptions ouvertes', en: 'Open now' },
              { key: 'coming_soon', fr: 'Catalogue évolutif', en: 'Upcoming tracks' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.key}
                onClick={() => setStatusFilter(tab.key as typeof statusFilter)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-white text-[#0B132B] shadow-sm'
                    : 'text-slate-600 hover:text-[#0B132B]'
                }`}
              >
                {lang === 'fr' ? tab.fr : tab.en}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            {filtered.length} {lang === 'fr' ? 'formation(s) affichée(s)' : 'course(s) shown'} · {t.configurableDate}
          </p>
        </div>

        {error && (
          <CatalogErrorBanner
            message={error}
            lang={lang}
            retrying={retrying}
            hasExistingData={courses.length > 0}
            onRetry={() => void loadCourses(true)}
          />
        )}

        {/* Courses Grid */}
        {loading && courses.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-96 bg-slate-200/70 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          error && courses.length === 0 ? null : (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {lang === 'fr'
                  ? 'Aucune formation ne correspond à ce filtre.'
                  : 'No courses match this filter.'}
              </p>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="text-sm font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                {lang === 'fr' ? 'Afficher tout le catalogue' : 'Show all courses'}
              </button>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((course, idx) => {
              const isFlagship = course.featured;
              const nextSession = course.sessions?.[0];
              const coverMeta = resolveCourseImage(course);
              return (
                <motion.article
                  key={course.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.32, delay: Math.min(idx, 5) * 0.05, ease: 'easeOut' }}
                  className={`bg-white border rounded-xl overflow-hidden flex flex-col justify-between transition-shadow duration-200 hover:shadow-md ${
                    isFlagship ? 'md:col-span-2 lg:col-span-2 border-[#0B132B]/25' : 'border-slate-200'
                  }`}
                >
                  <div className={isFlagship ? 'grid grid-cols-1 md:grid-cols-12 h-full' : ''}>
                    <div className={isFlagship ? 'md:col-span-5' : ''}>
                      <a
                        href={`/academy/${course.slug}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`/academy/${course.slug}`);
                        }}
                        className="block h-full"
                      >
                        <MediaFrame
                          src={coverMeta.src}
                          alt={pickAssetAlt(coverMeta, lang, pickLang(lang, course.title, course.titleEn))}
                          width={coverMeta.width}
                          height={coverMeta.height}
                          priority={idx === 0}
                          hoverZoom
                          aspectClass={isFlagship ? 'aspect-[4/3] md:aspect-auto md:h-full' : 'aspect-[4/3]'}
                        />
                      </a>
                    </div>
                    <div className={`${isFlagship ? 'md:col-span-7 p-7' : 'p-6'} flex flex-col justify-between gap-5`}>
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className={course.status === 'published' ? 'text-[#2563EB] font-semibold' : 'text-[#A9833C] font-medium'}>
                            {course.status === 'published'
                              ? lang === 'fr'
                                ? 'Inscriptions ouvertes'
                                : 'Open'
                              : lang === 'fr'
                                ? 'Prochainement'
                                : 'Coming soon'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{course.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{course.level}</span>
                        </div>

                        <h2 className={`${isFlagship ? 'text-2xl' : 'text-lg'} font-bold text-[#0B132B] leading-snug`}>
                          <a
                            href={`/academy/${course.slug}`}
                            onClick={(e) => {
                              e.preventDefault();
                              navigate(`/academy/${course.slug}`);
                            }}
                            className="hover:text-[#2563EB] transition-colors"
                          >
                            {pickLang(lang, course.title, course.titleEn)}
                          </a>
                        </h2>

                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                          {pickLang(lang, course.description, course.descriptionEn)}
                        </p>

                        <p className="text-xs text-slate-500">
                          {course.duration}
                          {nextSession
                            ? ` · ${nextSession.seatsRemaining ?? nextSession.capacity} ${lang === 'fr' ? 'places' : 'seats'}`
                            : ''}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                        <span className="text-sm font-mono font-semibold tabular-nums text-[#0B132B]">
                          {formatXaf(course.price, lang)}
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate(`/academy/${course.slug}`)}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap cursor-pointer"
                        >
                          {t.viewDetails}
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}

        {/* Session Calendar Table */}
        <section className="space-y-5">
          <div>
            <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-1">
              {lang === 'fr' ? 'Calendrier configurable' : 'Configurable schedule'}
            </p>
            <h2 className="text-2xl font-bold text-[#0B132B]">
              {lang === 'fr' ? 'Sessions et cohortes planifiées' : 'Planned sessions & cohorts'}
            </h2>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            {allSessions.length === 0 ? (
              <div className="p-8 text-sm text-slate-500 text-center">
                {lang === 'fr'
                  ? 'Aucune session publiée pour le moment. Les dates sont ajoutées depuis le tableau de bord administrateur.'
                  : 'No published sessions yet. Dates are configured from the Admin Dashboard.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-[#F8FAFC]">
                    <th className="py-3.5 px-5">{lang === 'fr' ? 'Formation' : 'Course'}</th>
                    <th className="py-3.5 px-5">{lang === 'fr' ? 'Session' : 'Session'}</th>
                    <th className="py-3.5 px-5">{lang === 'fr' ? 'Période' : 'Dates'}</th>
                    <th className="py-3.5 px-5 text-right">{lang === 'fr' ? 'Places restantes' : 'Seats left'}</th>
                    <th className="py-3.5 px-5 text-right">{lang === 'fr' ? 'Action' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {allSessions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-4 px-5 font-medium text-[#0B132B]">{s.courseTitle}</td>
                      <td className="py-4 px-5 text-slate-600">
                        <div>{s.title}</div>
                        {s.scheduleNote && <div className="text-xs text-slate-500 mt-0.5">{s.scheduleNote}</div>}
                      </td>
                      <td className="py-4 px-5 text-slate-600 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <Calendar className="w-3.5 h-3.5 text-[#A9833C]" />
                          {s.startDate
                            ? `${formatDate(s.startDate, lang)}${s.endDate ? ` — ${formatDate(s.endDate, lang)}` : ''}`
                            : lang === 'fr'
                              ? 'À définir (admin)'
                              : 'TBD (admin)'}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-right font-mono text-xs tabular-nums text-[#0B132B]">
                        <span className="inline-flex items-center gap-1 justify-end">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {s.seatsRemaining ?? s.capacity} / {s.capacity}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/academy/${s.courseSlug}`)}
                          className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap cursor-pointer"
                        >
                          {lang === 'fr' ? 'S’inscrire' : 'Enroll'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
