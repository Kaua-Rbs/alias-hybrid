// Firebase web config. These values are public identifiers, safe to commit: App Check is what protects the API.
// Fill from: firebase apps:sdkconfig web
export const firebaseConfig = {
  apiKey: 'REPLACE_ME',
  authDomain: '',
  projectId: 'REPLACE_ME',
  appId: 'REPLACE_ME',
};

/** reCAPTCHA Enterprise site key for App Check on the hosted domain. Empty until the project exists. */
export const RECAPTCHA_SITE_KEY = '';

export const isConfigured = firebaseConfig.apiKey !== 'REPLACE_ME';
