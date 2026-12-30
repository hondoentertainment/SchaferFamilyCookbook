import type { GalleryItem, GalleryModerationStatus } from '../types';

/** Matches the Firebase Storage rule limit for gallery media. */
export const MAX_GALLERY_FILE_BYTES = 25 * 1024 * 1024;

export const MAX_GALLERY_CAPTION_LENGTH = 500;

/**
 * Explicit raster and video MIME allowlist matching `firebase/storage.rules`.
 * Excludes active formats like `image/svg+xml`.
 */
export const ALLOWED_GALLERY_MIME_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'image/gif',
    'video/mp4',
    'video/quicktime',
    'video/webm',
] as const;

const ALLOWED_GALLERY_MIME_SET: ReadonlySet<string> = new Set(ALLOWED_GALLERY_MIME_TYPES);

/** Comma-separated `accept` attribute for gallery file inputs. */
export const GALLERY_FILE_ACCEPT = ALLOWED_GALLERY_MIME_TYPES.join(',');

export type GalleryFileValidation =
    | { ok: true }
    | { ok: false; message: string };

export function isGalleryMediaType(mimeType: string): boolean {
    return ALLOWED_GALLERY_MIME_SET.has(mimeType.trim().toLowerCase());
}

export function galleryItemTypeFromFile(file: File): 'image' | 'video' {
    return file.type.startsWith('video/') ? 'video' : 'image';
}

export function validateGalleryFile(file: File): GalleryFileValidation {
    if (!isGalleryMediaType(file.type)) {
        return { ok: false, message: 'Please choose a photo or video file.' };
    }
    if (file.size > MAX_GALLERY_FILE_BYTES) {
        return { ok: false, message: 'File is too large. Please use media under 25 MB.' };
    }
    if (file.size === 0) {
        return { ok: false, message: 'That file appears to be empty.' };
    }
    return { ok: true };
}

/** Community uploads stay pending. Only a custodian's own upload is approved immediately. */
export function galleryStatusForUploader(isAdmin: boolean): GalleryModerationStatus {
    return isAdmin ? 'approved' : 'pending';
}

export function buildGalleryItem(
    file: File,
    caption: string,
    contributor: string,
    id = `g${Date.now()}`,
    status: GalleryModerationStatus = 'pending'
): GalleryItem {
    return {
        id,
        type: galleryItemTypeFromFile(file),
        url: '',
        caption: caption.trim().slice(0, MAX_GALLERY_CAPTION_LENGTH),
        contributor: contributor.trim(),
        created_at: new Date().toISOString(),
        status,
    };
}
