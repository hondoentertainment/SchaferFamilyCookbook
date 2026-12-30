import {
    connectAuthEmulator,
    getAuth,
    GoogleAuthProvider,
    signInAnonymously,
    signInWithPopup,
    signOut,
    onAuthStateChanged,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { CloudArchive } from './db';

export type CustodianAuthState = {
    user: User | null;
    isAdmin: boolean;
};

let pendingAnonymousSignIn: Promise<string | null> | null = null;
const connectedAuthEmulators = new WeakSet<object>();

function getAuthSafe() {
    const fb = CloudArchive.getFirebase();
    if (!fb) return null;
    const auth = getAuth(fb.app);
    if (
        import.meta.env.VITE_FIREBASE_USE_EMULATOR === 'true' &&
        typeof connectAuthEmulator === 'function' &&
        !connectedAuthEmulators.has(auth)
    ) {
        connectedAuthEmulators.add(auth);
        const rawHost = import.meta.env.VITE_AUTH_EMULATOR_HOST || 'http://localhost:9099';
        const url = rawHost.startsWith('http') ? rawHost : `http://${rawHost}`;
        try {
            connectAuthEmulator(auth, url, { disableWarnings: true });
        } catch {
            // Already connected in this runtime.
        }
    }
    return auth;
}

/** Synchronously return the active Firebase Auth UID if already signed in. */
export function getCurrentFirebaseUid(): string | null {
    const auth = getAuthSafe();
    return auth?.currentUser?.uid ?? null;
}

/**
 * Ensure the visitor has a Firebase Auth session (reusing an existing Google
 * or Anonymous session, or signing in anonymously) so Storage gallery uploads
 * and UID-owned `userPrefs/{uid}` writes carry a valid `request.auth.uid`.
 *
 * Returns the authenticated UID, or `null` when Firebase is not configured or
 * anonymous sign-in is unavailable (offline / not enabled in console).
 */
export async function ensureFirebaseAuth(): Promise<string | null> {
    if (CloudArchive.getProvider() !== 'firebase') return null;
    const auth = getAuthSafe();
    if (!auth) return null;

    if (auth.currentUser?.uid) {
        return auth.currentUser.uid;
    }

    if (typeof auth.authStateReady === 'function') {
        try {
            await auth.authStateReady();
        } catch {
            // Fall through to check currentUser / anonymous sign-in.
        }
        if (auth.currentUser?.uid) {
            return auth.currentUser.uid;
        }
    }

    if (!pendingAnonymousSignIn) {
        pendingAnonymousSignIn = signInAnonymously(auth)
            .then((cred) => cred?.user?.uid ?? auth.currentUser?.uid ?? null)
            .catch((err) => {
                console.warn('Anonymous Firebase Auth sign-in unavailable:', err);
                return null;
            })
            .finally(() => {
                pendingAnonymousSignIn = null;
            });
    }
    return pendingAnonymousSignIn;
}

/** Subscribe to Firebase Auth + refresh custom claims (admin) for custodian writes. */
export function subscribeFirebaseCustodian(callback: (s: CustodianAuthState) => void): () => void {
    const auth = getAuthSafe();
    if (!auth) {
        callback({ user: null, isAdmin: false });
        return () => {};
    }
    return onAuthStateChanged(auth, async (user) => {
        if (!user) {
            callback({ user: null, isAdmin: false });
            return;
        }
        try {
            const r = await user.getIdTokenResult(true);
            callback({ user, isAdmin: r.claims.admin === true });
        } catch (e) {
            console.warn('Failed to fetch admin claims for user:', user.email, e);
            callback({ user, isAdmin: false });
        }
    });
}

export async function signInCustodianWithGoogle(): Promise<void> {
    const auth = getAuthSafe();
    if (!auth) throw new Error('Firebase is not configured');
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
}

export async function signOutFirebaseCustodian(): Promise<void> {
    const auth = getAuthSafe();
    if (auth?.currentUser) {
        await signOut(auth);
    }
}
