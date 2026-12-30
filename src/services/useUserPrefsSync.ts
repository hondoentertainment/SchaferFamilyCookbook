import { useEffect, useRef } from 'react';
import type { UserPrefsPayload } from './userPrefsSync';
import { deriveUserId, subscribeToPrefsChanges } from './prefsChangeBus';
import { getFavoriteIds } from '../utils/favorites';
import { getAllRatings, getAllNotes, getDeletedNoteIds, recordDeletedNoteIds } from '../utils/ratings';
import { getAllCollections } from '../utils/collections';
import { getMealPlan } from '../utils/mealPlan';
import { applyGroceryItemsFromSync, getItems as getGroceryItems } from '../utils/groceryList';
import { STORAGE_KEYS } from '../constants/storage';
import type { RecipeRating, RecipeNote } from '../types';

function isFirebaseProvider(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEYS.activeProvider) === 'firebase';
    } catch {
        return false;
    }
}

type PrefsModule = typeof import('./userPrefsSync');

/**
 * Read current local prefs in the shape of UserPrefsPayload, scoped to `userName`.
 * Ratings in localStorage are a flat list across all users; we filter to this user.
 */
function readLocalPrefs(userName: string): UserPrefsPayload {
    const favorites = [...getFavoriteIds()];
    const allRatings = getAllRatings();
    const ratings: Record<string, number> = {};
    for (const r of allRatings) {
        if (r.userName === userName) {
            ratings[r.recipeId] = r.rating;
        }
    }
    const collections = getAllCollections();
    const mealPlan = getMealPlan();
    const groceryList = getGroceryItems();
    const notes = getAllNotes().filter((n) => n.userName === userName);
    const deletedNoteIds = getDeletedNoteIds();
    return { favorites, ratings, collections, mealPlan, groceryList, notes, deletedNoteIds, displayName: userName };
}

/**
 * Apply merged remote prefs back into local storage. This writes directly
 * (bypassing setRating/setFavoriteIds's own notifications) so we don't loop.
 */
function applyMergedPrefsToLocal(userName: string, merged: UserPrefsPayload): void {
    // Favorites: union'd set. Write directly to localStorage to skip the notify bus.
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(merged.favorites));

    // Ratings: remote wins per recipeId for THIS user; other users' ratings untouched.
    const existing: RecipeRating[] = (() => {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.ratings);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? (parsed as RecipeRating[]) : [];
        } catch {
            return [];
        }
    })();
    const others = existing.filter((r) => r.userName !== userName);
    const nowIso = new Date().toISOString();
    const mineMerged: RecipeRating[] = Object.entries(merged.ratings).map(([recipeId, rating]) => ({
        recipeId,
        userName,
        rating,
        timestamp: nowIso,
    }));
    localStorage.setItem(STORAGE_KEYS.ratings, JSON.stringify([...others, ...mineMerged]));

    localStorage.setItem(STORAGE_KEYS.collections, JSON.stringify(merged.collections));
    localStorage.setItem(STORAGE_KEYS.mealPlan, JSON.stringify(merged.mealPlan));
    applyGroceryItemsFromSync(merged.groceryList ?? []);

    // Notes: replace THIS user's notes with the merged set; other users' local notes untouched.
    const existingNotes: RecipeNote[] = (() => {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.notes);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? (parsed as RecipeNote[]) : [];
        } catch {
            return [];
        }
    })();
    const otherNotes = existingNotes.filter((n) => n.userName !== userName);
    localStorage.setItem(
        STORAGE_KEYS.notes,
        JSON.stringify([...otherNotes, ...(merged.notes ?? [])])
    );
    recordDeletedNoteIds(merged.deletedNoteIds ?? []);
}

export interface UseUserPrefsSyncOptions {
    /** Called after remote prefs have been merged into local state, so the
     *  consumer can re-read local state into React (e.g. refresh favorites). */
    onHydrated?: () => void;
    /** Debounce window for remote writes, in ms. Default 750. */
    debounceMs?: number;
    /** Called when cloud sync state changes for this identity. */
    onSyncStatus?: (status: UserPrefsSyncStatus) => void;
}

