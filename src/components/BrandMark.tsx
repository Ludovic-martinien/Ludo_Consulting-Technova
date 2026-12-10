import { useEffect, useState } from 'react';
import { sanitizeHref } from '../lib/format';

interface BrandMarkProps {
  logoUrl?: string | null;
  inverted?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  showTechova?: boolean;
}

/**
 * Official LUDO_CONSULTING logo mark extracted from the project's brand asset,
 * with live override support when a custom logoUrl is set in Admin Settings.
 */
export function BrandMark({
  logoUrl,
  inverted = false,
  onClick,
  size = 'md',
  showTechova = false,
}: BrandMarkProps) {
  const [imgError, setImgError] = useState(false);
  const customLogo = sanitizeHref(logoUrl);
  const defaultLogo = inverted ? '/assets/ludo-emblem-dark.png' : '/assets/ludo-emblem-light.png';

  useEffect(() => {
    setImgError(false);
  }, [customLogo]);

  const activeSrc = customLogo && !imgError ? customLogo : defaultLogo;

  const imgHeightClass =
    size === 'lg'
      ? 'h-11 sm:h-12'
      : size === 'sm'
        ? 'h-7'
        : 'h-8 sm:h-9';

  const textSizeClass =
    size === 'lg'
      ? 'text-lg sm:text-[19px]'
      : size === 'sm'
        ? 'text-sm'
        : 'text-base sm:text-[17px]';

  return (
    <a
      href="/"
      onClick={(e) => {
        if (onClick) {
          e.preventDefault();
          onClick();
        }
      }}
      className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded-sm"
      title="LUDO_CONSULTING-TECHNOVA"
    >
      <img
        src={activeSrc}
        alt="Logo officiel LUDO_CONSULTING-TECHNOVA"
        referrerPolicy="no-referrer"
        onError={() => {
          if (customLogo && !imgError) setImgError(true);
        }}
        className={`${imgHeightClass} w-auto max-w-[120px] object-contain transition-transform duration-200 group-hover:scale-[1.03]`}
      />
      <span
        aria-hidden="true"
        className={`h-6 w-px shrink-0 ${
          inverted
            ? 'bg-gradient-to-b from-transparent via-[#C5A059]/75 to-transparent'
            : 'bg-gradient-to-b from-transparent via-[#C5A059]/80 to-transparent'
        }`}
      />
      <span className="inline-flex flex-col leading-none">
        <span
          className={`font-display ${textSizeClass} font-bold tracking-tight whitespace-nowrap ${
            inverted ? 'text-white' : 'text-[#0B132B]'
          }`}
        >
          Ludo_Consulting
          <sup className="ml-0.5 text-[9px] font-semibold opacity-75">®</sup>
        </span>
        {showTechova && (
          <span className="mt-1 text-[10px] font-mono font-semibold uppercase tracking-[0.22em] text-[#C5A059]">
            TECHNOVA
          </span>
        )}
      </span>
    </a>
  );
}
