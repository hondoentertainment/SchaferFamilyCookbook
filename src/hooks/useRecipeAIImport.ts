import React, { useState, useEffect, useCallback } from 'react';
import { Recipe } from '../types';
import * as geminiProxy from '../services/geminiProxy';
import type { ToastType } from '../context/UIContext';
import {
    AI_COOLDOWN_MS,
    base64ToFile,
    getAIErrorMessage,
    getFileExtension,
    isQuotaError,
} from '../utils/recipeAIHelpers';

export interface UseRecipeAIImportOptions {
    recipeForm: Partial<Recipe>;
    setRecipeForm: React.Dispatch<React.SetStateAction<Partial<Recipe>>>;
    setRecipeFile: React.Dispatch<React.SetStateAction<File | null>>;
    setImageSourceForCurrent: React.Dispatch<React.SetStateAction<'upload' | 'nano-banana' | null>>;
    setPreviewUrl: React.Dispatch<React.SetStateAction<string | null>>;
    toast: (message: string, type?: ToastType) => void;
    adminHint?: boolean;
    visualSourcingErrorFallback?: string;
}

export interface UseRecipeAIImportResult {
    rawText: string;
    setRawText: React.Dispatch<React.SetStateAction<string>>;
    isMagicLoading: boolean;
    isGeneratingImage: boolean;
    setIsGeneratingImage: React.Dispatch<React.SetStateAction<boolean>>;
    aiCooldownSecondsLeft: number;
    isAICooldownActive: boolean;
    handleAIError: (err: unknown, fallback: string) => void;
    handleMagicImport: () => Promise<void>;
    handleVisualSourcing: () => Promise<void>;
}

const DEFAULT_VISUAL_SOURCING_ERROR =
    'Failed to generate image: ${message}. Try uploading a photo instead.';

export function useRecipeAIImport({
    recipeForm,
    setRecipeForm,
    setRecipeFile,
    setImageSourceForCurrent,
    setPreviewUrl,
    toast,
    adminHint = false,
    visualSourcingErrorFallback = DEFAULT_VISUAL_SOURCING_ERROR,
}: UseRecipeAIImportOptions): UseRecipeAIImportResult {
    const [rawText, setRawText] = useState('');
    const [isMagicLoading, setIsMagicLoading] = useState(false);
    const [isGeneratingImage, setIsGeneratingImage] = useState(false);
    const [aiCooldownUntil, setAiCooldownUntil] = useState<number>(0);
    const [aiCooldownSecondsLeft, setAiCooldownSecondsLeft] = useState(0);

    useEffect(() => {
        if (!aiCooldownUntil) {
            setAiCooldownSecondsLeft(0);
            return;
        }
        const tick = () => {
            const remaining = Math.max(0, Math.ceil((aiCooldownUntil - Date.now()) / 1000));
            setAiCooldownSecondsLeft(remaining);
            if (remaining === 0) setAiCooldownUntil(0);
        };
        tick();
        const timer = window.setInterval(tick, 1000);
        return () => window.clearInterval(timer);
    }, [aiCooldownUntil]);

    const handleAIError = useCallback(
        (err: unknown, fallback: string) => {
            if (isQuotaError(err)) {
                setAiCooldownUntil(Date.now() + AI_COOLDOWN_MS);
            }
            toast(getAIErrorMessage(err, fallback, { adminHint }), 'error');
        },
        [adminHint, toast],
    );

    const handleMagicImport = useCallback(async () => {
        if (!rawText.trim()) return;
        setIsMagicLoading(true);
        try {
            const parsed = await geminiProxy.magicImport(rawText);
            setRecipeForm((prev) => ({ ...prev, ...parsed }));
            setRawText('');
            toast('Magic import successful!', 'success');
        } catch (e: unknown) {
            handleAIError(e, 'AI Analysis failed: ${message}');
        } finally {
            setIsMagicLoading(false);
        }
    }, [handleAIError, rawText, setRecipeForm, toast]);

    const handleVisualSourcing = useCallback(async () => {
        if (!recipeForm.title) return;
        setIsGeneratingImage(true);
        try {
            const { imageBase64, mimeType, imageSource } = await geminiProxy.generateImage(recipeForm);
            let file: File;
            try {
                file = base64ToFile(
                    imageBase64,
                    `recipe-${Date.now()}.${getFileExtension(mimeType)}`,
                    mimeType,
                );
            } catch {
                toast('Failed to process the generated image. Try uploading a photo instead.', 'error');
                return;
            }
            setRecipeFile(file);
            setImageSourceForCurrent(imageSource);
            setPreviewUrl((prev) => {
                if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
                return URL.createObjectURL(file);
            });
        } catch (e: unknown) {
            handleAIError(e, visualSourcingErrorFallback);
        } finally {
            setIsGeneratingImage(false);
        }
    }, [
        handleAIError,
        recipeForm,
        setImageSourceForCurrent,
        setPreviewUrl,
        setRecipeFile,
        toast,
        visualSourcingErrorFallback,
    ]);

    return {
        rawText,
        setRawText,
        isMagicLoading,
        isGeneratingImage,
        setIsGeneratingImage,
        aiCooldownSecondsLeft,
        isAICooldownActive: aiCooldownSecondsLeft > 0,
        handleAIError,
        handleMagicImport,
        handleVisualSourcing,
    };
}
