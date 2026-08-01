/**
 * Firebase client SDK setup.
 *
 * Config comes from VITE_FIREBASE_* environment variables. These values are publishable
 * identifiers rather than secrets — they ship in the bundle by design — but they still belong in
 * `.env` so a fork does not silently authenticate against someone else's project.
 */
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { isMobile } from '@/lib/config';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

if (!isFirebaseConfigured && import.meta.env.DEV) {
  console.warn(
    '[firebase] VITE_FIREBASE_* variables are missing — authentication will not work. ' +
    'Copy client/.env.example to client/.env and fill them in.',
  );
}

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

/**
 * Google sign-in. On native, the Capacitor plugin runs the OS flow and hands the resulting
 * credential back to the web SDK, so `auth.currentUser` stays the single source of truth on both
 * platforms.
 */
export async function signInWithGoogle(): Promise<User> {
  if (isMobile()) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const result = await FirebaseAuthentication.signInWithGoogle();

    const idToken = result.credential?.idToken;
    if (!idToken) throw new Error('Google sign-in returned no credential');

    // Mirror the native session into the web SDK so `auth.currentUser` is the single source of
    // truth on both platforms.
    const credential = GoogleAuthProvider.credential(idToken);
    const web = await signInWithCredential(auth, credential);

    return web.user;
  }

  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);

  return result.user;
}

export async function signOut(): Promise<void> {
  if (isMobile()) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.signOut();
  }

  await firebaseSignOut(auth);
}
