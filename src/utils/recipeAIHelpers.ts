import { CATEGORY_IMAGES } from '../constants';

export const AI_COOLDOWN_MS = 5 * 60 * 1000;
export const MAX_RECIPE_IMAGE_BYTES = 10 * 1024 * 1024;

export interface AIErrorMessageOptions {
    adminHint?: boolean;
}

export function isQuotaError(err: unknown): boolean {
    const msg = ((err as Error)?.message || '').toLowerCase();
    return msg.includes('429') || msg.includes('quota') || msg.includes('rate limit');
}

export function isNotConfiguredError(err: unknown): boolean {
    const msg = (err as Error)?.message || '';
    const lower = msg.toLowerCase();
    return msg.includes('500') || lower.includes('not configured');
}

export function getAIErrorMessage(
    err: unknown,
    fallback: string,
    options?: AIErrorMessageOptions,
): string {
    const msg = (err as Error)?.message || '';
    const lower = msg.toLowerCase();
    const adminHint = options?.adminHint === true;

    if (isQuotaError(err)) {
        return adminHint
            ? 'AI quota is currently exhausted. Quick generation is temporarily unavailable. Please try again later, add a manual photo, or upgrade Gemini API billing limits.'
            : 'AI quota is currently exhausted. Try again later or add a manual photo.';
    }
    if (isNotConfiguredError(err)) {
        return adminHint
            ? 'AI features are not available. Make sure GEMINI_API_KEY is set on the server (Vercel). Try uploading a photo manually instead.'
            : 'AI features are not available. Try uploading a photo manually instead.';
    }
    if (lower.includes('fetch') || lower.includes('network')) {
        return 'Could not reach the AI service. Check your connection and try again.';
    }
    return fallback.replace('${message}', msg || 'unknown error');
}

export function formatCooldown(seconds: number): string {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safeSeconds / 60);
    const secs = safeSeconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function base64ToFile(
    base64: string,
    filename: string,
    mimeType: string = 'image/png',
): File {
    const byteCharacters = atob(base64);
    const byteArrays: Uint8Array[] = [];
    for (let offset = 0; offset < byteCharacters.length; offset += 512) {
        const slice = byteCharacters.slice(offset, offset + 512);
        const byteNumbers = new Array(slice.length);
        for (let i = 0; i < slice.length; i++) byteNumbers[i] = slice.charCodeAt(i);
        byteArrays.push(new Uint8Array(byteNumbers));
    }
    const blobs: ArrayBuffer[] = byteArrays.map((ua) => {
        const ab = new ArrayBuffer(ua.byteLength);
        new Uint8Array(ab).set(ua);
        return ab;
    });
    return new File([new Blob(blobs, { type: mimeType })], filename, { type: mimeType });
}

export function getFileExtension(mimeType: string = 'image/png'): 'jpg' | 'webp' | 'png' {
    if (mimeType === 'image/jpeg') return 'jpg';
    if (mimeType === 'image/webp') return 'webp';
    return 'png';
}

export function getDefaultImageForCategory(category?: string): string {
    return CATEGORY_IMAGES[category || 'Main'] || CATEGORY_IMAGES.Generic;
}
