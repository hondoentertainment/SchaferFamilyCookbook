import React from 'react';
import { Recipe, ContributorProfile, UserProfile } from '../types';
import { RECIPE_CATEGORIES } from '../constants';
import { useUI } from '../context/UIContext';
import {
    MAX_RECIPE_IMAGE_BYTES,
    formatCooldown,
    getDefaultImageForCategory,
} from '../utils/recipeAIHelpers';

export interface RecipeEditorFormFieldsProps {
    idPrefix: string;
    recipeForm: Partial<Recipe>;
    setRecipeForm: React.Dispatch<React.SetStateAction<Partial<Recipe>>>;
    tagInput: string;
    setTagInput: React.Dispatch<React.SetStateAction<string>>;
    recipeFile: File | null;
    previewUrl: string | null;
    onSelectImageFile: (file: File | null) => void;
    onGenerateImage: () => void;
    onUseDefaultImage: () => void;
    isGeneratingImage: boolean;
    isAICooldownActive: boolean;
    aiCooldownSecondsLeft: number;
    contributors: ContributorProfile[];
    currentUser: UserProfile | null;
    /** Optional provenance/status banner rendered above the image preview (e.g. AdminView). */
    imageBannerSlot?: React.ReactNode;
    /** Optional slot rendered after the archival image section and before Recipe Title (e.g. AddRecipeModal photo scan & text import). */
    afterImageSlot?: React.ReactNode;
    /** Optional slot rendered after Tags (e.g. AdminView Featured switch). */
    afterTagsSlot?: React.ReactNode;
    /** Custom label shown inside the file upload dropzone when no file is selected. */
    uploadPromptLabel?: string;
    /** Optional overlay label shown on hover over the image preview. */
    previewHoverLabel?: string;
    /** Custom label shown while Imagen is generating. */
    generatingImageLabel?: string;
}

