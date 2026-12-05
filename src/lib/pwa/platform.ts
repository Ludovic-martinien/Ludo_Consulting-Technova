export type PwaPlatformOS = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'other';
export type PwaBrowserName =
  | 'chrome'
  | 'edge'
  | 'safari'
  | 'firefox'
  | 'samsung'
  | 'opera'
  | 'other';

export interface PwaEnvironmentInfo {
  os: PwaPlatformOS;
  browser: PwaBrowserName;
  isIOS: boolean;
  isIOSSafari: boolean;
  isIOSOtherBrowser: boolean;
  isAndroid: boolean;
  isWindows: boolean;
  isMacOS: boolean;
  isMobileOrTablet: boolean;
  isInAppWebView: boolean;
  isStandalone: boolean;
  supportsServiceWorker: boolean;
  /** True for browsers that can display either native beforeinstallprompt OR iOS Add to Home Screen */
  isPlatformInstallSupported: boolean;
  platformLabel: string;
  browserLabel: string;
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.matchMedia('(display-mode: window-controls-overlay)').matches) return true;
    if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
    if ((window.navigator as unknown as { standalone?: boolean }).standalone === true) return true;
    if (document.referrer.startsWith('android-app://')) return true;
  } catch {
    // ignore
  }
  return false;
}

export function detectPwaEnvironment(): PwaEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      os: 'other',
      browser: 'other',
      isIOS: false,
      isIOSSafari: false,
      isIOSOtherBrowser: false,
      isAndroid: false,
      isWindows: false,
      isMacOS: false,
      isMobileOrTablet: false,
      isInAppWebView: false,
      isStandalone: false,
      supportsServiceWorker: false,
      isPlatformInstallSupported: false,
      platformLabel: 'Navigateur web',
      browserLabel: 'Inconnu',
    };
  }

  const ua = navigator.userAgent || '';
  const uaLow = ua.toLowerCase();

  // Detect iOS including iPadOS 13+ reporting as MacIntel with touch points
  const isIPadOS =
    /macintosh/.test(uaLow) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(uaLow) || isIPadOS;
  const isAndroid = /android/.test(uaLow);
  const isWindows = /windows|win32|win64/.test(uaLow);
  const isMacOS = !isIOS && /macintosh|mac os x/.test(uaLow);
  const isLinux = !isAndroid && /linux/.test(uaLow);

  const os: PwaPlatformOS = isIOS
    ? 'ios'
    : isAndroid
      ? 'android'
      : isWindows
        ? 'windows'
        : isMacOS
          ? 'macos'
          : isLinux
            ? 'linux'
            : 'other';

  // Detect in-app webviews (Facebook, Instagram, WhatsApp, TikTok, LinkedIn, etc.) where installation is blocked
  const isInAppWebView =
    /fban|fbav|instagram|whatsapp|linkedinapp|line\/|micromessenger|tiktok|snapchat|wv\)/.test(
      uaLow
    );

  // Detect browser
  let browser: PwaBrowserName = 'other';
  if (/edg\/|edga\/|edgios\//.test(uaLow)) {
    browser = 'edge';
  } else if (/samsungbrowser/.test(uaLow)) {
    browser = 'samsung';
  } else if (/opr\/|opera|opt\//.test(uaLow)) {
    browser = 'opera';
  } else if (/firefox|fxios/.test(uaLow)) {
    browser = 'firefox';
  } else if (/chrome|crios|chromium/.test(uaLow)) {
    browser = 'chrome';
  } else if (/safari/.test(uaLow) && !/chrome|crios|android/.test(uaLow)) {
    browser = 'safari';
  }

  const isIOSSafari = isIOS && browser === 'safari' && !isInAppWebView;
  const isIOSOtherBrowser = isIOS && browser !== 'safari' && !isInAppWebView;
  const isMobileOrTablet = isIOS || isAndroid || /mobile|tablet/.test(uaLow);
  const supportsServiceWorker = 'serviceWorker' in navigator && window.isSecureContext;
  const isStandalone = isRunningStandalone();

  // Browsers known to support PWA installation cleanly:
  // - Chromium browsers (Chrome, Edge, Samsung Internet, Opera) on Android / Windows / macOS / Linux
  // - Safari on iOS / iPadOS (manual Share -> Add to Home Screen)
  // - Safari on macOS Sonoma+ (File -> Add to Dock) — note: no programmatic button on macOS Safari
  // - Firefox Android supports manual install menu; Firefox Desktop does NOT support PWA installation
  const isChromiumInstallable =
    (browser === 'chrome' || browser === 'edge' || browser === 'samsung' || browser === 'opera') &&
    !isIOS &&
    !isInAppWebView;
  const isPlatformInstallSupported =
    !isInAppWebView && (isChromiumInstallable || isIOSSafari);

  const platformLabel =
    os === 'ios'
      ? isIPadOS || /ipad/.test(uaLow)
        ? 'iPadOS'
        : 'iOS (iPhone)'
      : os === 'android'
        ? 'Android'
        : os === 'windows'
          ? 'Windows'
          : os === 'macos'
            ? 'macOS'
            : os === 'linux'
              ? 'Linux'
              : 'Autre appareil';

  const browserLabel =
    browser === 'chrome'
      ? 'Google Chrome'
      : browser === 'edge'
        ? 'Microsoft Edge'
        : browser === 'safari'
          ? 'Safari'
          : browser === 'firefox'
            ? 'Mozilla Firefox'
            : browser === 'samsung'
              ? 'Samsung Internet'
              : browser === 'opera'
                ? 'Opera'
                : 'Navigateur standard';

  return {
    os,
    browser,
    isIOS,
    isIOSSafari,
    isIOSOtherBrowser,
    isAndroid,
    isWindows,
    isMacOS,
    isMobileOrTablet,
    isInAppWebView,
    isStandalone,
    supportsServiceWorker,
    isPlatformInstallSupported,
    platformLabel,
    browserLabel,
  };
}
