import { STORAGE_KEYS } from '../constants/storage';
import { notifyPrefsChanged, deriveUserId } from '../services/prefsChangeBus';
import {
  getFamilyPrefsCache,
  displayNameFromSlug,
  type FamilyPrefsCache,
} from './familyPrefsCache';
import type { RecipeRating, RecipeNote } from '../types';

// --- Ratings ---

const EMPTY_RATINGS: readonly RecipeRating[] = [];

let cachedRatingsRaw: string | null = null;
let cachedLocalRatings: readonly RecipeRating[] = EMPTY_RATINGS;
let hasCachedLocalRatings = false;

function getCachedLocalRatings(): readonly RecipeRating[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEYS.ratings);
  } catch {
    return EMPTY_RATINGS;
  }
  if (!raw) {
    cachedRatingsRaw = null;
    cachedLocalRatings = EMPTY_RATINGS;
    hasCachedLocalRatings = false;
    return EMPTY_RATINGS;
  }
  if (hasCachedLocalRatings && raw === cachedRatingsRaw) {
    return cachedLocalRatings;
  }
  try {
    const parsed = JSON.parse(raw);
    cachedRatingsRaw = raw;
    cachedLocalRatings = Array.isArray(parsed) ? (parsed as RecipeRating[]) : EMPTY_RATINGS;
    hasCachedLocalRatings = true;
    return cachedLocalRatings;
  } catch {
    cachedRatingsRaw = raw;
    cachedLocalRatings = EMPTY_RATINGS;
    hasCachedLocalRatings = true;
    return EMPTY_RATINGS;
  }
}

interface RecipeRatingSummary {
  ratings: RecipeRating[];
  average: number;
  count: number;
  familyApproved: boolean;
}

let indexedFamilyCache: FamilyPrefsCache | null | undefined = undefined;
let indexedLocalRatings: readonly RecipeRating[] | undefined = undefined;
let ratingSummaryIndex: Map<string, RecipeRatingSummary> = new Map();

function getRatingSummaryIndex(): Map<string, RecipeRatingSummary> {
  const familyCache = getFamilyPrefsCache();
  const localRatings = getCachedLocalRatings();
  if (familyCache === indexedFamilyCache && localRatings === indexedLocalRatings) {
    return ratingSummaryIndex;
  }

  const byRecipe = new Map<string, Map<string, RecipeRating>>();
  if (familyCache) {
    for (const member of familyCache.members) {
      const userName = member.displayName || displayNameFromSlug(member.userId);
      for (const [recipeId, rating] of Object.entries(member.ratings)) {
        if (typeof rating === 'number' && Number.isFinite(rating)) {
          let byUser = byRecipe.get(recipeId);
          if (!byUser) {
            byUser = new Map<string, RecipeRating>();
            byRecipe.set(recipeId, byUser);
          }
          byUser.set(member.userId, {
            recipeId,
            userName,
            rating: Math.max(1, Math.min(5, rating)),
            timestamp: familyCache.fetchedAt,
          });
        }
      }
    }
  }

  for (const r of localRatings) {
    let byUser = byRecipe.get(r.recipeId);
    if (!byUser) {
      byUser = new Map<string, RecipeRating>();
      byRecipe.set(r.recipeId, byUser);
    }
    byUser.set(deriveUserId(r.userName) ?? r.userName, r);
  }

  const nextIndex = new Map<string, RecipeRatingSummary>();
  for (const [recipeId, byUser] of byRecipe) {
    const ratings = [...byUser.values()];
    let sum = 0;
    let highRatings = 0;
    for (const r of ratings) {
      sum += r.rating;
      if (r.rating >= 4) highRatings += 1;
    }
    const count = ratings.length;
    nextIndex.set(recipeId, {
      ratings,
      average: count === 0 ? 0 : sum / count,
      count,
      familyApproved: highRatings >= 3,
    });
  }

  indexedFamilyCache = familyCache;
  indexedLocalRatings = localRatings;
  ratingSummaryIndex = nextIndex;
  return ratingSummaryIndex;
}

export function getAllRatings(): RecipeRating[] {
  return getCachedLocalRatings().map((r) => ({ ...r }));
}

/**
 * All known ratings for a recipe: the cached family-wide aggregate (one entry
 * per family member, fetched from Firestore) merged with local device ratings.
 * Deduped by user slug; the local entry wins because it is always at least as
 * fresh for users who rate on this device.
 */
