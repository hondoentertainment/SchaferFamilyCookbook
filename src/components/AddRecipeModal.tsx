import React, { useState, useEffect, useRef } from 'react';
import { Recipe, ContributorProfile, UserProfile } from '../types';
import * as geminiProxy from '../services/geminiProxy';
import { CATEGORY_IMAGES, RECIPE_CATEGORIES, normalizeRecipe } from '../constants';
import { useUI } from '../context/UIContext';

interface AddRecipeModalProps {
    onAddRecipe: (r: Recipe, file?: File) => Promise<void>;
    onClose: () => void;
    contributors: ContributorProfile[];
    currentUser: UserProfile | null;
}

export const AddRecipeModal: React.FC<AddRecipeModalProps> = ({ onAddRecipe, onClose, contributors, currentUser }) => {
    const { toast } = useUI();
    const AI_COOLDOWN_MS = 5 * 60 * 1000;
    const [recipeForm, setRecipeForm] = useState<Partial<Recipe>>({ title: '', category: 'Main', ingredients: [], instructions: [], tags: [] });
    const [tagInput, setTagInput] = useState('');
    const [recipeFile, setRecipeFile] = useState<File | null>(null);
    const [imageSourceForCurrent, setImageSourceForCurrent] = useState<'upload' | 'nano-banana' | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [rawText, setRawText] = useState('');
    const [importUrl, setImportUrl] = useState('');
    const [isMagicLoading, setIsMagicLoading] = useState(false);
    const [isUrlImporting, setIsUrlImporting] = useState(false);
    const [isScanLoading, setIsScanLoading] = useState(false);
    const [isGeneratingImage, setIsGeneratingImage] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [aiCooldownUntil, setAiCooldownUntil] = useState<number>(0);
    const [aiCooldownSecondsLeft, setAiCooldownSecondsLeft] = useState(0);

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

    const getAIErrorMessage = (err: unknown, fallback: string): string => {
        const msg = (err as Error)?.message || '';
        const lower = msg.toLowerCase();
        if (msg.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
            return 'AI quota is currently exhausted. Try again later or add a manual photo.';
        }
        if (msg.includes('500') || msg.includes('not configured')) return 'AI features are not available. Try uploading a photo manually instead.';
        if (msg.includes('fetch') || msg.includes('network')) return 'Could not reach the AI service. Check your connection and try again.';
        return fallback.replace('${message}', msg || 'unknown error');
    };

    const isQuotaError = (err: unknown): boolean => {
        const msg = ((err as Error)?.message || '').toLowerCase();
        return msg.includes('429') || msg.includes('quota') || msg.includes('rate limit');
    };

    const formatCooldown = (seconds: number): string => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${String(secs).padStart(2, '0')}`;
    };

    const handleAIError = (err: unknown, fallback: string) => {
        if (isQuotaError(err)) setAiCooldownUntil(Date.now() + AI_COOLDOWN_MS);
        toast(getAIErrorMessage(err, fallback), 'error');
    };

    const base64ToFile = (base64: string, filename: string, mimeType: string = 'image/png'): File => {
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
    };

    const getFileExtension = (mimeType: string = 'image/png') => {
        if (mimeType === 'image/jpeg') return 'jpg';
        if (mimeType === 'image/webp') return 'webp';
        return 'png';
    };

    const getDefaultImageForCategory = (category?: string) =>
        CATEGORY_IMAGES[category || 'Main'] || CATEGORY_IMAGES.Generic;

    const useDefaultImageForForm = () => {
        const defaultImage = getDefaultImageForCategory(recipeForm.category);
        setRecipeFile(null);
        setPreviewUrl(defaultImage);
        setRecipeForm(prev => ({ ...prev, image: defaultImage, imageSource: undefined }));
    };

    const handleMagicImport = async () => {
        if (!rawText.trim()) return;
        setIsMagicLoading(true);
        try {
            const parsed = await geminiProxy.magicImport(rawText);
            setRecipeForm(prev => ({ ...prev, ...parsed }));
            setRawText('');
            toast('Magic import successful!', 'success');
        } catch (e: unknown) {
            handleAIError(e, 'AI Analysis failed: ${message}');
        } finally { setIsMagicLoading(false); }
    };

    const handleUrlImport = async () => {
        if (!importUrl.trim() || isUrlImporting) return;
        setIsUrlImporting(true);
        try {
            const parsed = await geminiProxy.importFromUrl(importUrl.trim());
            setRecipeForm(prev => ({ ...prev, ...parsed }));
            setImportUrl('');
            toast('Recipe imported from URL! Review the fields below before saving.', 'success');
        } catch (e: unknown) {
            if (isQuotaError(e)) {
                setAiCooldownUntil(Date.now() + AI_COOLDOWN_MS);
                toast('AI quota is currently exhausted for unstructured pages. Try pasting the recipe text manually instead.', 'error');
            } else {
                const rawMsg = (e as Error)?.message?.trim() || 'Could not import that URL.';
                const guidance = rawMsg.toLowerCase().includes('paste') || rawMsg.toLowerCase().includes('pasting')
                    ? ''
                    : ' Try pasting the recipe text manually instead.';
                toast(`URL import failed: ${rawMsg}${guidance}`, 'error');
            }
        } finally { setIsUrlImporting(false); }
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

    const handleVisualSourcing = async () => {
        if (!recipeForm.title) return;
        setIsGeneratingImage(true);
        try {
            const { imageBase64, mimeType, imageSource } = await geminiProxy.generateImage(recipeForm);
            let file: File;
            try {
                file = base64ToFile(imageBase64, `recipe-${Date.now()}.${getFileExtension(mimeType)}`, mimeType);
            } catch {
                toast('Failed to process the generated image. Try uploading a photo instead.', 'error');
                return;
            }
            setRecipeFile(file);
            setImageSourceForCurrent(imageSource);
            // Revoke previous object URL before creating a new one
            setPreviewUrl(prev => { if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
        } catch (e: unknown) {
            handleAIError(e, 'Failed to generate image: ${message}. Try uploading a photo instead.');
        } finally { setIsGeneratingImage(false); }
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
                image: recipeForm.image || CATEGORY_IMAGES[recipeForm.category || 'Main'] || CATEGORY_IMAGES.Generic,
                imageSource: imageSource || undefined,
                ingredients,
                instructions
            }), recipeFile || undefined);
            toast('Recipe saved', 'success');
            onClose();
        } finally { setIsSubmitting(false); }
    };

    const isAICooldownActive = aiCooldownSecondsLeft > 0;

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
                    <div className="space-y-2">
                        <span className="label text-stone-400 ml-2 block" id="archival-image-label">Archival Image</span>
                        {previewUrl && (
                            <div className="relative w-full h-48 rounded-[2rem] overflow-hidden mb-4 border border-stone-100 shadow-inner">
                                <img
                                    src={previewUrl}
                                    className="w-full h-full object-cover"
                                    alt="Preview"
                                    decoding="async"
                                    onError={(e) => { (e.target as HTMLImageElement).src = getDefaultImageForCategory(recipeForm.category); }}
                                />
                            </div>
                        )}
                        {!previewUrl && (
                            <div className="w-full h-48 rounded-[2rem] mb-4 border border-dashed border-stone-200 bg-stone-50 flex items-center justify-center">
                                <p className="label text-stone-400">Recipe image to be added</p>
                            </div>
                        )}
                        <div className="relative group">
                            <label htmlFor="add-recipe-image-upload" className="block cursor-pointer">
                                <input id="add-recipe-image-upload" type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0] || null; if (f && f.size > 10 * 1024 * 1024) { toast('Image must be under 10 MB.', 'error'); e.target.value = ''; return; } setRecipeFile(f); setImageSourceForCurrent(f ? 'upload' : null); }} className="absolute inset-0 opacity-0 cursor-pointer z-10 w-full h-full" aria-label="Upload recipe image" />
                                <div className="w-full p-4 border-2 border-dashed border-stone-200 rounded-3xl flex items-center justify-center gap-3 text-stone-400 group-hover:border-[var(--color-brand)] transition-all bg-stone-50/30">
                                    <span className="text-lg">📁</span>
                                    <span className="label">{recipeFile ? recipeFile.name : 'Upload Heritage Photo'}</span>
                                </div>
                            </label>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
                            <button type="button" onClick={handleVisualSourcing} disabled={isGeneratingImage || !recipeForm.title || isAICooldownActive} className="w-full py-3 bg-[#A0522D]/10 text-[#A0522D] rounded-2xl label border border-[#A0522D]/20 hover:bg-[#A0522D]/20 transition-all disabled:opacity-50">
                                {isAICooldownActive ? `Cooldown ${formatCooldown(aiCooldownSecondsLeft)}` : isGeneratingImage ? 'Generating...' : '✨ Generate Photo (Imagen)'}
                            </button>
                            <button type="button" onClick={useDefaultImageForForm} className="w-full py-3 bg-stone-100 text-stone-700 rounded-2xl label border border-stone-200 hover:bg-stone-200 transition-all">
                                🖼️ Use Default Image
                            </button>
                        </div>
                    </div>
                    <div>
                        <label htmlFor="add-recipe-url-import" className="label text-stone-400 ml-2 block mb-1">Import from a recipe URL</label>
                        <div className="flex flex-col sm:flex-row gap-2">
                            <input
                                id="add-recipe-url-import"
                                type="url"
                                placeholder="https://example.com/recipe…"
                                className="flex-1 p-4 border border-stone-200 rounded-2xl text-base bg-stone-50 outline-none focus:ring-2 focus:ring-[var(--color-brand)]/20"
                                value={importUrl}
                                onChange={(e) => setImportUrl(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (importUrl.trim() && !isUrlImporting) {
                                            void handleUrlImport();
                                        }
                                    }
                                }}
                            />
                            <button
                                type="button"
                                onClick={handleUrlImport}
                                disabled={isUrlImporting || !importUrl.trim()}
                                className="px-5 py-3 bg-[#A0522D] text-white rounded-2xl label shadow-md hover:opacity-95 transition-all disabled:opacity-50 whitespace-nowrap"
                            >
                                {isUrlImporting ? 'Importing…' : '🔗 Import from URL'}
                            </button>
                        </div>
                        <p className="text-[10px] text-stone-400 ml-2 mt-1">Paste a recipe webpage link to pull ingredients and steps automatically.</p>
                    </div>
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
                    <div>
                        <label htmlFor="add-recipe-title-input" className="label text-stone-400 ml-2 block mb-1">Recipe Title</label>
                        <input id="add-recipe-title-input" placeholder="Recipe Title" className="w-full p-4 border border-stone-200 rounded-2xl text-base outline-none focus:ring-2 focus:ring-[var(--color-brand)]/20" value={recipeForm.title} onChange={e => setRecipeForm({ ...recipeForm, title: e.target.value })} required />
                    </div>
                    <div>
                        <label htmlFor="add-recipe-contributor" className="label text-stone-400 ml-2">Contributed By</label>
                        <select id="add-recipe-contributor" className="w-full p-4 border border-stone-200 rounded-2xl text-base bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20 mt-1" value={recipeForm.contributor || currentUser?.name || ''} onChange={e => setRecipeForm({ ...recipeForm, contributor: e.target.value })}>
                            <option value={currentUser?.name || 'Me'}>{currentUser?.name || 'Me'} (you)</option>
                            {contributors.filter(c => c.name !== currentUser?.name).map(c => (
                                <option key={c.id} value={c.name}>{c.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div>
                            <label htmlFor="add-recipe-category" className="sr-only">Category</label>
                            <select id="add-recipe-category" className="p-4 border border-stone-200 rounded-2xl text-base bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full" value={recipeForm.category} onChange={e => setRecipeForm({ ...recipeForm, category: e.target.value as Recipe['category'] })}>
                                {RECIPE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="add-recipe-preptime" className="sr-only">Prep time</label>
                            <input id="add-recipe-preptime" placeholder="Prep (e.g. 15 min)" className="p-4 border border-stone-200 rounded-2xl text-base focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full" value={recipeForm.prepTime || ''} onChange={e => setRecipeForm({ ...recipeForm, prepTime: e.target.value })} />
                        </div>
                        <div>
                            <label htmlFor="add-recipe-cooktime" className="sr-only">Cook Time</label>
                            <input id="add-recipe-cooktime" placeholder="Cook (e.g. 30 min)" className="p-4 border border-stone-200 rounded-2xl text-base focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full" value={recipeForm.cookTime || ''} onChange={e => setRecipeForm({ ...recipeForm, cookTime: e.target.value })} />
                        </div>
                        <div>
                            <label htmlFor="add-recipe-calories" className="sr-only">Calories</label>
                            <input id="add-recipe-calories" type="number" placeholder="Calories" className="p-4 border border-stone-200 rounded-2xl text-base focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full" value={recipeForm.calories || ''} onChange={e => setRecipeForm({ ...recipeForm, calories: parseInt(e.target.value) || 0 })} />
                        </div>
                    </div>
                    <div>
                        <label htmlFor="add-recipe-ingredients" className="label text-stone-400 ml-2 block mb-1">Ingredients (one per line)</label>
                        <textarea id="add-recipe-ingredients" placeholder="Ingredients (one per line)" className="w-full h-32 p-4 border border-stone-200 rounded-2xl text-base bg-stone-50 focus:ring-2 focus:ring-[var(--color-brand)]/20" value={recipeForm.ingredients?.join('\n')} onChange={e => setRecipeForm({ ...recipeForm, ingredients: e.target.value.split('\n') })} required />
                    </div>
                    <div>
                        <label htmlFor="add-recipe-instructions" className="label text-stone-400 ml-2 block mb-1">Instructions (one per line)</label>
                        <textarea id="add-recipe-instructions" placeholder="Instructions (one per line)" className="w-full h-48 p-4 border border-stone-200 rounded-2xl text-base bg-stone-50 focus:ring-2 focus:ring-[var(--color-brand)]/20" value={recipeForm.instructions?.join('\n')} onChange={e => setRecipeForm({ ...recipeForm, instructions: e.target.value.split('\n') })} required />
                    </div>
                    <div>
                        <label htmlFor="add-recipe-notes" className="label text-stone-400 ml-2">Heirloom Notes (optional)</label>
                        <textarea id="add-recipe-notes" placeholder="Add any special memories or tips…" className="w-full h-24 p-4 border border-[var(--color-brand)]/20 rounded-2xl text-base bg-[var(--color-brand)]/5 focus:ring-2 focus:ring-[var(--color-brand)]/20 italic mt-1" value={recipeForm.notes || ''} onChange={e => setRecipeForm({ ...recipeForm, notes: e.target.value })} />
                    </div>
                    <div className="space-y-2">
                        <label htmlFor="add-recipe-tag-input" className="label text-stone-400 ml-2">Tags (optional)</label>
                        <input
                            id="add-recipe-tag-input"
                            type="text"
                            placeholder="Add tag (e.g. vegetarian) and press Enter"
                            className="w-full p-4 border border-stone-200 rounded-2xl text-base bg-stone-50 focus:ring-2 focus:ring-[var(--color-brand)]/20"
                            value={tagInput}
                            onChange={e => setTagInput(e.target.value)}
                            onKeyDown={e => {
                                if (e.key !== 'Enter') return;
                                e.preventDefault();
                                const trimmed = tagInput.trim().toLowerCase();
                                if (!trimmed) return;
                                const current = recipeForm.tags ?? [];
                                if (current.includes(trimmed) || current.length >= 10) return;
                                setRecipeForm({ ...recipeForm, tags: [...current, trimmed] });
                                setTagInput('');
                            }}
                        />
                        {(recipeForm.tags ?? []).length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-2">
                                {(recipeForm.tags ?? []).map(tag => (
                                    <span
                                        key={tag}
                                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    >
                                        {tag}
                                        <button
                                            type="button"
                                            onClick={() => setRecipeForm({ ...recipeForm, tags: (recipeForm.tags ?? []).filter(t => t !== tag) })}
                                            className="ml-0.5 text-emerald-500 hover:text-emerald-800 focus:outline-none"
                                            aria-label={`Remove tag ${tag}`}
                                        >
                                            ✕
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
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
