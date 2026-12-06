import { useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, Image as ImageIcon, Trash2, UploadCloud, X } from 'lucide-react';
import { auth, resolveApiUrl } from '../../lib/firebase';
import { formatFileSize } from '../../lib/format';
import type { Lang } from '../../types/platform';

export interface SelectedProofFile {
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  sizeBytes: number;
  dataBase64: string;
  previewUrl: string | null;
}

const ALLOWED_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 Mo

interface ProofUploaderProps {
  value: SelectedProofFile | null;
  onChange: (file: SelectedProofFile | null) => void;
  onError: (message: string) => void;
  lang: Lang;
  disabled?: boolean;
  existingFileName?: string | null;
  existingMimeType?: string | null;
  existingSizeBytes?: number | null;
}

export function ProofUploader({
  value,
  onChange,
  onError,
  lang,
  disabled,
  existingFileName,
  existingMimeType,
  existingSizeBytes,
}: ProofUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    return () => {
      if (value?.previewUrl) URL.revokeObjectURL(value.previewUrl);
    };
  }, [value?.previewUrl]);

  const handleFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!ALLOWED_MIMES.has(file.type)) {
      onError(
        lang === 'fr'
          ? 'Format non pris en charge. Utilisez un fichier PNG, JPG, WEBP ou PDF.'
          : 'Unsupported file type. Please upload PNG, JPG, WEBP, or PDF.'
      );
      return;
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      onError(
        lang === 'fr'
          ? 'Le fichier dépasse la limite de 5 Mo.'
          : 'File exceeds the 5 MB size limit.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        onError(lang === 'fr' ? 'Lecture du fichier impossible.' : 'Unable to read file.');
        return;
      }
      if (value?.previewUrl) URL.revokeObjectURL(value.previewUrl);
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      onChange({
        fileName: file.name,
        mimeType: file.type as SelectedProofFile['mimeType'],
        sizeBytes: file.size,
        dataBase64: result,
        previewUrl,
      });
    };
    reader.onerror = () => {
      onError(lang === 'fr' ? 'Erreur lors de la lecture du justificatif.' : 'Failed to read file.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-[#0B1537]">
          {lang === 'fr'
            ? 'Pièce justificative — reçu ou capture d’écran (recommandé)'
            : 'Proof of payment — receipt or screenshot (recommended)'}
        </label>
        <span className="text-[11px] text-slate-400">PNG, JPG, WEBP, PDF · 5 Mo max</span>
      </div>

      {value ? (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[#2563EB]/30 bg-[#EFF6FF]/60">
          <div className="flex items-center gap-3 min-w-0">
            {value.previewUrl ? (
              <img
                src={value.previewUrl}
                alt={value.fileName}
                className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
              />
            ) : (
              <span className="w-12 h-12 rounded-lg bg-white border border-slate-200 inline-flex items-center justify-center text-[#2563EB] shrink-0">
                <FileText className="w-5 h-5" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0B1537] truncate">{value.fileName}</p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                {formatFileSize(value.sizeBytes)} ·{' '}
                {value.mimeType === 'application/pdf' ? 'PDF' : 'Image prête à l’envoi'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (value.previewUrl) URL.revokeObjectURL(value.previewUrl);
              onChange(null);
              if (inputRef.current) inputRef.current.value = '';
            }}
            aria-label={lang === 'fr' ? 'Retirer le fichier' : 'Remove file'}
            className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          onClick={() => !disabled && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (disabled) return;
            handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
            disabled
              ? 'opacity-50 cursor-not-allowed bg-slate-50 border-slate-200'
              : dragging
                ? 'border-[#2563EB] bg-[#EFF6FF] cursor-pointer'
                : 'border-slate-300 bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-[#EFF6FF]/40 cursor-pointer'
          }`}
        >
          <UploadCloud className="w-6 h-6 text-[#2563EB] mx-auto mb-2" />
          <p className="text-xs font-semibold text-[#0B1537]">
            {lang === 'fr'
              ? 'Cliquez ou déposez votre reçu bancaire / capture ici'
              : 'Click or drag & drop your bank receipt / screenshot here'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {existingFileName
              ? lang === 'fr'
                ? `Un fichier est déjà enregistré (${existingFileName}${existingSizeBytes ? ` · ${formatFileSize(existingSizeBytes)}` : ''}). Ajoutez-en un nouveau pour le remplacer.`
                : `Existing file saved (${existingFileName}). Drop a new file to replace it.`
              : existingMimeType
                ? lang === 'fr'
                  ? 'Justificatif déjà joint · déposez un fichier pour le remplacer.'
                  : 'Proof already attached · upload to replace.'
                : lang === 'fr'
                  ? 'Fichier stocké de façon privée et accessible uniquement par vous et la comptabilité.'
                  : 'Stored privately and accessible only by you and our finance team.'}
          </p>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf"
        disabled={disabled}
        onChange={(e) => handleFile(e.target.files?.[0])}
        className="hidden"
      />
    </div>
  );
}

interface AuthenticatedProofActionsProps {
  paymentId: number;
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  lang?: Lang;
  onError?: (msg: string) => void;
  compact?: boolean;
}

export function AuthenticatedProofActions({
  paymentId,
  fileName,
  mimeType,
  sizeBytes,
  lang = 'fr',
  onError,
  compact = false,
}: AuthenticatedProofActionsProps) {
  const [loading, setLoading] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const isImage = Boolean(mimeType && mimeType.startsWith('image/'));

  useEffect(() => {
    return () => {
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const fetchProofBlob = async (inline: boolean): Promise<{ blob: Blob; filename: string }> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Session expirée. Veuillez vous reconnecter.');
    const token = await user.getIdToken();
    const res = await fetch(
      resolveApiUrl(`/api/payments/${paymentId}/proof-file${inline ? '?inline=1' : ''}`),
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (!res.ok) {
      let msg = `Erreur HTTP ${res.status}`;
      try {
        const j = (await res.json()) as { error?: string };
        if (j?.error) msg = j.error;
      } catch {
        // ignore non-json error body
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    return {
      blob,
      filename: fileName || `justificatif-paiement-${paymentId}`,
    };
  };

  const handlePreview = async () => {
    setLoading(true);
    try {
      const { blob } = await fetchProofBlob(true);
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(URL.createObjectURL(blob));
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Impossible d’afficher le justificatif.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    setLoading(true);
    try {
      const { blob, filename } = await fetchProofBlob(false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Téléchargement impossible.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          compact
            ? ''
            : 'p-3 rounded-xl bg-[#F8FAFC] border border-slate-200'
        }`}
      >
        {!compact && (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-white border border-slate-200 inline-flex items-center justify-center text-[#2563EB] shrink-0">
              {isImage ? <ImageIcon className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0B1537] truncate">
                {fileName || (lang === 'fr' ? 'Justificatif joint' : 'Attached proof')}
              </p>
              {sizeBytes ? (
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {formatFileSize(sizeBytes)}
                </p>
              ) : null}
            </div>
          </div>
        )}
        <div className="inline-flex items-center gap-1.5">
          {isImage && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handlePreview()}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-[#2563EB] text-[#0B1537] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>{lang === 'fr' ? 'Aperçu' : 'Preview'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleDownload()}
            className="h-8 px-2.5 rounded-lg bg-[#0B1537] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'fr' ? 'Télécharger' : 'Download'}</span>
          </button>
        </div>
      </div>

      {previewBlobUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'fr' ? 'Aperçu du justificatif' : 'Proof preview'}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              URL.revokeObjectURL(previewBlobUrl);
              setPreviewBlobUrl(null);
            }
          }}
          className="fixed inset-0 z-[70] bg-[#0B1537]/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#0B1537] truncate">
                {fileName || (lang === 'fr' ? 'Justificatif transmis' : 'Uploaded proof')}
              </p>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  className="h-8 px-3 rounded-lg bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {lang === 'fr' ? 'Enregistrer' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewBlobUrl);
                    setPreviewBlobUrl(null);
                  }}
                  aria-label="Fermer"
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-50 max-h-[75vh] overflow-auto flex items-center justify-center">
              <img
                src={previewBlobUrl}
                alt={fileName || 'Justificatif'}
                className="max-w-full max-h-[68vh] object-contain rounded-lg border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
