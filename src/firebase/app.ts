import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { firebaseConfig, isConfigured, RECAPTCHA_SITE_KEY } from './config';

export const app = initializeApp(firebaseConfig);

if (isConfigured) {
  // On localhost the SDK prints a debug token to the console; register it in the Firebase console. Never commit it.
  if (import.meta.env.DEV) (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY || 'debug-only'),
    isTokenAutoRefreshEnabled: true,
  });
}
