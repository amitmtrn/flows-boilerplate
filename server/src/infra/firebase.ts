/**
 * Firebase Admin initialisation and ID-token verification.
 *
 * Credentials come from the environment ONLY — never commit a service-account key to source.
 * Either set FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY, or point
 * GOOGLE_APPLICATION_CREDENTIALS at the downloaded JSON file.
 *
 * Initialisation is lazy: the SDK is only constructed on the first token verification, so the
 * server still boots (and /api/health still answers) when Firebase is not configured yet.
 */
import { initializeApp, getApps, cert, applicationDefault, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { FirebaseUser } from '@type/firebase';

let app: App | null = null;

function buildCredential() {
    const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;

    if (FIREBASE_PROJECT_ID && FIREBASE_CLIENT_EMAIL && FIREBASE_PRIVATE_KEY) {
        return {
            projectId: FIREBASE_PROJECT_ID,
            credential: cert({
                projectId: FIREBASE_PROJECT_ID,
                clientEmail: FIREBASE_CLIENT_EMAIL,
                // Single-line env vars keep literal "\n" sequences — restore the real newlines.
                privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
            }),
        };
    }

    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        return { credential: applicationDefault() };
    }

    throw new Error(
        'Firebase Admin is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and ' +
        'FIREBASE_PRIVATE_KEY, or GOOGLE_APPLICATION_CREDENTIALS. See server/.env.example.',
    );
}

function getFirebaseApp(): App {
    if (app) return app;
    app = getApps().length > 0 ? getApps()[0]! : initializeApp(buildCredential());
    return app;
}

/**
 * Verifies a Firebase ID token and returns a plain, JSON-serializable user.
 * Throws whatever firebase-admin throws — callers translate that into an HttpError.
 */
export async function verifyFirebaseToken(idToken: string): Promise<FirebaseUser> {
    const decoded = await getAuth(getFirebaseApp()).verifyIdToken(idToken);

    return {
        uid: decoded.uid,
        email: decoded.email ?? null,
        name: (decoded.name as string | undefined) ?? null,
        picture: decoded.picture ?? null,
        emailVerified: Boolean(decoded.email_verified),
        signInProvider: decoded.firebase?.sign_in_provider ?? null,
    };
}

/** True when enough environment is present for token verification to have a chance of working. */
export function isFirebaseConfigured(): boolean {
    return Boolean(
        (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY)
        || process.env.GOOGLE_APPLICATION_CREDENTIALS,
    );
}