export type UserPrefsSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

/**
 * Wire up cloud sync for a user's favorites, ratings, collections, meal plan, and grocery list.
 *
 *  - On first render (and whenever `userName` changes), hydrate: fetch remote,
 *    merge with local, persist merged back to local storage, and call
 *    `onHydrated` so the caller can rerun its local reads into React state.
     *  - On every local change to preferences, schedule a debounced write.
 *  - Guest / no-firebase / network failure: no-ops; local stays authoritative.
 */
export function useUserPrefsSync(
    userName: string | null | undefined,
    options: UseUserPrefsSyncOptions = {}
): void {
    const { onHydrated, debounceMs = 750, onSyncStatus } = options;
    const writerRef = useRef<ReturnType<PrefsModule['createDebouncedWriter']> | null>(null);
    const onHydratedRef = useRef(onHydrated);
    onHydratedRef.current = onHydrated;
    const onSyncStatusRef = useRef(onSyncStatus);
    onSyncStatusRef.current = onSyncStatus;

    const legacyUserId = deriveUserId(userName);
    const authUidRef = useRef<string | null>(null);

    // Hydrate on identity change.
    useEffect(() => {
        let cancelled = false;
        if (!legacyUserId || !userName) {
            authUidRef.current = null;
            onSyncStatusRef.current?.('local');
            return;
        }
        if (!isFirebaseProvider()) {
            authUidRef.current = null;
            onSyncStatusRef.current?.('local');
            return;
        }

        onSyncStatusRef.current?.('syncing');

        (async () => {
            try {
                const [prefs, authMod] = await Promise.all([
                    import('./userPrefsSync'),
                    import('./firebaseCustodianAuth'),
                ]);
                if (!writerRef.current) writerRef.current = prefs.createDebouncedWriter(debounceMs);
                const authUid = await authMod.ensureFirebaseAuth();
                if (cancelled) return;
                if (!authUid) {
                    authUidRef.current = null;
                    onSyncStatusRef.current?.('local');
                    return;
                }
                authUidRef.current = authUid;

                const uidRemote = await prefs.fetchRemotePrefs(authUid);
                if (cancelled) return;

                // One-time migration from legacy display-name slug doc (`userPrefs/{slug}`)
                // into the authenticated `userPrefs/{uid}` document so returning family
                // members do not lose favorites, ratings, or notes.
                const migrationKey = `schafer_prefs_migrated_${authUid}_${legacyUserId}`;
                let legacyRemote: UserPrefsPayload | null = null;
                const alreadyMigrated = (() => {
                    try {
                        return localStorage.getItem(migrationKey) === '1';
                    } catch {
                        return true;
                    }
                })();
                if (!alreadyMigrated && legacyUserId !== authUid) {
                    legacyRemote = await prefs.fetchRemotePrefs(legacyUserId);
                    if (cancelled) return;
                    try {
                        localStorage.setItem(migrationKey, '1');
                    } catch {
                        // Ignore storage quota errors.
                    }
                }

                const remote =
                    uidRemote && legacyRemote
                        ? prefs.mergePrefs(legacyRemote, uidRemote)
                        : uidRemote ?? legacyRemote;
                const migratedFromLegacy = legacyRemote !== null;

                if (!remote) {
                    const local = readLocalPrefs(userName);
                    if (
                        local.favorites.length > 0 ||
                        Object.keys(local.ratings).length > 0 ||
                        local.collections.length > 0 ||
                        (local.mealPlan?.length ?? 0) > 0 ||
                        (local.groceryList?.length ?? 0) > 0 ||
                        (local.notes?.length ?? 0) > 0
                    ) {
                        writerRef.current?.schedule(authUid, local);
                    }
                    onSyncStatusRef.current?.('synced');
                    return;
                }
                const local = readLocalPrefs(userName);
                const merged = prefs.mergePrefs(local, remote);
                applyMergedPrefsToLocal(userName, merged);
                onHydratedRef.current?.();
                onSyncStatusRef.current?.('synced');
                const baseline = uidRemote;
                const remoteFavSet = new Set(baseline?.favorites ?? []);
                const mergedAddedFavs = merged.favorites.some((f) => !remoteFavSet.has(f));
                const mergedAddedRatings = Object.keys(merged.ratings).some(
                    (k) => !(k in (baseline?.ratings ?? {}))
                );
                const remoteColById = new Map((baseline?.collections ?? []).map((c) => [c.id, c]));
                const mergedAddedCollections =
                    merged.collections.length > (baseline?.collections.length ?? 0) ||
                    merged.collections.some((c) => {
                        const remoteCol = remoteColById.get(c.id);
                        if (!remoteCol) return true;
                        return c.recipeIds.some((id) => !remoteCol.recipeIds.includes(id));
                    });
                const remoteMealPlan = baseline?.mealPlan ?? [];
                const mergedMealPlan = merged.mealPlan ?? [];
                const remoteMealIds = new Set(remoteMealPlan.map((entry) => entry.id));
                const mergedAddedMealPlan =
                    mergedMealPlan.length > remoteMealPlan.length ||
                    mergedMealPlan.some((entry) => !remoteMealIds.has(entry.id));
                const remoteGrocery = baseline?.groceryList ?? [];
                const mergedGrocery = merged.groceryList ?? [];
                const remoteGroceryIds = new Set(remoteGrocery.map((item) => item.id));
                const mergedAddedGrocery =
                    mergedGrocery.length > remoteGrocery.length ||
                    mergedGrocery.some((item) => !remoteGroceryIds.has(item.id)) ||
                    mergedGrocery.some((item) => {
                        const remoteItem = remoteGrocery.find((r) => r.id === item.id);
                        return remoteItem && item.checked && !remoteItem.checked;
                    });
                const remoteNotes = baseline?.notes ?? [];
                const mergedNotes = merged.notes ?? [];
                const remoteNoteIds = new Set(remoteNotes.map((n) => n.id));
                const mergedAddedNotes = mergedNotes.some((n) => !remoteNoteIds.has(n.id));
                const remoteDeletedIds = new Set(baseline?.deletedNoteIds ?? []);
                const mergedAddedTombstones = (merged.deletedNoteIds ?? []).some(
                    (id) => !remoteDeletedIds.has(id)
                );
                if (
                    migratedFromLegacy ||
                    mergedAddedFavs ||
                    mergedAddedRatings ||
                    mergedAddedCollections ||
                    mergedAddedMealPlan ||
                    mergedAddedGrocery ||
                    mergedAddedNotes ||
                    mergedAddedTombstones
                ) {
                    writerRef.current?.schedule(authUid, merged);
                }
            } catch {
                if (!cancelled) onSyncStatusRef.current?.('error');
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [legacyUserId, userName]);

    // Push local changes up. The bus itself has no Firebase dependency.
    useEffect(() => {
        if (!legacyUserId || !userName) return;
        if (!isFirebaseProvider()) return;
        return subscribeToPrefsChanges(() => {
            const local = readLocalPrefs(userName);
            const targetUid = authUidRef.current;
            if (targetUid && writerRef.current) {
                writerRef.current.schedule(targetUid, local);
                return;
            }
            void Promise.all([
                import('./userPrefsSync'),
                import('./firebaseCustodianAuth'),
            ]).then(async ([prefs, authMod]) => {
                const uid = authUidRef.current ?? (await authMod.ensureFirebaseAuth());
                if (!uid) return;
                authUidRef.current = uid;
                if (!writerRef.current) writerRef.current = prefs.createDebouncedWriter(debounceMs);
                writerRef.current.schedule(uid, local);
            });
        });
    }, [legacyUserId, userName, debounceMs]);
}
