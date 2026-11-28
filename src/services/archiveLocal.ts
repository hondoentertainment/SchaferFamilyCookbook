import type { ContributorProfile, GalleryItem, HistoryEntry, Recipe, Trivia } from '../types';
import defaultRecipes from '../data/recipes.json';
import { normalizeRecipe } from '../constants/taxonomy';

/**
 * Device-local cookbook archive.
 *
 * This module deliberately does not import Firebase. Guest browse and the
 * login screen read and write it directly so `vendor-firebase`, `db`, and
 * `userPrefsSync` stay out of the initial modulepreload graph.
 */

const ACTIVE_PROVIDER_KEY = 'schafer_active_provider';

export function getActiveProvider(): 'local' | 'firebase' {
    try {
        return localStorage.getItem(ACTIVE_PROVIDER_KEY) === 'firebase' ? 'firebase' : 'local';
    } catch {
        return 'local';
    }
}

export function safeParseArray<T>(raw: string | null): T[] {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch (e) {
        console.warn('safeParseArray: failed to parse JSON', e);
        return [];
    }
}

const generatedDefaultImagesById = new Map(
    (defaultRecipes as Recipe[])
        .filter((recipe) => recipe.imageSource === 'nano-banana' && recipe.image?.startsWith('/recipe-images/'))
        .map((recipe) => [
            recipe.id,
            {
                image: recipe.image,
                imageSource: recipe.imageSource,
                generatedImageFallback: recipe.generatedImageFallback,
                generatedImagePrompt: recipe.generatedImagePrompt,
            },
        ]),
);

const generatedDefaultImagesByTitle = new Map(
    (defaultRecipes as Recipe[])
        .filter((recipe) => recipe.imageSource === 'nano-banana' && recipe.image?.startsWith('/recipe-images/'))
        .map((recipe) => [
            recipe.title.trim().toLowerCase(),
            {
                image: recipe.image,
                imageSource: recipe.imageSource,
                generatedImageFallback: recipe.generatedImageFallback,
                generatedImagePrompt: recipe.generatedImagePrompt,
            },
        ]),
);

function isUploadedImageSource(source?: Recipe['imageSource']): boolean {
    return source === 'upload';
}

function findGeneratedDefaultImage(recipe: Recipe) {
    return (
        generatedDefaultImagesById.get(recipe.id) ||
        generatedDefaultImagesByTitle.get(recipe.title.trim().toLowerCase())
    );
}

function shouldUseGeneratedDefaultImage(recipe: Recipe): boolean {
    if (isUploadedImageSource(recipe.imageSource)) return false;
    const generatedDefault = findGeneratedDefaultImage(recipe);
    if (!generatedDefault) return false;
    if (recipe.image !== generatedDefault.image) return true;
    return (
        recipe.imageSource !== generatedDefault.imageSource ||
        recipe.generatedImageFallback !== generatedDefault.generatedImageFallback ||
        recipe.generatedImagePrompt !== generatedDefault.generatedImagePrompt
    );
}

export function normalizeRecipeImages(recipes: Recipe[]): Recipe[] {
    return recipes.map((recipe) => {
        const normalizedRecipe = normalizeRecipe(recipe);
        if (!shouldUseGeneratedDefaultImage(normalizedRecipe)) {
            return normalizedRecipe;
        }
        const generatedDefault = findGeneratedDefaultImage(normalizedRecipe);
        if (!generatedDefault) return normalizedRecipe;
        return {
            ...normalizedRecipe,
            image: generatedDefault.image,
            imageSource: generatedDefault.imageSource,
            generatedImageFallback: generatedDefault.generatedImageFallback,
            generatedImagePrompt: generatedDefault.generatedImagePrompt,
        };
    });
}

