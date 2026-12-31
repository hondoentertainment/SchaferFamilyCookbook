import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { AddRecipeModal } from './AddRecipeModal';
import { renderWithProviders, createMockContributor } from '../test/utils';

// Mock geminiProxy so AI calls never hit the network
vi.mock('../services/geminiProxy', () => ({
    magicImport: vi.fn(),
    generateImage: vi.fn(),
    generateContent: vi.fn(),
    importFromPhoto: vi.fn(),
    importFromUrl: vi.fn(),
}));

import * as geminiProxy from '../services/geminiProxy';

const defaultProps = {
    onAddRecipe: vi.fn(),
    onClose: vi.fn(),
    contributors: [createMockContributor({ name: 'Alice' }), createMockContributor({ id: 'c2', name: 'Bob' })],
    currentUser: {
        id: 'u1',
        name: 'Test User',
        picture: '',
        role: 'user' as const,
        email: 'test@example.com',
    },
};

describe('AddRecipeModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('URL', {
            createObjectURL: vi.fn(() => 'blob:mock-url'),
            revokeObjectURL: vi.fn(),
        });
    });

    // --- Rendering ---

    it('renders the modal title', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByText('Add New Recipe')).toBeInTheDocument();
    });

    it('renders title input with label', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByLabelText(/recipe title/i)).toBeInTheDocument();
    });

    it('renders category select with label', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByLabelText(/category/i)).toBeInTheDocument();
    });

    it('renders ingredients textarea with label', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByLabelText(/ingredients/i)).toBeInTheDocument();
    });

    it('renders instructions textarea with label', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByLabelText(/instructions/i)).toBeInTheDocument();
    });

    it('renders the AI magic import textarea and button', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByLabelText(/paste recipe text for ai/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /organize with ai/i })).toBeInTheDocument();
    });

    it('renders Cancel and Add Recipe buttons', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByRole('button', { name: /add recipe/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    });

    // --- Submit button state ---

    it('AI Organize button is disabled when magic import textarea is empty', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const aiBtn = screen.getByRole('button', { name: /organize with ai/i });
        expect(aiBtn).toBeDisabled();
    });

    it('AI Organize button becomes enabled after typing in the magic import textarea', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const textarea = screen.getByLabelText(/paste recipe text for ai/i);
        fireEvent.change(textarea, { target: { value: 'Some recipe text' } });
        expect(screen.getByRole('button', { name: /organize with ai/i })).toBeEnabled();
    });

    // --- onClose callbacks ---

    it('calls onClose when the close (✕) button is clicked', () => {
        const onClose = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: /close/i }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('calls onClose when the Cancel button is clicked', () => {
        const onClose = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('calls onClose when Escape key is pressed', () => {
        const onClose = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onClose={onClose} />);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    // --- Form submit with required fields ---

    it('calls onAddRecipe with correct data when form is filled and submitted', async () => {
        const onAddRecipe = vi.fn().mockResolvedValue(undefined);
        const onClose = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onAddRecipe={onAddRecipe} onClose={onClose} />);

        fireEvent.change(screen.getByLabelText(/recipe title/i), { target: { value: 'Grandma Pie' } });
        fireEvent.change(screen.getByLabelText(/ingredients/i), { target: { value: 'Apples\nSugar' } });
        fireEvent.change(screen.getByLabelText(/instructions/i), { target: { value: 'Mix and bake' } });

        fireEvent.submit(screen.getByRole('button', { name: /add recipe/i }).closest('form')!);

        await waitFor(() => {
            expect(onAddRecipe).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: 'Grandma Pie',
                    ingredients: ['Apples', 'Sugar'],
                    instructions: ['Mix and bake'],
                }),
                undefined
            );
        });
    });

    it('calls onClose after successful submit', async () => {
        const onAddRecipe = vi.fn().mockResolvedValue(undefined);
        const onClose = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onAddRecipe={onAddRecipe} onClose={onClose} />);

        fireEvent.change(screen.getByLabelText(/recipe title/i), { target: { value: 'Grandma Pie' } });
        fireEvent.change(screen.getByLabelText(/ingredients/i), { target: { value: 'Apples' } });
        fireEvent.change(screen.getByLabelText(/instructions/i), { target: { value: 'Bake it' } });

        fireEvent.submit(screen.getByRole('button', { name: /add recipe/i }).closest('form')!);

        await waitFor(() => {
            expect(onClose).toHaveBeenCalled();
        });
    });

    it('does not call onAddRecipe when title is missing', async () => {
        const onAddRecipe = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onAddRecipe={onAddRecipe} />);

        fireEvent.change(screen.getByLabelText(/ingredients/i), { target: { value: 'Apples' } });
        fireEvent.change(screen.getByLabelText(/instructions/i), { target: { value: 'Bake it' } });

        fireEvent.submit(screen.getByRole('button', { name: /add recipe/i }).closest('form')!);

        await waitFor(() => {
            expect(onAddRecipe).not.toHaveBeenCalled();
        });
    });

    it('does not call onAddRecipe when ingredients are missing', async () => {
        const onAddRecipe = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onAddRecipe={onAddRecipe} />);

        fireEvent.change(screen.getByLabelText(/recipe title/i), { target: { value: 'Grandma Pie' } });
        fireEvent.change(screen.getByLabelText(/instructions/i), { target: { value: 'Bake it' } });

        fireEvent.submit(screen.getByRole('button', { name: /add recipe/i }).closest('form')!);

        await waitFor(() => {
            expect(onAddRecipe).not.toHaveBeenCalled();
        });
    });

    it('does not call onAddRecipe when instructions are missing', async () => {
        const onAddRecipe = vi.fn();
        renderWithProviders(<AddRecipeModal {...defaultProps} onAddRecipe={onAddRecipe} />);

        fireEvent.change(screen.getByLabelText(/recipe title/i), { target: { value: 'Grandma Pie' } });
        fireEvent.change(screen.getByLabelText(/ingredients/i), { target: { value: 'Apples' } });

        fireEvent.submit(screen.getByRole('button', { name: /add recipe/i }).closest('form')!);

        await waitFor(() => {
            expect(onAddRecipe).not.toHaveBeenCalled();
        });
    });

    // --- Category selection ---

    it('category select defaults to Main', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const select = screen.getByLabelText(/category/i) as HTMLSelectElement;
        expect(select.value).toBe('Main');
    });

    it('can change category', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const select = screen.getByLabelText(/category/i) as HTMLSelectElement;
        fireEvent.change(select, { target: { value: 'Dessert' } });
        expect(select.value).toBe('Dessert');
    });

    // --- AI Magic Import ---

    it('shows loading state (Analyzing...) while magic import is pending', async () => {
        let resolve!: (v: Record<string, unknown>) => void;
        (geminiProxy.magicImport as ReturnType<typeof vi.fn>).mockReturnValueOnce(
            new Promise<Record<string, unknown>>((r) => { resolve = r; })
        );

        renderWithProviders(<AddRecipeModal {...defaultProps} />);

        fireEvent.change(screen.getByLabelText(/paste recipe text for ai/i), { target: { value: 'Lasagna recipe' } });
        fireEvent.click(screen.getByRole('button', { name: /organize with ai/i }));

        await waitFor(() => {
            expect(screen.getByRole('button', { name: /analyzing/i })).toBeInTheDocument();
        });

        // Clean up by resolving the promise
        resolve({ title: 'Lasagna' });
    });

    it('populates form fields after successful magic import', async () => {
        (geminiProxy.magicImport as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            title: 'Magic Lasagna',
            ingredients: ['noodles', 'cheese'],
            instructions: ['Boil', 'Layer', 'Bake'],
        });

        renderWithProviders(<AddRecipeModal {...defaultProps} />);

        fireEvent.change(screen.getByLabelText(/paste recipe text for ai/i), { target: { value: 'Lasagna recipe text' } });
        fireEvent.click(screen.getByRole('button', { name: /organize with ai/i }));

        await waitFor(() => {
            const titleInput = screen.getByLabelText(/recipe title/i) as HTMLInputElement;
            expect(titleInput.value).toBe('Magic Lasagna');
        });
    });

    it('shows an error when magic import rejects with a network error', async () => {
        (geminiProxy.magicImport as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            new Error('fetch failed: network error')
        );

        renderWithProviders(<AddRecipeModal {...defaultProps} />);

        fireEvent.change(screen.getByLabelText(/paste recipe text for ai/i), { target: { value: 'Some text' } });
        fireEvent.click(screen.getByRole('button', { name: /organize with ai/i }));

        await waitFor(() => {
            expect(screen.getByTestId('toast-stack')).toBeInTheDocument();
        });
    });

    it('disables AI button during cooldown after a quota error', async () => {
        (geminiProxy.magicImport as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            new Error('429 quota exceeded')
        );

        renderWithProviders(<AddRecipeModal {...defaultProps} />);

        fireEvent.change(screen.getByLabelText(/paste recipe text for ai/i), { target: { value: 'Some text' } });
        fireEvent.click(screen.getByRole('button', { name: /organize with ai/i }));

        // Two buttons show cooldown (Generate Photo + Organize with AI); both should be disabled
        await waitFor(() => {
            const cooldownBtns = screen.getAllByRole('button', { name: /cooldown/i });
            expect(cooldownBtns.length).toBeGreaterThanOrEqual(1);
            cooldownBtns.forEach((btn) => expect(btn).toBeDisabled());
        });
    });

    // --- Scan a recipe card (photo import) ---

    const makePhotoFile = (name = 'card.jpg', type = 'image/jpeg', bytes = 64) =>
        new File([new Uint8Array(bytes)], name, { type });

    it('renders the scan-a-recipe-card input', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByTestId('add-recipe-scan-photo')).toBeInTheDocument();
        expect(screen.getByLabelText(/scan a recipe card photo/i)).toBeInTheDocument();
    });

    it('populates form fields after a successful photo scan', async () => {
        (geminiProxy.importFromPhoto as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            title: "Grandma's Rolls",
            ingredients: ['flour', 'yeast'],
            instructions: ['Knead', 'Rise', 'Bake'],
        });

        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        fireEvent.change(screen.getByTestId('add-recipe-scan-photo'), {
            target: { files: [makePhotoFile()] },
        });

        await waitFor(() => {
            const titleInput = screen.getByLabelText(/recipe title/i) as HTMLInputElement;
            expect(titleInput.value).toBe("Grandma's Rolls");
        });
        const [base64Arg, mimeArg] = (geminiProxy.importFromPhoto as ReturnType<typeof vi.fn>).mock.calls[0];
        expect(typeof base64Arg).toBe('string');
        expect(base64Arg.length).toBeGreaterThan(0);
        expect(mimeArg).toBe('image/jpeg');
    });

    it('rejects photos over 8 MB without calling the API', async () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const bigFile = makePhotoFile('big.jpg', 'image/jpeg', 8 * 1024 * 1024 + 1);
        fireEvent.change(screen.getByTestId('add-recipe-scan-photo'), {
            target: { files: [bigFile] },
        });

        await waitFor(() => {
            expect(screen.getByTestId('toast-stack')).toBeInTheDocument();
        });
        expect(geminiProxy.importFromPhoto).not.toHaveBeenCalled();
    });

    it('shows an error toast when the photo scan fails', async () => {
        (geminiProxy.importFromPhoto as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            new Error('fetch failed: network error')
        );

        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        fireEvent.change(screen.getByTestId('add-recipe-scan-photo'), {
            target: { files: [makePhotoFile()] },
        });

        await waitFor(() => {
            expect(screen.getByTestId('toast-stack')).toBeInTheDocument();
        });
        const titleInput = screen.getByLabelText(/recipe title/i) as HTMLInputElement;
        expect(titleInput.value).toBe('');
    });

    it('starts the AI cooldown when the photo scan hits a quota error', async () => {
        (geminiProxy.importFromPhoto as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            new Error('429 quota exceeded')
        );

        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        fireEvent.change(screen.getByTestId('add-recipe-scan-photo'), {
            target: { files: [makePhotoFile()] },
        });

        await waitFor(() => {
            const cooldownBtns = screen.getAllByRole('button', { name: /cooldown/i });
            expect(cooldownBtns.length).toBeGreaterThanOrEqual(1);
        });
        expect(screen.getByTestId('add-recipe-scan-photo')).toBeDisabled();
    });

    // --- URL Import ---

    it('renders the Import from URL input and button', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        expect(screen.getByLabelText(/import from a recipe url/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /import from url/i })).toBeDisabled();
    });

    it('enables Import from URL button when a URL is entered and shows loading state', async () => {
        let resolve!: (v: Record<string, unknown>) => void;
        (geminiProxy.importFromUrl as ReturnType<typeof vi.fn>).mockReturnValueOnce(
            new Promise<Record<string, unknown>>((r) => { resolve = r; })
        );

        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const urlInput = screen.getByLabelText(/import from a recipe url/i);
        fireEvent.change(urlInput, { target: { value: 'https://example.com/blueberry-muffins' } });
        const importBtn = screen.getByRole('button', { name: /import from url/i });
        expect(importBtn).toBeEnabled();

        fireEvent.click(importBtn);

        await waitFor(() => {
            expect(screen.getByRole('button', { name: /importing/i })).toBeDisabled();
        });

        resolve({ title: 'Blueberry Muffins' });
        await waitFor(() => {
            expect(screen.getByRole('button', { name: /import from url/i })).toBeInTheDocument();
        });
    });

    it('populates form fields and clears the URL input after successful URL import', async () => {
        (geminiProxy.importFromUrl as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            title: 'Classic Banana Bread',
            category: 'Bread',
            prepTime: '15 min',
            cookTime: '1 hr',
            calories: 240,
            ingredients: ['3 ripe bananas', '2 cups flour'],
            instructions: ['Mash bananas', 'Fold in flour', 'Bake at 350F'],
        });

        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const urlInput = screen.getByLabelText(/import from a recipe url/i) as HTMLInputElement;
        fireEvent.change(urlInput, { target: { value: '  https://example.com/banana-bread  ' } });
        fireEvent.click(screen.getByRole('button', { name: /import from url/i }));

        await waitFor(() => {
            expect((screen.getByLabelText(/recipe title/i) as HTMLInputElement).value).toBe('Classic Banana Bread');
        });
        expect(geminiProxy.importFromUrl).toHaveBeenCalledWith('https://example.com/banana-bread');
        expect((screen.getByLabelText(/category/i) as HTMLSelectElement).value).toBe('Bread');
        expect((screen.getByLabelText(/prep time/i) as HTMLInputElement).value).toBe('15 min');
        expect((screen.getByLabelText(/cook time/i) as HTMLInputElement).value).toBe('1 hr');
        expect((screen.getByLabelText(/ingredients/i) as HTMLTextAreaElement).value).toBe('3 ripe bananas\n2 cups flour');
        expect((screen.getByLabelText(/instructions/i) as HTMLTextAreaElement).value).toBe('Mash bananas\nFold in flour\nBake at 350F');
        expect(urlInput.value).toBe('');
    });

    it('shows an actionable error toast guiding manual paste when URL import fails', async () => {
        (geminiProxy.importFromUrl as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            new Error('Local and internal network addresses cannot be imported.')
        );

        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        fireEvent.change(screen.getByLabelText(/import from a recipe url/i), {
            target: { value: 'http://localhost:8080/secret' },
        });
        fireEvent.click(screen.getByRole('button', { name: /import from url/i }));

        await waitFor(() => {
            const toastStack = screen.getByTestId('toast-stack');
            expect(toastStack).toHaveTextContent(/Local and internal network addresses cannot be imported/i);
            expect(toastStack).toHaveTextContent(/pasting the recipe text manually/i);
        });
    });

    // --- Accessibility ---

    it('all primary inputs have associated labels', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);

        expect(screen.getByLabelText(/recipe title/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/ingredients/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/instructions/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/paste recipe text for ai/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/contributed by/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/heirloom notes/i)).toBeInTheDocument();
    });

    it('modal has role="dialog" with aria-modal and a labelled title', () => {
        renderWithProviders(<AddRecipeModal {...defaultProps} />);
        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).toHaveAttribute('aria-labelledby', 'add-recipe-modal-title');
    });
});
