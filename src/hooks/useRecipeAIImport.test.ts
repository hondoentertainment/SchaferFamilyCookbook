import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import type { Recipe } from '../types';
import { useRecipeAIImport } from './useRecipeAIImport';

vi.mock('../services/geminiProxy', () => ({
    magicImport: vi.fn(),
    generateImage: vi.fn(),
}));

import * as geminiProxy from '../services/geminiProxy';

function setupHook(overrides: {
    initialTitle?: string;
    initialPreviewUrl?: string | null;
    adminHint?: boolean;
} = {}) {
    const toast = vi.fn();
    const hook = renderHook(() => {
        const [recipeForm, setRecipeForm] = useState<Partial<Recipe>>({
            title: overrides.initialTitle ?? 'Apple Pie',
            category: 'Dessert',
            ingredients: [],
            instructions: [],
            tags: [],
        });
        const [recipeFile, setRecipeFile] = useState<File | null>(null);
        const [imageSourceForCurrent, setImageSourceForCurrent] = useState<'upload' | 'nano-banana' | null>(null);
        const [previewUrl, setPreviewUrl] = useState<string | null>(overrides.initialPreviewUrl ?? null);

        const ai = useRecipeAIImport({
            recipeForm,
            setRecipeForm,
            setRecipeFile,
            setImageSourceForCurrent,
            setPreviewUrl,
            toast,
            adminHint: overrides.adminHint,
        });

        return {
            ...ai,
            recipeForm,
            recipeFile,
            imageSourceForCurrent,
            previewUrl,
        };
    });

    return { ...hook, toast };
}

describe('useRecipeAIImport', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('URL', {
            createObjectURL: vi.fn(() => 'blob:generated-url'),
            revokeObjectURL: vi.fn(),
        });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('merges parsed fields and clears rawText on successful magic import', async () => {
        (geminiProxy.magicImport as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            title: 'Parsed Lasagna',
            ingredients: ['noodles'],
        });

        const { result, toast } = setupHook();

        act(() => {
            result.current.setRawText('Lasagna recipe text');
        });

        await act(async () => {
            await result.current.handleMagicImport();
        });

        expect(result.current.recipeForm.title).toBe('Parsed Lasagna');
        expect(result.current.recipeForm.ingredients).toEqual(['noodles']);
        expect(result.current.rawText).toBe('');
        expect(result.current.isMagicLoading).toBe(false);
        expect(toast).toHaveBeenCalledWith('Magic import successful!', 'success');
    });

    it('does nothing when handleMagicImport is called with blank rawText', async () => {
        const { result } = setupHook();

        act(() => {
            result.current.setRawText('   ');
        });

        await act(async () => {
            await result.current.handleMagicImport();
        });

        expect(geminiProxy.magicImport).not.toHaveBeenCalled();
    });

    it('starts cooldown countdown on quota errors and clears when timer expires', async () => {
        vi.useFakeTimers();
        const { result, toast } = setupHook({ adminHint: true });

        act(() => {
            result.current.handleAIError(new Error('429 quota exceeded'), 'Fallback: ${message}');
        });

        expect(result.current.isAICooldownActive).toBe(true);
        expect(result.current.aiCooldownSecondsLeft).toBe(300);
        expect(toast).toHaveBeenCalledWith(expect.stringContaining('upgrade Gemini API billing limits'), 'error');

        act(() => {
            vi.advanceTimersByTime(5 * 60 * 1000);
        });

        expect(result.current.isAICooldownActive).toBe(false);
        expect(result.current.aiCooldownSecondsLeft).toBe(0);
    });

    it('generates image, converts base64 to File, and revokes previous blob preview URL', async () => {
        (geminiProxy.generateImage as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            imageBase64: btoa('fake-image-bytes'),
            mimeType: 'image/jpeg',
            imageSource: 'nano-banana',
        });

        const { result } = setupHook({
            initialTitle: 'Grandma Pie',
            initialPreviewUrl: 'blob:old-preview-url',
        });

        await act(async () => {
            await result.current.handleVisualSourcing();
        });

        expect(result.current.recipeFile).toBeInstanceOf(File);
        expect(result.current.recipeFile?.name).toMatch(/\.jpg$/);
        expect(result.current.imageSourceForCurrent).toBe('nano-banana');
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:old-preview-url');
        expect(result.current.previewUrl).toBe('blob:generated-url');
        expect(result.current.isGeneratingImage).toBe(false);
    });

    it('catches malformed base64 payload in handleVisualSourcing and shows an error toast without throwing', async () => {
        (geminiProxy.generateImage as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            imageBase64: '%%%malformed-base64%%%',
            mimeType: 'image/png',
            imageSource: 'nano-banana',
        });

        const { result, toast } = setupHook({
            initialTitle: 'Grandma Pie',
            initialPreviewUrl: 'blob:existing-url',
        });

        await act(async () => {
            await result.current.handleVisualSourcing();
        });

        expect(toast).toHaveBeenCalledWith(
            'Failed to process the generated image. Try uploading a photo instead.',
            'error',
        );
        expect(result.current.recipeFile).toBeNull();
        expect(result.current.previewUrl).toBe('blob:existing-url');
        expect(result.current.isGeneratingImage).toBe(false);
    });

    it('routes generateImage API errors through handleAIError', async () => {
        (geminiProxy.generateImage as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            new Error('fetch failed'),
        );

        const { result, toast } = setupHook({ initialTitle: 'Grandma Pie' });

        await act(async () => {
            await result.current.handleVisualSourcing();
        });

        expect(toast).toHaveBeenCalledWith(
            'Could not reach the AI service. Check your connection and try again.',
            'error',
        );
        expect(result.current.isGeneratingImage).toBe(false);
    });
});
