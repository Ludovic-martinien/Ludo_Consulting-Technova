import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { resolveCourseImage, resolveProductImage } from '../../config/imageAssets';
import { formatDate, formatXaf } from '../../lib/format';
import { PRODUCT_CATEGORIES, SERVICE_CATEGORIES } from '../../lib/i18n';
import type { Course, Product, ServiceItem } from '../../types/platform';

interface CoursesPanelProps {
  courses: Course[];
  storageFiles: string[];
  apiFetch: <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<T>;
  onRefresh: () => Promise<void>;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AdminCoursesPanel({
  courses,
  storageFiles,
  apiFetch,
  onRefresh,
  showToast,
}: CoursesPanelProps) {
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Intelligence Artificielle');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState('Débutant à intermédiaire');
  const [duration, setDuration] = useState('4 semaines');
  const [priceStr, setPriceStr] = useState('');
  const [status, setStatus] = useState<'published' | 'coming_soon' | 'draft'>('published');

  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(courses[0]?.id ?? null);
  const [sessTitle, setSessTitle] = useState('');
  const [sessStart, setSessStart] = useState('');
  const [sessEnd, setSessEnd] = useState('');
  const [sessCap, setSessCap] = useState('20');

  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonPreview, setLessonPreview] = useState(false);

  const [resTitle, setResTitle] = useState('');
  const [resFile, setResFile] = useState(storageFiles[0] || '');

  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) || courses[0] || null;

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const price = priceStr.trim() === '' ? null : Number(priceStr);
      await apiFetch('/api/admin/courses', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          title,
          category,
          description,
          level,
          duration,
          price: Number.isNaN(price) ? null : price,
          status,
          coverImage: resolveCourseImage({ title, category }).src,
        }),
      });
      setTitle('');
      setDescription('');
      setPriceStr('');
      setShowNew(false);
      showToast('Formation créée avec succès.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur création formation.', 'error');
    }
  };

  const handleSavePrice = async (course: Course) => {
    const raw = priceDrafts[course.id];
    const nextPrice = raw === undefined || raw.trim() === '' ? null : Math.max(0, Math.round(Number(raw)));
    try {
      await apiFetch(`/api/admin/courses/${course.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ price: Number.isNaN(nextPrice as number) ? null : nextPrice }),
      });
      showToast('Tarif mis à jour.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur tarif.', 'error');
    }
  };

  const handleStatusChange = async (courseId: number, nextStatus: string) => {
    try {
      await apiFetch(`/api/admin/courses/${courseId}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast('Statut de formation mis à jour.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur statut.', 'error');
    }
  };

  const handleDeleteCourse = async (courseId: number) => {
    try {
      await apiFetch(`/api/admin/courses/${courseId}`, { method: 'DELETE', requireAuth: true });
      showToast('Formation supprimée.', 'info');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
    }
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    try {
      await apiFetch('/api/admin/sessions', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          courseId: selectedCourse.id,
          title: sessTitle,
          startDate: sessStart || null,
          endDate: sessEnd || null,
          capacity: Math.max(1, Number(sessCap) || 20),
          status: 'open',
        }),
      });
      setSessTitle('');
      setSessStart('');
      setSessEnd('');
      showToast('Session ajoutée.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur session.', 'error');
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    try {
      await apiFetch('/api/admin/lessons', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          courseId: selectedCourse.id,
          title: lessonTitle,
          content: lessonContent,
          position: (selectedCourse.lessons?.length || 0) + 1,
          isPreview: lessonPreview,
          durationMinutes: 40,
        }),
      });
      setLessonTitle('');
      setLessonContent('');
      setLessonPreview(false);
      showToast('Leçon ajoutée.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur leçon.', 'error');
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    try {
      const chosenFile = resFile || storageFiles[0];
      if (!chosenFile) {
        showToast('Aucun fichier disponible dans private_storage/.', 'error');
        return;
      }
      await apiFetch('/api/admin/resources', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          courseId: selectedCourse.id,
          title: resTitle,
          filePath: chosenFile,
          fileType: chosenFile.split('.').pop()?.toUpperCase() || 'FILE',
          visibility: 'enrolled',
        }),
      });
      setResTitle('');
      showToast('Ressource pédagogique liée.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur ressource.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B132B]">Formations, sessions &amp; ressources</h2>
          <p className="text-xs text-slate-500">
            Modifiez librement les prix en FCFA (laissez vide pour « sur demande »), les statuts et le calendrier.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nouvelle formation
        </button>
      </div>

      {showNew && (
        <form
          onSubmit={handleCreateCourse}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-[#0B132B]">Ajouter une formation</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              required
              placeholder="Titre de la formation *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Catégorie *"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Niveau (ex. Débutant)"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Durée (ex. 4 semaines)"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={0}
              placeholder="Prix FCFA (vide = configurable)"
              value={priceStr}
              onChange={(e) => setPriceStr(e.target.value)}
              className="h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="published">Publiée (inscriptions ouvertes)</option>
              <option value="coming_soon">Prochainement</option>
              <option value="draft">Brouillon</option>
            </select>
          </div>
          <textarea
            required
            minLength={10}
            rows={3}
            placeholder="Description pédagogique *"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="h-9 px-4 text-xs text-slate-600 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
            >
              Créer la formation
            </button>
          </div>
        </form>
      )}

      {/* Courses table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-500">
              <th className="py-3 px-4">Formation</th>
              <th className="py-3 px-4">Statut</th>
              <th className="py-3 px-4">Tarif (FCFA)</th>
              <th className="py-3 px-4 text-right">Sessions / Leçons</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {courses.map((c) => {
              const draft = priceDrafts[c.id] ?? (c.price !== null ? String(c.price) : '');
              return (
                <tr
                  key={c.id}
                  className={selectedCourse?.id === c.id ? 'bg-blue-50/40' : 'hover:bg-slate-50'}
                >
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() => setSelectedCourseId(c.id)}
                      className="text-left font-semibold text-[#0B132B] hover:text-[#2563EB] cursor-pointer"
                    >
                      {c.title}
                    </button>
                    <p className="text-xs text-slate-500">{c.category} · {c.level}</p>
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      value={c.status}
                      onChange={(e) => void handleStatusChange(c.id, e.target.value)}
                      className="h-8 px-2 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="published">published</option>
                      <option value="coming_soon">coming_soon</option>
                      <option value="draft">draft</option>
                      <option value="archived">archived</option>
                    </select>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        placeholder="Sur demande"
                        value={draft}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        className="w-28 h-8 px-2 text-xs font-mono border border-slate-300 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSavePrice(c)}
                        className="h-8 px-2.5 text-xs font-medium text-white bg-[#0B132B] hover:bg-[#2563EB] rounded cursor-pointer"
                      >
                        OK
                      </button>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                    {c.sessions?.length || 0} sess. · {c.lessons?.length || 0} leç.
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => void handleDeleteCourse(c.id)}
                      aria-label={`Supprimer ${c.title}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected course management: Sessions, Lessons, Resources */}
      {selectedCourse && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Sessions */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B132B]">
              Sessions · <span className="font-normal text-slate-600">{selectedCourse.title}</span>
            </h3>
            <ul className="divide-y divide-slate-100 text-xs">
              {(selectedCourse.sessions || []).map((s) => (
                <li key={s.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0B132B]">{s.title}</p>
                    <p className="text-slate-500">
                      {s.startDate ? formatDate(s.startDate, 'fr') : 'Date à définir'} · {s.capacity} places
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/sessions/${s.id}`, { method: 'DELETE', requireAuth: true });
                      await onRefresh();
                    }}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <form onSubmit={handleAddSession} className="space-y-2 pt-3 border-t border-slate-200">
              <input
                type="text"
                required
                placeholder="Nom de la session (ex. Cohorte 2)"
                value={sessTitle}
                onChange={(e) => setSessTitle(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={sessStart}
                  onChange={(e) => setSessStart(e.target.value)}
                  className="h-9 px-2 text-xs border border-slate-300 rounded"
                  aria-label="Date de début"
                />
                <input
                  type="date"
                  value={sessEnd}
                  onChange={(e) => setSessEnd(e.target.value)}
                  className="h-9 px-2 text-xs border border-slate-300 rounded"
                  aria-label="Date de fin"
                />
              </div>
              <input
                type="number"
                min={1}
                placeholder="Places"
                value={sessCap}
                onChange={(e) => setSessCap(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded"
              />
              <button
                type="submit"
                className="w-full h-9 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#2563EB] rounded cursor-pointer"
              >
                Ajouter session
              </button>
            </form>
          </div>

          {/* Lessons */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B132B]">Leçons</h3>
            <ul className="divide-y divide-slate-100 text-xs">
              {(selectedCourse.lessons || []).map((l) => (
                <li key={l.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0B132B]">{l.title}</p>
                    <p className="text-slate-500">{l.isPreview ? 'Aperçu public' : 'Inscrits confirmés'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/lessons/${l.id}`, { method: 'DELETE', requireAuth: true });
                      await onRefresh();
                    }}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <form onSubmit={handleAddLesson} className="space-y-2 pt-3 border-t border-slate-200">
              <input
                type="text"
                required
                placeholder="Titre de la leçon"
                value={lessonTitle}
                onChange={(e) => setLessonTitle(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded"
              />
              <textarea
                rows={3}
                placeholder="Contenu pédagogique..."
                value={lessonContent}
                onChange={(e) => setLessonContent(e.target.value)}
                className="w-full p-2.5 text-xs border border-slate-300 rounded"
              />
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={lessonPreview}
                  onChange={(e) => setLessonPreview(e.target.checked)}
                />
                Aperçu gratuit visible par tous
              </label>
              <button
                type="submit"
                className="w-full h-9 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#2563EB] rounded cursor-pointer"
              >
                Ajouter leçon
              </button>
            </form>
          </div>

          {/* Resources */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B132B]">Ressources privées</h3>
            <ul className="divide-y divide-slate-100 text-xs">
              {(selectedCourse.resources || []).map((r) => (
                <li key={r.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B132B] truncate">{r.title}</p>
                    <p className="text-slate-500 font-mono truncate">{r.filePath}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/resources/${r.id}`, { method: 'DELETE', requireAuth: true });
                      await onRefresh();
                    }}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <form onSubmit={handleAddResource} className="space-y-2 pt-3 border-t border-slate-200">
              <input
                type="text"
                required
                placeholder="Titre de la ressource"
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded"
              />
              <select
                value={resFile}
                onChange={(e) => setResFile(e.target.value)}
                className="w-full h-9 px-2 text-xs font-mono border border-slate-300 rounded bg-white"
              >
                {storageFiles.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full h-9 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#2563EB] rounded cursor-pointer"
              >
                Lier fichier privé
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface ProductsPanelProps {
  products: Product[];
  storageFiles: string[];
  apiFetch: <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<T>;
  onRefresh: () => Promise<void>;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AdminProductsPanel({
  products,
  storageFiles,
  apiFetch,
  onRefresh,
  showToast,
}: ProductsPanelProps) {
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(PRODUCT_CATEGORIES[0]);
  const [price, setPrice] = useState('5000');
  const [fileFormat, setFileFormat] = useState('PDF / MD');
  const [storagePath, setStoragePath] = useState(storageFiles[0] || 'demo-guide-vibe-coding-ia.md');
  const [description, setDescription] = useState('');
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/products', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          title,
          category,
          price: Math.max(0, Math.round(Number(price) || 0)),
          fileFormat,
          storagePath: storagePath || storageFiles[0],
          description,
          imageUrl: resolveProductImage({ title, category }).src,
          status: 'published',
        }),
      });
      setTitle('');
      setDescription('');
      setShowNew(false);
      showToast('Produit numérique ajouté.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur création produit.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B132B]">Produits numériques (FCFA)</h2>
          <p className="text-xs text-slate-500">
            Tous les fichiers sont stockés dans <span className="font-mono">private_storage/</span> et jamais exposés publiquement.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nouveau produit
        </button>
      </div>

      {showNew && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              required
              placeholder="Nom du produit *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              required
              placeholder="Prix en FCFA *"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Format (ex. PDF, XLSX, DOCX)"
              value={fileFormat}
              onChange={(e) => setFileFormat(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={storagePath}
              onChange={(e) => setStoragePath(e.target.value)}
              className="md:col-span-2 h-10 px-3 text-xs font-mono border border-slate-300 rounded-lg bg-white"
            >
              {storageFiles.map((f) => (
                <option key={f} value={f}>
                  private_storage/{f}
                </option>
              ))}
            </select>
          </div>
          <textarea
            required
            minLength={10}
            rows={3}
            placeholder="Description du produit *"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="h-9 px-4 text-xs text-slate-600 cursor-pointer">
              Annuler
            </button>
            <button type="submit" className="h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer">
              Enregistrer
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-500">
              <th className="py-3 px-4">Produit</th>
              <th className="py-3 px-4">Fichier privé</th>
              <th className="py-3 px-4">Prix (FCFA)</th>
              <th className="py-3 px-4">Statut</th>
              <th className="py-3 px-4 text-right">Suppr.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {products.map((p) => {
              const draft = priceDrafts[p.id] ?? String(p.price);
              return (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-[#0B132B]">{p.title}</p>
                    <p className="text-xs text-slate-500">{p.category} · {formatXaf(p.price, 'fr')}</p>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600">{p.storagePath}</td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        value={draft}
                        onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        className="w-24 h-8 px-2 text-xs font-mono border border-slate-300 rounded"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/products/${p.id}`, {
                              method: 'PATCH',
                              requireAuth: true,
                              body: JSON.stringify({ price: Math.max(0, Math.round(Number(draft) || 0)) }),
                            });
                            showToast('Prix mis à jour.', 'success');
                            await onRefresh();
                          } catch (err) {
                            showToast(err instanceof Error ? err.message : 'Erreur.', 'error');
                          }
                        }}
                        className="h-8 px-2.5 text-xs text-white bg-[#0B132B] hover:bg-[#2563EB] rounded cursor-pointer"
                      >
                        OK
                      </button>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      value={p.status}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/products/${p.id}`, {
                          method: 'PATCH',
                          requireAuth: true,
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        showToast('Statut mis à jour.', 'success');
                        await onRefresh();
                      }}
                      className="h-8 px-2 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="published">published</option>
                      <option value="draft">draft</option>
                      <option value="archived">archived</option>
                    </select>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/admin/products/${p.id}`, {
                            method: 'DELETE',
                            requireAuth: true,
                          });
                          showToast('Produit supprimé.', 'info');
                          await onRefresh();
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
                        }
                      }}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ServicesPanelProps {
  services: ServiceItem[];
  apiFetch: <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<T>;
  onRefresh: () => Promise<void>;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AdminServicesPanel({ services, apiFetch, onRefresh, showToast }: ServicesPanelProps) {
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(SERVICE_CATEGORIES[0]);
  const [shortPresentation, setShortPresentation] = useState('');
  const [description, setDescription] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/services', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          title,
          category,
          shortPresentation,
          description,
          position: services.length + 1,
          isActive: true,
        }),
      });
      setTitle('');
      setShortPresentation('');
      setDescription('');
      setShowNew(false);
      showToast('Service ajouté.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-[#0B132B]">Services Ludo Digital Solutions</h2>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Ajouter un service
        </button>
      </div>

      {showNew && (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Titre du service *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {SERVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            required
            minLength={10}
            placeholder="Présentation courte *"
            value={shortPresentation}
            onChange={(e) => setShortPresentation(e.target.value)}
            className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <textarea
            required
            minLength={10}
            rows={3}
            placeholder="Description détaillée *"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <button type="submit" className="h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer">
            Enregistrer
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {services.map((srv) => (
          <div key={srv.id} className="p-4 sm:px-6 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#0B132B]">{srv.title}</p>
              <p className="text-xs text-slate-500">{srv.shortPresentation}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/admin/services/${srv.id}`, {
                    method: 'PATCH',
                    requireAuth: true,
                    body: JSON.stringify({ isActive: !srv.isActive }),
                  });
                  await onRefresh();
                }}
                className={`h-8 px-3 text-xs font-medium rounded border cursor-pointer ${
                  srv.isActive
                    ? 'border-emerald-200 text-emerald-700 bg-emerald-50'
                    : 'border-slate-200 text-slate-500 bg-slate-50'
                }`}
              >
                {srv.isActive ? 'Actif' : 'Masqué'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/admin/services/${srv.id}`, { method: 'DELETE', requireAuth: true });
                  await onRefresh();
                }}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
