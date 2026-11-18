import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { firebaseConfig, RECAPTCHA_SITE_KEY } from './config';

export const app = initializeApp(firebaseConfig);

// Local dev uses an App Check debug token from .env.local (gitignored), registered in the Firebase console.
// Without one, the SDK generates a token and prints it to the browser console for you to register.
if (import.meta.env.DEV) (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
// shortcut: without a site key App Check only works with the debug token, so set it before deploying.
initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY || 'missing-site-key'),
  isTokenAutoRefreshEnabled: true,
});
