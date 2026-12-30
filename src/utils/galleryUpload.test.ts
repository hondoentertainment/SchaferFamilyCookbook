import { describe, expect, it } from 'vitest';
import {
    ALLOWED_GALLERY_MIME_TYPES,
    buildGalleryItem,
    GALLERY_FILE_ACCEPT,
    galleryItemTypeFromFile,
    galleryStatusForUploader,
    isGalleryMediaType,
    MAX_GALLERY_FILE_BYTES,
    validateGalleryFile,
} from './galleryUpload';

describe('galleryUpload', () => {
    it('accepts explicit raster image and video mime types', () => {
        for (const mime of ALLOWED_GALLERY_MIME_TYPES) {
            expect(isGalleryMediaType(mime)).toBe(true);
        }
        expect(isGalleryMediaType('IMAGE/JPEG')).toBe(true);
        expect(isGalleryMediaType('application/pdf')).toBe(false);
        expect(isGalleryMediaType('image/svg+xml')).toBe(false);
        expect(isGalleryMediaType('text/html')).toBe(false);
    });

    it('exposes explicit MIME types without wildcards or SVG in GALLERY_FILE_ACCEPT', () => {
        expect(GALLERY_FILE_ACCEPT).toBe(ALLOWED_GALLERY_MIME_TYPES.join(','));
        expect(GALLERY_FILE_ACCEPT).not.toContain('image/*');
        expect(GALLERY_FILE_ACCEPT).not.toContain('svg');
    });

    it('rejects active SVG uploads in validateGalleryFile', () => {
        const svg = new File(['<svg onload="alert(1)"></svg>'], 'marker-test.svg', {
            type: 'image/svg+xml',
        });
        const result = validateGalleryFile(svg);
        expect(result.ok).toBe(false);
    });

    it('rejects oversize files', () => {
        const file = new File([new ArrayBuffer(MAX_GALLERY_FILE_BYTES + 1)], 'big.jpg', {
            type: 'image/jpeg',
        });
        const result = validateGalleryFile(file);
        expect(result.ok).toBe(false);
        if (result.ok === false) expect(result.message).toMatch(/25 MB/i);
    });

    it('rejects non-media files', () => {
        const file = new File(['x'], 'doc.txt', { type: 'text/plain' });
        expect(validateGalleryFile(file).ok).toBe(false);
    });

    it('builds gallery items with trimmed caption and contributor', () => {
        const file = new File(['x'], 'pic.jpg', { type: 'image/jpeg' });
        const item = buildGalleryItem(file, '  Summer  ', '  Ada  ', 'g-test');
        expect(item.id).toBe('g-test');
        expect(item.type).toBe('image');
        expect(item.caption).toBe('Summer');
        expect(item.contributor).toBe('Ada');
        expect(item.status).toBe('pending');
        expect(item.created_at).toBeTruthy();
    });

    it('keeps community uploads pending and approves custodian uploads', () => {
        expect(galleryStatusForUploader(false)).toBe('pending');
        expect(galleryStatusForUploader(true)).toBe('approved');
    });

    it('builds approved items for admin uploads', () => {
        const file = new File(['x'], 'pic.jpg', { type: 'image/jpeg' });
        const item = buildGalleryItem(file, 'Holiday', 'Kyle', 'g-admin', 'approved');
        expect(item.status).toBe('approved');
    });

    it('maps video files to video type', () => {
        const file = new File(['x'], 'clip.mp4', { type: 'video/mp4' });
        expect(galleryItemTypeFromFile(file)).toBe('video');
    });
});
