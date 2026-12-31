import { describe, it, expect } from 'vitest';
import { CATEGORY_IMAGES } from '../constants';
import {
    AI_COOLDOWN_MS,
    MAX_RECIPE_IMAGE_BYTES,
    base64ToFile,
    formatCooldown,
    getAIErrorMessage,
    getDefaultImageForCategory,
    getFileExtension,
    isNotConfiguredError,
    isQuotaError,
} from './recipeAIHelpers';

describe('recipeAIHelpers', () => {
    it('exports expected cooldown and image byte constants', () => {
        expect(AI_COOLDOWN_MS).toBe(5 * 60 * 1000);
        expect(MAX_RECIPE_IMAGE_BYTES).toBe(10 * 1024 * 1024);
    });

    describe('isQuotaError', () => {
        it('returns true for 429, quota, and rate limit errors (case-insensitive)', () => {
            expect(isQuotaError(new Error('API error 429'))).toBe(true);
            expect(isQuotaError(new Error('QUOTA exceeded'))).toBe(true);
            expect(isQuotaError(new Error('Rate Limit hit'))).toBe(true);
        });

        it('returns false for non-quota errors and non-Error inputs', () => {
            expect(isQuotaError(new Error('network error'))).toBe(false);
            expect(isQuotaError(null)).toBe(false);
            expect(isQuotaError(undefined)).toBe(false);
        });
    });

    describe('isNotConfiguredError', () => {
        it('returns true for 500 and not configured errors', () => {
            expect(isNotConfiguredError(new Error('API error 500'))).toBe(true);
            expect(isNotConfiguredError(new Error('GEMINI_API_KEY not configured'))).toBe(true);
            expect(isNotConfiguredError(new Error('Server Not Configured'))).toBe(true);
        });

        it('returns false for other errors', () => {
            expect(isNotConfiguredError(new Error('429 quota exceeded'))).toBe(false);
            expect(isNotConfiguredError(null)).toBe(false);
        });
    });

    describe('getAIErrorMessage', () => {
        it('returns user-facing messages by default', () => {
            expect(getAIErrorMessage(new Error('429 quota'), 'Fallback: ${message}')).toBe(
                'AI quota is currently exhausted. Try again later or add a manual photo.',
            );
            expect(getAIErrorMessage(new Error('500 not configured'), 'Fallback: ${message}')).toBe(
                'AI features are not available. Try uploading a photo manually instead.',
            );
            expect(getAIErrorMessage(new Error('fetch failed'), 'Fallback: ${message}')).toBe(
                'Could not reach the AI service. Check your connection and try again.',
            );
        });

        it('includes admin hints when adminHint is true', () => {
            const quotaMsg = getAIErrorMessage(new Error('429 quota'), 'Fallback: ${message}', {
                adminHint: true,
            });
            expect(quotaMsg).toContain('upgrade Gemini API billing limits');

            const configMsg = getAIErrorMessage(new Error('500 not configured'), 'Fallback: ${message}', {
                adminHint: true,
            });
            expect(configMsg).toContain('GEMINI_API_KEY');
            expect(configMsg).toContain('Vercel');
        });

        it('interpolates fallback message or unknown error for unmatched errors', () => {
            expect(getAIErrorMessage(new Error('Boom'), 'Failed: ${message}')).toBe('Failed: Boom');
            expect(getAIErrorMessage({}, 'Failed: ${message}')).toBe('Failed: unknown error');
        });
    });

    describe('formatCooldown', () => {
        it('formats seconds as m:ss and clamps negative values', () => {
            expect(formatCooldown(0)).toBe('0:00');
            expect(formatCooldown(5)).toBe('0:05');
            expect(formatCooldown(65)).toBe('1:05');
            expect(formatCooldown(300)).toBe('5:00');
            expect(formatCooldown(-10)).toBe('0:00');
        });
    });

    describe('base64ToFile', () => {
        it('converts a valid base64 string into a File with the expected name and mimeType', () => {
            const payload = btoa('hello world');
            const file = base64ToFile(payload, 'dish.webp', 'image/webp');
            expect(file).toBeInstanceOf(File);
            expect(file.name).toBe('dish.webp');
            expect(file.type).toBe('image/webp');
            expect(file.size).toBe(11);
        });

        it('throws on malformed base64 input', () => {
            expect(() => base64ToFile('%%%not-valid-base64%%%', 'bad.png')).toThrow();
        });
    });

    describe('getFileExtension', () => {
        it('maps known image mime types and defaults to png', () => {
            expect(getFileExtension('image/jpeg')).toBe('jpg');
            expect(getFileExtension('image/webp')).toBe('webp');
            expect(getFileExtension('image/png')).toBe('png');
            expect(getFileExtension()).toBe('png');
            expect(getFileExtension('image/gif')).toBe('png');
        });
    });

    describe('getDefaultImageForCategory', () => {
        it('returns category image or falls back to Main/Generic', () => {
            expect(getDefaultImageForCategory('Dessert')).toBe(CATEGORY_IMAGES.Dessert);
            expect(getDefaultImageForCategory(undefined)).toBe(CATEGORY_IMAGES.Main);
            expect(getDefaultImageForCategory('UnknownCategory')).toBe(CATEGORY_IMAGES.Generic);
        });
    });
});