export const localCookbook = {
    async getRecipes(): Promise<Recipe[]> {
        const parsed = safeParseArray<Recipe>(localStorage.getItem('schafer_db_recipes'));
        if (parsed.length > 0) {
            const normalized = normalizeRecipeImages(parsed);
            if (JSON.stringify(normalized) !== JSON.stringify(parsed)) {
                localStorage.setItem('schafer_db_recipes', JSON.stringify(normalized));
            }
            return normalized;
        }
        const seeded = normalizeRecipeImages(defaultRecipes as Recipe[]);
        localStorage.setItem('schafer_db_recipes', JSON.stringify(seeded));
        return seeded;
    },

    async getTrivia(): Promise<Trivia[]> {
        return safeParseArray<Trivia>(localStorage.getItem('schafer_db_trivia'));
    },

    async getGallery(): Promise<GalleryItem[]> {
        return safeParseArray<GalleryItem>(localStorage.getItem('schafer_db_gallery'));
    },

    async getContributors(): Promise<ContributorProfile[]> {
        return safeParseArray<ContributorProfile>(localStorage.getItem('schafer_db_contributors'));
    },

    async getHistory(): Promise<HistoryEntry[]> {
        return safeParseArray<HistoryEntry>(localStorage.getItem('schafer_db_history'));
    },

    async upsertRecipe(recipe: Recipe, _contributorName?: string): Promise<void> {
        const payload = { ...normalizeRecipe(recipe), created_at: recipe.created_at || new Date().toISOString() };
        const current = safeParseArray<Recipe>(localStorage.getItem('schafer_db_recipes'));
        const index = current.findIndex((r) => r.id === recipe.id);
        if (index > -1) current[index] = payload;
        else current.push(payload);
        localStorage.setItem('schafer_db_recipes', JSON.stringify(current));
    },

    async deleteRecipe(id: string): Promise<void> {
        const current = safeParseArray<Recipe>(localStorage.getItem('schafer_db_recipes'));
        localStorage.setItem('schafer_db_recipes', JSON.stringify(current.filter((r) => r.id !== id)));
    },

    async upsertTrivia(item: Trivia): Promise<void> {
        const payload = { ...item, created_at: item.created_at || new Date().toISOString() };
        const current = safeParseArray<Trivia>(localStorage.getItem('schafer_db_trivia'));
        const index = current.findIndex((t) => t.id === item.id);
        if (index > -1) current[index] = payload;
        else current.push(payload);
        localStorage.setItem('schafer_db_trivia', JSON.stringify(current));
    },

    async deleteTrivia(id: string): Promise<void> {
        const current = safeParseArray<Trivia>(localStorage.getItem('schafer_db_trivia'));
        localStorage.setItem('schafer_db_trivia', JSON.stringify(current.filter((t) => t.id !== id)));
    },

    async upsertGalleryItem(item: GalleryItem): Promise<void> {
        const payload = { ...item, created_at: item.created_at || new Date().toISOString() };
        const current = safeParseArray<GalleryItem>(localStorage.getItem('schafer_db_gallery'));
        const index = current.findIndex((g) => g.id === item.id);
        if (index > -1) current[index] = payload;
        else current.push(payload);
        localStorage.setItem('schafer_db_gallery', JSON.stringify(current));
    },

    async deleteGalleryItem(id: string): Promise<void> {
        const current = safeParseArray<GalleryItem>(localStorage.getItem('schafer_db_gallery'));
        localStorage.setItem('schafer_db_gallery', JSON.stringify(current.filter((g) => g.id !== id)));
    },

    async updateGalleryItem(
        id: string,
        patch: { caption?: string; date?: Date; status?: GalleryItem['status'] },
    ): Promise<void> {
        const payload: Record<string, unknown> = {};
        if (typeof patch.caption === 'string') payload.caption = patch.caption;
        if (patch.date instanceof Date && !isNaN(patch.date.getTime())) {
            payload.created_at = patch.date.toISOString();
        }
        if (patch.status === 'pending' || patch.status === 'approved') {
            payload.status = patch.status;
        }
        if (Object.keys(payload).length === 0) return;
        const current = safeParseArray<GalleryItem>(localStorage.getItem('schafer_db_gallery'));
        const index = current.findIndex((g) => g.id === id);
        if (index > -1) {
            current[index] = { ...current[index], ...(payload as Partial<GalleryItem>) };
            localStorage.setItem('schafer_db_gallery', JSON.stringify(current));
        }
    },

    async upsertContributor(profile: ContributorProfile): Promise<void> {
        const current = safeParseArray<ContributorProfile>(localStorage.getItem('schafer_db_contributors'));
        const index = current.findIndex((c) => c.id === profile.id);
        if (index > -1) current[index] = profile;
        else current.push(profile);
        localStorage.setItem('schafer_db_contributors', JSON.stringify(current));
    },

    async deleteContributor(id: string): Promise<void> {
        const current = safeParseArray<ContributorProfile>(localStorage.getItem('schafer_db_contributors'));
        localStorage.setItem(
            'schafer_db_contributors',
            JSON.stringify(current.filter((c) => c.id !== id)),
        );
    },

    async addHistoryEntry(entry: HistoryEntry): Promise<void> {
        const current = safeParseArray<HistoryEntry>(localStorage.getItem('schafer_db_history'));
        current.unshift(entry);
        localStorage.setItem('schafer_db_history', JSON.stringify(current.slice(0, 100)));
    },

    async uploadFile(file: File, _folder: string): Promise<string | null> {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });
    },

    async setArchivePhone(phone: string): Promise<void> {
        localStorage.setItem('schafer_archive_phone', phone);
    },
};

/** Local writes, or the Firebase archive once a signed-in member needs the cloud. */
export async function archiveForWrite(): Promise<typeof localCookbook> {
    if (getActiveProvider() !== 'firebase') return localCookbook;
    const { CloudArchive } = await import('./db');
    return CloudArchive;
}
