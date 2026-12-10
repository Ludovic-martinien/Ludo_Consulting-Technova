import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { SECTION_IMAGES } from '../config/imageAssets';
import { sanitizeHref } from '../lib/format';

interface MediaFrameProps {
  src?: string | null;
  alt: string;
  fallbackLabel?: string;
  className?: string;
  imgClassName?: string;
  aspectClass?: string;
  width?: number;
  height?: number;
  priority?: boolean;
  hoverZoom?: boolean;
}

export function MediaFrame({
  src,
  alt,
  fallbackLabel,
  className = '',
  imgClassName = '',
  aspectClass = 'aspect-[4/3]',
  width,
  height,
  priority = false,
  hoverZoom = false,
}: MediaFrameProps) {
  const prefersReducedMotion = useReducedMotion();
  const safeSrc = sanitizeHref(src);
  const [fallbackLevel, setFallbackLevel] = useState<0 | 1 | 2>(safeSrc ? 0 : 1);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFallbackLevel(safeSrc ? 0 : 1);
    setLoaded(false);
  }, [safeSrc]);

  const inferredWidth = width ?? (aspectClass.includes('16/9') || aspectClass.includes('16/10') ? 1280 : 1200);
  const inferredHeight = height ?? (aspectClass.includes('16/9') || aspectClass.includes('16/10') ? 714 : 896);

  if (fallbackLevel >= 2) {
    return (
      <div
        className={`relative overflow-hidden bg-gradient-to-br from-[#0B132B] via-[#131E3E] to-[#1D2D5A] flex items-center justify-center p-6 ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <svg
          className="absolute inset-0 w-full h-full opacity-15"
          viewBox="0 0 400 300"
          fill="none"
          aria-hidden="true"
        >
          <path d="M0 75H400M0 150H400M0 225H400M100 0V300M200 0V300M300 0V300" stroke="#C5A059" strokeWidth="0.75" />
          <rect x="130" y="90" width="140" height="120" stroke="#3B82F6" strokeWidth="1" />
        </svg>
        <div className="relative text-center max-w-[240px]">
          <div className="w-8 h-[1px] bg-[#C5A059] mx-auto mb-3" />
          <p className="text-xs font-medium tracking-wide text-slate-200 leading-relaxed">
            {fallbackLabel || alt}
          </p>
        </div>
      </div>
    );
  }

  const activeSrc = fallbackLevel === 0 && safeSrc ? safeSrc : SECTION_IMAGES.fallback.src;

  const zoomClass =
    hoverZoom && !prefersReducedMotion
      ? 'transition-transform duration-300 ease-out will-change-transform hover:scale-[1.03]'
      : '';

  const fadeClass =
    prefersReducedMotion || priority
      ? 'opacity-100'
      : loaded
        ? 'opacity-100 transition-opacity duration-300 ease-out'
        : 'opacity-0';

  return (
    <div className={`relative overflow-hidden bg-[#0B132B]/10 ${aspectClass} ${className}`}>
      <img
        src={activeSrc}
        alt={alt}
        width={inferredWidth}
        height={inferredHeight}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => {
          setFallbackLevel((prev) => (prev === 0 ? 1 : 2));
        }}
        className={`w-full h-full object-cover object-[center_20%] ${fadeClass} ${zoomClass} ${imgClassName}`}
      />
    </div>
  );
}
