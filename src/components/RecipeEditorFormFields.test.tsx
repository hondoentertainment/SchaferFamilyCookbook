import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import React, { useState } from 'react';
import type { Recipe } from '../types';
import { renderWithProviders, createMockContributor } from '../test/utils';
import { MAX_RECIPE_IMAGE_BYTES } from '../utils/recipeAIHelpers';
import { RecipeEditorFormFields, type RecipeEditorFormFieldsProps } from './RecipeEditorFormFields';

interface WrapperProps extends Partial<RecipeEditorFormFieldsProps> {
    initialForm?: Partial<Recipe>;
}

const Harness: React.FC<WrapperProps> = ({ initialForm, ...overrides }) => {
    const [recipeForm, setRecipeForm] = useState<Partial<Recipe>>(
        initialForm ?? {
            title: 'Test Pie',
            category: 'Main',
            ingredients: ['Apples'],
            instructions: ['Bake'],
            tags: [],
        },
    );
    const [tagInput, setTagInput] = useState('');
    const [recipeFile, setRecipeFile] = useState<File | null>(null);

    return (
        <RecipeEditorFormFields
            idPrefix="test-recipe"
            recipeForm={recipeForm}
            setRecipeForm={setRecipeForm}
            tagInput={tagInput}
            setTagInput={setTagInput}
            recipeFile={recipeFile}
            previewUrl={null}
            onSelectImageFile={(f) => {
                setRecipeFile(f);
                overrides.onSelectImageFile?.(f);
            }}
            onGenerateImage={overrides.onGenerateImage ?? vi.fn()}
            onUseDefaultImage={overrides.onUseDefaultImage ?? vi.fn()}
            isGeneratingImage={overrides.isGeneratingImage ?? false}
            isAICooldownActive={overrides.isAICooldownActive ?? false}
            aiCooldownSecondsLeft={overrides.aiCooldownSecondsLeft ?? 0}
            contributors={[createMockContributor({ id: 'c1', name: 'Alice' })]}
            currentUser={{
                id: 'u1',
                name: 'Test User',
                picture: '',
                role: 'user',
                email: 'test@example.com',
            }}
            imageBannerSlot={overrides.imageBannerSlot}
            afterImageSlot={overrides.afterImageSlot}
            afterTagsSlot={overrides.afterTagsSlot}
            uploadPromptLabel={overrides.uploadPromptLabel}
            previewHoverLabel={overrides.previewHoverLabel}
            generatingImageLabel={overrides.generatingImageLabel}
        />
    );
};

describe('RecipeEditorFormFields', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('wires all form element IDs with the provided idPrefix and renders optional slots', () => {
        renderWithProviders(
            <Harness
                imageBannerSlot={<div data-testid="banner-slot">Provenance Banner</div>}
                afterImageSlot={<div data-testid="after-image-slot">Photo Scan Slot</div>}
                afterTagsSlot={<div data-testid="after-tags-slot">Featured Switch Slot</div>}
            />,
        );

        expect(screen.getByTestId('banner-slot')).toBeInTheDocument();
        expect(screen.getByTestId('after-image-slot')).toBeInTheDocument();
        expect(screen.getByTestId('after-tags-slot')).toBeInTheDocument();

        expect(screen.getByLabelText(/recipe title/i)).toHaveAttribute('id', 'test-recipe-title');
        expect(screen.getByLabelText(/contributed by/i)).toHaveAttribute('id', 'test-recipe-contributor');
        expect(screen.getByLabelText(/category/i)).toHaveAttribute('id', 'test-recipe-category');
        expect(screen.getByLabelText(/ingredients/i)).toHaveAttribute('id', 'test-recipe-ingredients');
        expect(screen.getByLabelText(/instructions/i)).toHaveAttribute('id', 'test-recipe-instructions');
        expect(screen.getByLabelText(/heirloom notes/i)).toHaveAttribute('id', 'test-recipe-notes');
        expect(screen.getByLabelText(/tags/i)).toHaveAttribute('id', 'test-recipe-tag-input');
    });

    it('rejects files larger than 10 MB, shows an error toast, and clears the file input', () => {
        const onSelectImageFile = vi.fn();
        renderWithProviders(<Harness onSelectImageFile={onSelectImageFile} />);

        const input = screen.getByLabelText(/upload recipe image/i) as HTMLInputElement;
        const oversizedFile = new File([new Uint8Array(MAX_RECIPE_IMAGE_BYTES + 1)], 'huge.jpg', {
            type: 'image/jpeg',
        });

        fireEvent.change(input, { target: { files: [oversizedFile] } });

        expect(onSelectImageFile).not.toHaveBeenCalled();
        expect(input.value).toBe('');
        expect(screen.getByTestId('toast-stack')).toHaveTextContent('Image must be under 10 MB.');
    });

    it('accepts valid image files under 10 MB and displays the file name', () => {
        const onSelectImageFile = vi.fn();
        renderWithProviders(<Harness onSelectImageFile={onSelectImageFile} />);

        const input = screen.getByLabelText(/upload recipe image/i);
        const validFile = new File([new Uint8Array(128)], 'pie.jpg', { type: 'image/jpeg' });

        fireEvent.change(input, { target: { files: [validFile] } });

        expect(onSelectImageFile).toHaveBeenCalledWith(validFile);
        expect(screen.getByText('pie.jpg')).toBeInTheDocument();
    });

    it('adds and removes tags via keyboard and chip remove button', () => {
        renderWithProviders(<Harness />);

        const tagInput = screen.getByLabelText(/tags/i);
        fireEvent.change(tagInput, { target: { value: '  Vegetarian  ' } });
        fireEvent.keyDown(tagInput, { key: 'Enter' });

        expect(screen.getByText('vegetarian')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Remove tag vegetarian' }));
        expect(screen.queryByText('vegetarian')).not.toBeInTheDocument();
    });

    it('invokes Imagen generate and default image callbacks', () => {
        const onGenerateImage = vi.fn();
        const onUseDefaultImage = vi.fn();
        renderWithProviders(
            <Harness onGenerateImage={onGenerateImage} onUseDefaultImage={onUseDefaultImage} />,
        );

        fireEvent.click(screen.getByRole('button', { name: /generate photo \(imagen\)/i }));
        fireEvent.click(screen.getByRole('button', { name: /use default image/i }));
        expect(onGenerateImage).toHaveBeenCalledTimes(1);
        expect(onUseDefaultImage).toHaveBeenCalledTimes(1);
    });

    it('disables Imagen generate button and displays formatted cooldown when cooldown is active', () => {
        renderWithProviders(
            <Harness
                isAICooldownActive={true}
                aiCooldownSecondsLeft={95}
            />,
        );
        const cooldownBtn = screen.getByRole('button', { name: /cooldown 1:35/i });
        expect(cooldownBtn).toBeDisabled();
    });
});
