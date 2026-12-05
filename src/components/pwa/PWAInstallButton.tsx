import { Download, Share } from 'lucide-react';
import { usePwa } from '../../context/PwaContext';

interface PWAInstallButtonProps {
  variant?: 'header' | 'primary' | 'dark' | 'outline' | 'mobile';
  label?: string;
  className?: string;
  onActionComplete?: () => void;
}

/**
 * In-app PWA installation trigger.
 * Strictly follows platform honesty rules:
 * - Returns null when already installed (standalone mode).
 * - Returns null when the browser/platform does NOT support PWA installation
 *   (e.g., Firefox Desktop, in-app social webviews, or Chromium when beforeinstallprompt is unavailable).
 * - Triggers the real native install prompt on Chromium (Android, Windows, Desktop).
 * - Opens the guided iOS Safari modal ("Appuyez sur Partager, puis Sur l'écran d'accueil") on iPhone/iPad Safari.
 */
export function PWAInstallButton({
  variant = 'primary',
  label,
  className = '',
  onActionComplete,
}: PWAInstallButtonProps) {
  const {
    isInstalled,
    canTriggerNativeInstall,
    showIOSInstallGuideOption,
    promptInstall,
    setIosGuideOpen,
  } = usePwa();

  if (isInstalled) return null;
  if (!canTriggerNativeInstall && !showIOSInstallGuideOption) return null;

  const isIOSFlow = !canTriggerNativeInstall && showIOSInstallGuideOption;
  const resolvedLabel =
    label ||
    (variant === 'header'
      ? 'Installer'
      : isIOSFlow
        ? 'Installer sur iPhone / iPad'
        : 'Installer Ludo Academy');

  const handleClick = async () => {
    if (canTriggerNativeInstall) {
      await promptInstall();
    } else if (showIOSInstallGuideOption) {
      setIosGuideOpen(true);
    }
    onActionComplete?.();
  };

  const stylesByVariant: Record<NonNullable<PWAInstallButtonProps['variant']>, string> = {
    header:
      'inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold text-[#0B1537] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#2563EB]/25 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer',
    primary:
      'inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] rounded-xl shadow-[0_8px_20px_rgba(37,99,235,0.28)] transition-all whitespace-nowrap cursor-pointer',
    dark:
      'inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold text-[#0B1537] bg-[#E5C787] hover:bg-[#edd49d] rounded-xl transition-colors whitespace-nowrap cursor-pointer',
    outline:
      'inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold text-[#0B1537] bg-white hover:bg-slate-50 border border-slate-200 hover:border-[#2563EB]/50 rounded-xl transition-colors whitespace-nowrap cursor-pointer',
    mobile:
      'w-full inline-flex items-center justify-center gap-2 h-11 px-4 text-sm font-semibold text-[#0B1537] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#2563EB]/25 rounded-lg transition-colors cursor-pointer',
  };

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      className={`${stylesByVariant[variant]} ${className}`.trim()}
    >
      {isIOSFlow ? (
        <Share className="w-4 h-4 shrink-0 text-current" />
      ) : (
        <Download className="w-4 h-4 shrink-0 text-current" />
      )}
      <span>{resolvedLabel}</span>
    </button>
  );
}
