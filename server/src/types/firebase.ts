/**
 * The subset of a verified Firebase ID token that flows actually use.
 *
 * This is a plain, JSON-serializable object on purpose — `verifyAuthToken` puts it on `data`,
 * so it must survive the JSON round-trip the framework performs between actions.
 */
export interface FirebaseUser {
    uid: string;
    email: string | null;
    name: string | null;
    picture: string | null;
    emailVerified: boolean;
    signInProvider: string | null;
}
