import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android shell loads the hosted Next.js application, so the web app and
 * the Play Store app share the exact same accounts, wallets and transactions.
 *
 * Point CAPACITOR_SERVER_URL at your production domain before building a
 * release. During local device testing use your machine's LAN address, e.g.
 * CAPACITOR_SERVER_URL=http://192.168.1.20:3000 npx cap sync android
 */
const serverUrl = process.env.CAPACITOR_SERVER_URL ?? 'https://tekb.ng';

const config: CapacitorConfig = {
  appId: 'ng.tekb.app',
  appName: 'TekB',
  webDir: 'public',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: process.env.NODE_ENV !== 'production',
  },
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    androidScheme: 'https',
    allowNavigation: [new URL(serverUrl).host],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#0F766E',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
  },
};

export default config;