export function getRatingsForRecipe(recipeId: string): RecipeRating[] {
  const summary = getRatingSummaryIndex().get(recipeId);
  return summary ? summary.ratings.map((r) => ({ ...r })) : [];
}

export function getAverageRating(recipeId: string): number {
  return getRatingSummaryIndex().get(recipeId)?.average ?? 0;
}

export function getRatingCount(recipeId: string): number {
  return getRatingSummaryIndex().get(recipeId)?.count ?? 0;
}

export function setRating(recipeId: string, userName: string, rating: number): RecipeRating[] {
  const all = getAllRatings();
  const existing = all.findIndex((r) => r.recipeId === recipeId && r.userName === userName);
  const entry: RecipeRating = {
    recipeId,
    userName,
    rating: Math.max(1, Math.min(5, rating)),
    timestamp: new Date().toISOString(),
  };
  if (existing >= 0) {
    all[existing] = entry;
  } else {
    all.push(entry);
  }
  localStorage.setItem(STORAGE_KEYS.ratings, JSON.stringify(all));
  notifyPrefsChanged();
  return all;
}

export function getUserRating(recipeId: string, userName: string): number {
  const all = getCachedLocalRatings();
  const entry = all.find((r) => r.recipeId === recipeId && r.userName === userName);
  if (entry) return entry.rating;
  // Fall back to the family cache: on a fresh device the user's own rating
  // may only exist in the synced aggregate until hydration completes.
  const slug = deriveUserId(userName);
  if (!slug) return 0;
  const member = getFamilyPrefsCache()?.members.find((m) => m.userId === slug);
  const cached = member?.ratings[recipeId];
  return typeof cached === 'number' && Number.isFinite(cached)
    ? Math.max(1, Math.min(5, cached))
    : 0;
}

export function isFamilyApproved(recipeId: string): boolean {
  return getRatingSummaryIndex().get(recipeId)?.familyApproved ?? false;
}

// --- Notes ---

export function getAllNotes(): RecipeNote[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.notes);
    if (!raw) return [];
    return JSON.parse(raw) as RecipeNote[];
  } catch {
    return [];
  }
}

/**
 * All known notes for a recipe: the cached family aggregate merged with local
 * notes, deduped by note id (local wins). Pass `currentUserName` so the
 * current user's notes come only from local state — otherwise a note they
 * just deleted would reappear from the stale family cache.
 */
export function getNotesForRecipe(recipeId: string, currentUserName?: string): RecipeNote[] {
  const currentSlug = deriveUserId(currentUserName);
  const byId = new Map<string, RecipeNote>();
  const cache = getFamilyPrefsCache();
  if (cache) {
    for (const member of cache.members) {
      if (currentSlug && member.userId === currentSlug) continue;
      for (const note of member.notes) {
        if (note.recipeId === recipeId) byId.set(note.id, note);
      }
    }
  }
  for (const n of getAllNotes()) {
    if (n.recipeId === recipeId) byId.set(n.id, n);
  }
  return [...byId.values()]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export function addNote(recipeId: string, userName: string, text: string): RecipeNote[] {
  const all = getAllNotes();
  const note: RecipeNote = {
    id: 'n' + Date.now() + Math.random().toString(36).slice(2, 6),
    recipeId,
    userName,
    text: text.trim(),
    timestamp: new Date().toISOString(),
  };
  all.push(note);
  localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(all));
  notifyPrefsChanged();
  return all;
}

export function deleteNote(noteId: string): RecipeNote[] {
  const all = getAllNotes().filter((n) => n.id !== noteId);
  localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(all));
  recordDeletedNoteIds([noteId]);
  notifyPrefsChanged();
  return all;
}

// --- Deleted-note tombstones ---
// Deletions must survive cross-device merges: without a tombstone, a stale
// copy of the note on another device would resurrect it on the next sync.

export function getDeletedNoteIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.deletedNotes);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [];
  } catch {
    return [];
  }
}

/** Append tombstones (deduped, newest kept when the cap is exceeded). */
export function recordDeletedNoteIds(ids: string[]): void {
  const merged = [...new Set([...getDeletedNoteIds(), ...ids])].slice(-500);
  localStorage.setItem(STORAGE_KEYS.deletedNotes, JSON.stringify(merged));
}
