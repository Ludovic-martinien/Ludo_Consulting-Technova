import { useEffect, useState } from 'react';
import { SECTION_IMAGES } from '../config/imageAssets';
import { sanitizeHref } from '../lib/format';

interface BrandMarkProps {
  logoUrl?: string | null;
  inverted?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  showTechova?: boolean;
}

/**
 * Official LUDO_CONSULTING logo mark served locally from public/images/branding/
 * for zero backend dependency, with optional override support if configured.
 */
export function BrandMark({
  logoUrl,
  inverted = false,
  onClick,
  size = 'md',
  showTechova = false,
}: BrandMarkProps) {
  const [fallbackStep, setFallbackStep] = useState<0 | 1 | 2>(0);
  const customLogo = sanitizeHref(logoUrl);
  const localWebp = inverted ? SECTION_IMAGES.brandingDark.src : SECTION_IMAGES.brandingLight.src;
  const localPng = inverted
    ? '/images/branding/ludo-emblem-dark.png'
    : '/images/branding/ludo-emblem-light.png';

  useEffect(() => {
    setFallbackStep(0);
  }, [customLogo, inverted]);

  const activeSrc =
    fallbackStep === 0
      ? customLogo || localWebp
      : fallbackStep === 1
        ? customLogo
          ? localWebp
          : localPng
        : localPng;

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
        width={257}
        height={200}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          setFallbackStep((prev) => (prev < 2 ? ((prev + 1) as 1 | 2) : prev));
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
