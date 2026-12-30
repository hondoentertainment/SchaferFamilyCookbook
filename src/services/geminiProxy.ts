/**
 * Client-side proxy for Gemini/Imagen.
 * Keeps API key server-side; call /api/gemini from the browser.
 */

import type { Recipe } from '../types';

const API_BASE = '/api/gemini';

export type GeneratedRecipeImage = {
    imageBase64: string;
    mimeType?: string;
    imageSource: 'nano-banana';
};

async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {};

    try {
        const { getAppCheckInstance } = await import('../utils/bootstrapAppCheck');
        const appCheck = getAppCheckInstance();
        if (appCheck) {
            const { getToken } = await import('firebase/app-check');
            const { token } = await getToken(appCheck, false);
            if (token) {
                headers['X-Firebase-AppCheck'] = token;
            }
        }
    } catch {
        // App Check not initialized or token unavailable; continue with Auth token if signed in.
    }

    try {
        const { getApps } = await import('firebase/app');
        const apps = getApps();
        if (apps.length > 0) {
            const { getAuth } = await import('firebase/auth');
            const auth = getAuth(apps[0]);
            const user = auth.currentUser;
            if (user) {
                const idToken = await user.getIdToken();
                if (idToken) {
                    headers.Authorization = `Bearer ${idToken}`;
                }
            }
        }
    } catch {
        // Firebase Auth not initialized or user not signed in.
    }

    return headers;
}

async function post<T>(body: object): Promise<T> {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error || `API error ${res.status}`);
    }
    return res.json();
}

export async function generateContent(text: string): Promise<string> {
    const { text: result } = await post<{ text: string }>({ action: 'generateContent', text });
    return result ?? '';
}

export async function generateImage(recipe: Partial<Recipe>): Promise<GeneratedRecipeImage> {
    const result = await post<GeneratedRecipeImage>({ action: 'generateImage', recipe });
    const { imageBase64 } = result;
    if (!imageBase64) throw new Error('No image returned');
    // Default imageSource to 'nano-banana' when the server didn't supply one.
    return { ...result, imageSource: result.imageSource ?? 'nano-banana' };
}

export async function magicImport(rawText: string): Promise<Record<string, unknown>> {
    const { json } = await post<{ json: string }>({ action: 'magicImport', rawText });
    let parsed: unknown;
    try {
        parsed = JSON.parse(json || '{}');
    } catch {
        throw new Error('Failed to parse recipe JSON from server response');
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('Unexpected response shape: expected a JSON object');
    }
    return parsed as Record<string, unknown>;
}

export async function importFromPhoto(imageBase64: string, mimeType: string): Promise<Record<string, unknown>> {
    const { json } = await post<{ json: string }>({ action: 'importPhoto', imageBase64, mimeType });
    let parsed: unknown;
    try {
        parsed = JSON.parse(json || '{}');
    } catch {
        throw new Error('Failed to parse recipe JSON from photo import response');
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('Unexpected response shape from photo import: expected a JSON object');
    }
    return parsed as Record<string, unknown>;
}

export async function importFromUrl(url: string): Promise<Partial<Recipe>> {
    const { json } = await post<{ json: string }>({ action: 'importUrl', url });
    let parsed: unknown;
    try {
        parsed = JSON.parse(json || '{}');
    } catch {
        throw new Error('Failed to parse recipe JSON from URL import response');
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('Unexpected response shape from URL import: expected a JSON object');
    }
    return parsed as Partial<Recipe>;
}
