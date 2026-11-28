import { Sentry } from '../monitoring/sentry';

/**
 * Local preference-change bus.
 *
 * Favorites, ratings, collections, grocery, and meal plan live in localStorage.
 * They notify this bus without importing Firestore, so the login screen and
 * guest browse stay off the Firebase graph. Cloud sync subscribes only after
 * a signed-in member is on the family archive.
 */

type PrefsChangeListener = () => void;
const listeners = new Set<PrefsChangeListener>();

function logListenerError(err: unknown): void {
    try {
        Sentry.captureException(err, { tags: { scope: 'prefsChangeBus.listener' } });
    } catch {
        /* Sentry not initialized */
    }
    console.warn('[prefsChangeBus:listener]', err);
}

export function subscribeToPrefsChanges(listener: PrefsChangeListener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function notifyPrefsChanged(): void {
    for (const listener of listeners) {
        try {
            listener();
        } catch (err) {
            logListenerError(err);
        }
    }
}

/**
 * Stable, Firestore-safe document id from a display name.
 * "Grandma Joan" and " grandma   joan " share one remote document.
 */
export function deriveUserId(displayName: string | null | undefined): string | null {
    if (!displayName) return null;
    const slug = displayName
        .toLowerCase()
        .trim()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return slug || null;
}
