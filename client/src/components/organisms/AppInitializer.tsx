import { useEffect, type ReactNode } from 'react';
import { isMobile } from '@/lib/config';

/**
 * Organism: one-time native/platform setup.
 *
 * Capacitor plugins are imported dynamically so a plain web build never pulls the native shims
 * into its bundle, and every call is individually guarded — a missing plugin must degrade, not
 * take the app down at boot.
 */
export function AppInitializer({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (!isMobile()) return;

    const initialize = async () => {
      try {
        const { StatusBar, Style } = await import('@capacitor/status-bar');
        await StatusBar.setStyle({ style: Style.Default });
      } catch {
        /* plugin unavailable — non-fatal */
      }

      try {
        const { SplashScreen } = await import('@capacitor/splash-screen');
        await SplashScreen.hide();
      } catch {
        /* plugin unavailable — non-fatal */
      }
    };

    initialize();
  }, []);

  return <>{children}</>;
}
