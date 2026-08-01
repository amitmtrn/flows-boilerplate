import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Rename `appId` and `appName` before running `npx cap add android|ios` — the id is baked into
 * the generated native projects and changing it afterwards means regenerating them.
 */
const config: CapacitorConfig = {
  appId: 'com.example.app',
  appName: 'App',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: true,
      backgroundColor: '#ffffff',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'default',
      overlaysWebView: false,
    },
    FirebaseAuthentication: {
      // Native sign-in is handled by the Capacitor plugin so the web SDK never sees a popup.
      skipNativeAuth: false,
      providers: ['google.com'],
    },
  },
  android: {
    allowMixedContent: true,
  },
  ios: {
    contentInset: 'never',
    scrollEnabled: true,
  },
};

export default config;
