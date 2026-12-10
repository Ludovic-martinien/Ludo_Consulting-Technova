import { useEffect, useState } from 'react';
import { sanitizeHref } from '../lib/format';

interface MediaFrameProps {
  src?: string | null;
  alt: string;
  fallbackLabel?: string;
  className?: string;
  imgClassName?: string;
  aspectClass?: string;
}

export function MediaFrame({
  src,
  alt,
  fallbackLabel,
  className = '',
  imgClassName = '',
  aspectClass = 'aspect-[4/3]',
}: MediaFrameProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeHref(src);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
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

  return (
    <div className={`relative overflow-hidden bg-slate-200 ${aspectClass} ${className}`}>
      <img
        src={safeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover object-[center_20%] ${imgClassName}`}
      />
    </div>
  );
}
