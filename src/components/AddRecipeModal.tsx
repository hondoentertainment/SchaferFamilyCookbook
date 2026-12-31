import React, { useState, useEffect, useRef } from 'react';
import { Recipe, ContributorProfile, UserProfile } from '../types';
import * as geminiProxy from '../services/geminiProxy';
import { normalizeRecipe } from '../constants';
import { useUI } from '../context/UIContext';
import { useRecipeAIImport } from '../hooks/useRecipeAIImport';
import { formatCooldown, getDefaultImageForCategory } from '../utils/recipeAIHelpers';
import { RecipeEditorFormFields } from './RecipeEditorFormFields';

interface AddRecipeModalProps {
    onAddRecipe: (r: Recipe, file?: File) => Promise<void>;
    onClose: () => void;
    contributors: ContributorProfile[];
    currentUser: UserProfile | null;
}

export const AddRecipeModal: React.FC<AddRecipeModalProps> = ({ onAddRecipe, onClose, contributors, currentUser }) => {
    const { toast } = useUI();
    const [recipeForm, setRecipeForm] = useState<Partial<Recipe>>({ title: '', category: 'Main', ingredients: [], instructions: [], tags: [] });
    const [tagInput, setTagInput] = useState('');
    const [recipeFile, setRecipeFile] = useState<File | null>(null);
    const [imageSourceForCurrent, setImageSourceForCurrent] = useState<'upload' | 'nano-banana' | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [isScanLoading, setIsScanLoading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const {
        rawText,
        setRawText,
        isMagicLoading,
        isGeneratingImage,
        aiCooldownSecondsLeft,
        isAICooldownActive,
        handleAIError,
        handleMagicImport,
        handleVisualSourcing,
    } = useRecipeAIImport({
        recipeForm,
        setRecipeForm,
        setRecipeFile,
        setImageSourceForCurrent,
        setPreviewUrl,
        toast,
    });

    const previewUrlRef = useRef<string | null>(null);

    useEffect(() => {
        if (!recipeFile) {
            setPreviewUrl(null);
            return;
        }
        const url = URL.createObjectURL(recipeFile);
        previewUrlRef.current = url;
        setPreviewUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [recipeFile]);

    // Clean up any lingering object URLs on unmount
    useEffect(() => {
        return () => {
            if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
                URL.revokeObjectURL(previewUrlRef.current);
            }
        };
    }, []);

    const useDefaultImageForForm = () => {
        const defaultImage = getDefaultImageForCategory(recipeForm.category);
        setRecipeFile(null);
        setPreviewUrl(defaultImage);
        setRecipeForm(prev => ({ ...prev, image: defaultImage, imageSource: undefined }));
    };

    const readFileAsBase64 = (file: File): Promise<{ base64: string; mimeType: string }> =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const result = typeof reader.result === 'string' ? reader.result : '';
                const base64 = result.split(',')[1] || '';
                if (!base64) {
                    reject(new Error('Could not read the photo'));
                    return;
                }
                resolve({ base64, mimeType: file.type || 'image/jpeg' });
            };
            reader.onerror = () => reject(reader.error || new Error('Could not read the photo'));
            reader.readAsDataURL(file);
        });

    const handleScanPhoto = async (file: File) => {
        if (file.size > 8 * 1024 * 1024) {
            toast('Photo must be under 8 MB.', 'error');
            return;
        }
        setIsScanLoading(true);
        try {
            const { base64, mimeType } = await readFileAsBase64(file);
            const parsed = await geminiProxy.importFromPhoto(base64, mimeType);
            setRecipeForm(prev => ({ ...prev, ...parsed }));
            toast('Recipe card scanned! Review the fields below before saving.', 'success');
        } catch (e: unknown) {
            handleAIError(e, 'Photo scan failed: ${message}');
        } finally { setIsScanLoading(false); }
    };

    const handleRecipeSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!recipeForm.title?.trim()) {
            toast('Recipe title is required.', 'error');
            return;
        }
        const ingredients = recipeForm.ingredients?.filter(Boolean) ?? [];
        const instructions = recipeForm.instructions?.filter(Boolean) ?? [];
        if (ingredients.length === 0 || instructions.length === 0) {
            toast('Ingredients and instructions are required.', 'error');
            return;
        }
        if (isSubmitting) return;
        setIsSubmitting(true);
        try {
            const imageSource = recipeFile ? (imageSourceForCurrent || 'upload') : recipeForm.imageSource;
            await onAddRecipe(normalizeRecipe({
                ...recipeForm as Recipe,
                id: recipeForm.id || 'r' + Date.now(),
                contributor: recipeForm.contributor || currentUser?.name || 'Family',
                image: recipeForm.image || getDefaultImageForCategory(recipeForm.category),
                imageSource: imageSource || undefined,
                ingredients,
                instructions
            }), recipeFile || undefined);
            toast('Recipe saved', 'success');
            onClose();
        } finally { setIsSubmitting(false); }
    };

    useEffect(() => {
        const onEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onEscape);
        return () => document.removeEventListener('keydown', onEscape);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="add-recipe-modal-title">
            <button
                type="button"
                className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                aria-label="Dismiss dialog backdrop"
                onClick={onClose}
            />
            <div className="relative bg-white rounded-[2rem] md:rounded-[3rem] p-6 md:p-12 border border-stone-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-start mb-6">
                    <h2 id="add-recipe-modal-title" className="text-2xl font-serif italic text-[var(--color-brand)]">Add New Recipe</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-10 h-10 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-500"
                        aria-label="Close"
                    >
                        ✕
                    </button>
                </div>
                <form onSubmit={handleRecipeSubmit} className="space-y-6">
                    <RecipeEditorFormFields
                        idPrefix="add-recipe"
                        recipeForm={recipeForm}
                        setRecipeForm={setRecipeForm}
                        tagInput={tagInput}
                        setTagInput={setTagInput}
                        recipeFile={recipeFile}
                        previewUrl={previewUrl}
                        onSelectImageFile={(f) => {
                            setRecipeFile(f);
                            setImageSourceForCurrent(f ? 'upload' : null);
                        }}
                        onGenerateImage={handleVisualSourcing}
                        onUseDefaultImage={useDefaultImageForForm}
                        isGeneratingImage={isGeneratingImage}
                        isAICooldownActive={isAICooldownActive}
                        aiCooldownSecondsLeft={aiCooldownSecondsLeft}
                        contributors={contributors}
                        currentUser={currentUser}
                        afterImageSlot={
                            <>
                                <div>
                                    <span className="label text-stone-400 ml-2 block mb-1">Scan a recipe card</span>
                                    <div className="relative group">
                                        <label htmlFor="add-recipe-scan-photo" className="block cursor-pointer">
                                            <input
                                                id="add-recipe-scan-photo"
                                                data-testid="add-recipe-scan-photo"
                                                type="file"
                                                accept="image/*"
                                                capture="environment"
                                                disabled={isScanLoading || isAICooldownActive}
                                                onChange={e => {
                                                    const f = e.target.files?.[0] || null;
                                                    e.target.value = '';
                                                    if (f) void handleScanPhoto(f);
                                                }}
                                                className="absolute inset-0 opacity-0 cursor-pointer z-10 w-full h-full disabled:cursor-not-allowed"
                                                aria-label="Scan a recipe card photo"
                                            />
                                            <div className={`w-full py-3 bg-[var(--color-brand)]/10 text-[var(--color-brand)] rounded-2xl label border border-[var(--color-brand)]/20 group-hover:bg-[var(--color-brand)]/20 transition-all text-center ${(isScanLoading || isAICooldownActive) ? 'opacity-50' : ''}`}>
                                                {isAICooldownActive ? `Cooldown ${formatCooldown(aiCooldownSecondsLeft)}` : isScanLoading ? 'Reading card...' : '📷 Photograph a Recipe Card'}
                                            </div>
                                        </label>
                                    </div>
                                    <p className="text-[10px] text-stone-400 ml-2 mt-1">Snap a handwritten card or cookbook page and AI fills in the form.</p>
                                </div>
                                <div>
                                    <label htmlFor="add-recipe-magic" className="label text-stone-400 ml-2 block mb-1">Paste recipe text for AI</label>
                                    <textarea id="add-recipe-magic" placeholder="Paste recipe text here for AI to parse…" className="w-full h-24 p-4 border border-stone-100 rounded-2xl text-base bg-stone-50 outline-none" value={rawText} onChange={(e) => setRawText(e.target.value)} />
                                    <button type="button" onClick={handleMagicImport} disabled={isMagicLoading || !rawText.trim() || isAICooldownActive} className="mt-2 w-full py-3 bg-[var(--color-brand)] text-white rounded-full label disabled:opacity-50">
                                        {isAICooldownActive ? `Cooldown ${formatCooldown(aiCooldownSecondsLeft)}` : isMagicLoading ? 'Analyzing...' : '✨ Organize with AI'}
                                    </button>
                                </div>
                            </>
                        }
                    />
                    <div className="flex gap-4 pt-4">
                        <button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="flex-1 py-4 bg-[var(--color-brand)] text-white rounded-full label shadow-xl disabled:opacity-70 disabled:cursor-not-allowed">
                            {isSubmitting ? 'Saving...' : 'Add Recipe'}
                        </button>
                        <button type="button" onClick={onClose} disabled={isSubmitting} className="flex-1 py-4 border border-stone-200 rounded-full text-[10px] font-black uppercase text-stone-400 disabled:opacity-70">
                            Cancel
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
