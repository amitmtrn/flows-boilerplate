/**
 * Environment-derived application configuration.
 *
 * `VITE_API_BASE_URL` wins when set. Otherwise the base URL is derived from where the app is
 * running, because the same bundle serves three very different contexts:
 *   • web dev      → the server on another port
 *   • web prod     → same origin (the client is built into server/static)
 *   • native       → an absolute https host, since localhost means the device itself
 */

/** True when running inside a Capacitor native shell (or a mobile-flagged build). */
export function isMobile(): boolean {
  if (import.meta.env.VITE_IS_MOBILE === 'true') return true;

  if (typeof window !== 'undefined') {
    const capacitor = (window as { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor;
    if (capacitor?.isNativePlatform()) return true;
  }

  return false;
}

/** The native platform, when running natively. */
export function getNativePlatform(): 'ios' | 'android' | 'web' {
  if (typeof window === 'undefined') return 'web';
  const capacitor = (window as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  return (capacitor?.getPlatform?.() as 'ios' | 'android' | 'web') ?? 'web';
}

/**
 * Absolute (native) or origin-relative (web) base URL for the API.
 *
 * Native builds MUST use an absolute host — replace these with your deployed URLs.
 */
export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (configured) return configured.replace(/\/$/, '');

  if (isMobile()) {
    const env = import.meta.env.VITE_ENV;
    return env === 'prod' || env === 'production'
      ? 'https://api.example.com/api'
      : 'https://api-dev.example.com/api';
  }

  if (typeof window === 'undefined') return 'http://localhost:3000/api';

  // Vite dev server runs on :8080 while the API runs on :3000.
  if (import.meta.env.DEV) return 'http://localhost:3000/api';

  // Production web: the client is served by the API server, so stay on this origin.
  return `${window.location.origin}/api`;
}

export const config = {
  apiBaseUrl: getApiBaseUrl(),
  isMobile: isMobile(),
  isDev: import.meta.env.DEV,
} as const;

export const SUPPORTED_LANGUAGES = ['en', 'he'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const RTL_LANGUAGES: string[] = ['he', 'ar', 'fa', 'ur'];