export const RecipeEditorFormFields: React.FC<RecipeEditorFormFieldsProps> = ({
    idPrefix,
    recipeForm,
    setRecipeForm,
    tagInput,
    setTagInput,
    recipeFile,
    previewUrl,
    onSelectImageFile,
    onGenerateImage,
    onUseDefaultImage,
    isGeneratingImage,
    isAICooldownActive,
    aiCooldownSecondsLeft,
    contributors,
    currentUser,
    imageBannerSlot,
    afterImageSlot,
    afterTagsSlot,
    uploadPromptLabel = 'Upload Heritage Photo',
    previewHoverLabel,
    generatingImageLabel = 'Generating...',
}) => {
    const { toast } = useUI();

    return (
        <>
            <div className="space-y-2">
                <span className="label text-stone-400 ml-2 block" id={`${idPrefix}-archival-image-label`}>
                    Archival Image
                </span>
                {imageBannerSlot}
                {previewUrl && (
                    <div className="relative w-full h-48 rounded-[2rem] overflow-hidden mb-4 border border-stone-100 shadow-inner group">
                        <img
                            src={previewUrl}
                            className="w-full h-full object-cover"
                            alt="Preview"
                            decoding="async"
                            onError={(e) => {
                                (e.target as HTMLImageElement).src = getDefaultImageForCategory(
                                    recipeForm.category,
                                );
                            }}
                        />
                        {previewHoverLabel && (
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <p className="label text-white">{previewHoverLabel}</p>
                            </div>
                        )}
                    </div>
                )}
                {!previewUrl && (
                    <div className="w-full h-48 rounded-[2rem] mb-4 border border-dashed border-stone-200 bg-stone-50 flex items-center justify-center">
                        <p className="label text-stone-400">Recipe image to be added</p>
                    </div>
                )}
                <div className="relative group">
                    <label htmlFor={`${idPrefix}-image-upload`} className="block cursor-pointer">
                        <input
                            id={`${idPrefix}-image-upload`}
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                                const f = e.target.files?.[0] || null;
                                if (f && f.size > MAX_RECIPE_IMAGE_BYTES) {
                                    toast('Image must be under 10 MB.', 'error');
                                    e.target.value = '';
                                    return;
                                }
                                onSelectImageFile(f);
                            }}
                            className="absolute inset-0 opacity-0 cursor-pointer z-10 w-full h-full"
                            aria-label="Upload recipe image"
                        />
                        <div className="w-full p-4 border-2 border-dashed border-stone-200 rounded-3xl flex items-center justify-center gap-3 text-stone-400 group-hover:border-[var(--color-brand)] transition-all bg-stone-50/30">
                            <span className="text-lg">📁</span>
                            <span className="label">{recipeFile ? recipeFile.name : uploadPromptLabel}</span>
                        </div>
                    </label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
                    <button
                        type="button"
                        onClick={onGenerateImage}
                        disabled={isGeneratingImage || !recipeForm.title || isAICooldownActive}
                        className="w-full py-3 bg-[#A0522D]/10 text-[#A0522D] rounded-2xl label border border-[#A0522D]/20 hover:bg-[#A0522D]/20 transition-all disabled:opacity-50"
                    >
                        {isAICooldownActive
                            ? `Cooldown ${formatCooldown(aiCooldownSecondsLeft)}`
                            : isGeneratingImage
                              ? generatingImageLabel
                              : '✨ Generate Photo (Imagen)'}
                    </button>
                    <button
                        type="button"
                        onClick={onUseDefaultImage}
                        className="w-full py-3 bg-stone-100 text-stone-700 rounded-2xl label border border-stone-200 hover:bg-stone-200 transition-all"
                    >
                        🖼️ Use Default Image
                    </button>
                </div>
            </div>

            {afterImageSlot}

            <div>
                <label htmlFor={`${idPrefix}-title`} className="label text-stone-400 ml-2 block mb-1">
                    Recipe Title
                </label>
                <input
                    id={`${idPrefix}-title`}
                    placeholder="Recipe Title"
                    className="w-full p-4 border border-stone-200 rounded-2xl text-base outline-none focus:ring-2 focus:ring-[var(--color-brand)]/20"
                    value={recipeForm.title || ''}
                    onChange={(e) => setRecipeForm({ ...recipeForm, title: e.target.value })}
                    required
                />
            </div>

            <div>
                <label htmlFor={`${idPrefix}-contributor`} className="label text-stone-400 ml-2">
                    Contributed By
                </label>
                <select
                    id={`${idPrefix}-contributor`}
                    className="w-full p-4 border border-stone-200 rounded-2xl text-base bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20 mt-1"
                    value={recipeForm.contributor || currentUser?.name || ''}
                    onChange={(e) => setRecipeForm({ ...recipeForm, contributor: e.target.value })}
                >
                    <option value={currentUser?.name || 'Me'}>{currentUser?.name || 'Me'} (you)</option>
                    {contributors
                        .filter((c) => c.name !== currentUser?.name)
                        .map((c) => (
                            <option key={c.id} value={c.name}>
                                {c.name}
                            </option>
                        ))}
                </select>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                    <label htmlFor={`${idPrefix}-category`} className="sr-only">
                        Category
                    </label>
                    <select
                        id={`${idPrefix}-category`}
                        className="p-4 border border-stone-200 rounded-2xl text-base bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full"
                        value={recipeForm.category || 'Main'}
                        onChange={(e) =>
                            setRecipeForm({ ...recipeForm, category: e.target.value as Recipe['category'] })
                        }
                    >
                        {RECIPE_CATEGORIES.map((c) => (
                            <option key={c}>{c}</option>
                        ))}
                    </select>
                </div>
                <div>
                    <label htmlFor={`${idPrefix}-preptime`} className="sr-only">
                        Prep time
                    </label>
                    <input
                        id={`${idPrefix}-preptime`}
                        placeholder="Prep (e.g. 15 min)"
                        className="p-4 border border-stone-200 rounded-2xl text-base focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full"
                        value={recipeForm.prepTime || ''}
                        onChange={(e) => setRecipeForm({ ...recipeForm, prepTime: e.target.value })}
                    />
                </div>
                <div>
                    <label htmlFor={`${idPrefix}-cooktime`} className="sr-only">
                        Cook Time
                    </label>
                    <input
                        id={`${idPrefix}-cooktime`}
                        placeholder="Cook (e.g. 30 min)"
                        className="p-4 border border-stone-200 rounded-2xl text-base focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full"
                        value={recipeForm.cookTime || ''}
                        onChange={(e) => setRecipeForm({ ...recipeForm, cookTime: e.target.value })}
                    />
                </div>
                <div>
                    <label htmlFor={`${idPrefix}-calories`} className="sr-only">
                        Calories
                    </label>
                    <input
                        id={`${idPrefix}-calories`}
                        type="number"
                        placeholder="Calories"
                        className="p-4 border border-stone-200 rounded-2xl text-base focus:ring-2 focus:ring-[var(--color-brand)]/20 w-full"
                        value={recipeForm.calories || ''}
                        onChange={(e) =>
                            setRecipeForm({ ...recipeForm, calories: parseInt(e.target.value) || 0 })
                        }
                    />
                </div>
            </div>

            <div>
                <label htmlFor={`${idPrefix}-ingredients`} className="label text-stone-400 ml-2 block mb-1">
                    Ingredients (one per line)
                </label>
                <textarea
                    id={`${idPrefix}-ingredients`}
                    placeholder="Ingredients (one per line)"
                    className="w-full h-32 p-4 border border-stone-200 rounded-2xl text-base bg-stone-50 focus:ring-2 focus:ring-[var(--color-brand)]/20"
                    value={recipeForm.ingredients?.join('\n') || ''}
                    onChange={(e) =>
                        setRecipeForm({ ...recipeForm, ingredients: e.target.value.split('\n') })
                    }
                    required
                />
            </div>

            <div>
                <label htmlFor={`${idPrefix}-instructions`} className="label text-stone-400 ml-2 block mb-1">
                    Instructions (one per line)
                </label>
                <textarea
                    id={`${idPrefix}-instructions`}
                    placeholder="Instructions (one per line)"
                    className="w-full h-48 p-4 border border-stone-200 rounded-2xl text-base bg-stone-50 focus:ring-2 focus:ring-[var(--color-brand)]/20"
                    value={recipeForm.instructions?.join('\n') || ''}
                    onChange={(e) =>
                        setRecipeForm({ ...recipeForm, instructions: e.target.value.split('\n') })
                    }
                    required
                />
            </div>

            <div>
                <label htmlFor={`${idPrefix}-notes`} className="label text-stone-400 ml-2">
                    Heirloom Notes (optional)
                </label>
                <textarea
                    id={`${idPrefix}-notes`}
                    placeholder="Add any special memories or tips…"
                    className="w-full h-24 p-4 border border-[var(--color-brand)]/20 rounded-2xl text-base bg-[var(--color-brand)]/5 focus:ring-2 focus:ring-[var(--color-brand)]/20 italic mt-1"
                    value={recipeForm.notes || ''}
                    onChange={(e) => setRecipeForm({ ...recipeForm, notes: e.target.value })}
                />
            </div>

            <div className="space-y-2">
                <label htmlFor={`${idPrefix}-tag-input`} className="label text-stone-400 ml-2">
                    Tags (optional)
                </label>
                <input
                    id={`${idPrefix}-tag-input`}
                    type="text"
                    placeholder="Add tag (e.g. vegetarian) and press Enter"
                    className="w-full p-4 border border-stone-200 rounded-2xl text-base bg-stone-50 focus:ring-2 focus:ring-[var(--color-brand)]/20"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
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
                        {(recipeForm.tags ?? []).map((tag) => (
                            <span
                                key={tag}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                            >
                                {tag}
                                <button
                                    type="button"
                                    onClick={() =>
                                        setRecipeForm({
                                            ...recipeForm,
                                            tags: (recipeForm.tags ?? []).filter((t) => t !== tag),
                                        })
                                    }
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

            {afterTagsSlot}
        </>
    );
};
