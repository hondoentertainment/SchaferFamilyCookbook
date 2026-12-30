import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within, waitFor } from '@testing-library/react';
import { AdminView } from './AdminView';
import * as firebaseCustodianAuth from '../services/firebaseCustodianAuth';
import {
    renderWithProviders,
    createMockRecipe,
    createMockTrivia,
    createMockContributor,
    createMockGalleryItem,
} from '../test/utils';

describe('AdminView', () => {
    const mockOnAddRecipe = vi.fn();
    const mockOnAddGallery = vi.fn();
    const mockOnAddTrivia = vi.fn();
    const mockOnDeleteTrivia = vi.fn();
    const mockOnDeleteRecipe = vi.fn();
    const mockOnUpdateContributor = vi.fn();
    const mockOnEditRecipe = vi.fn();
    const mockClearEditing = vi.fn();

    const defaultProps = {
        editingRecipe: null,
        clearEditing: mockClearEditing,
        recipes: [
            createMockRecipe({ id: 'r1', title: 'Apple Pie', imageSource: 'upload', generatedImageFallback: false, imageApprovalStatus: 'approved' }),
            createMockRecipe({ id: 'r2', title: 'Banana Bread', imageSource: 'upload', generatedImageFallback: false, imageApprovalStatus: 'approved' }),
        ],
        trivia: [createMockTrivia({ id: 't1', question: 'Test?' })],
        contributors: [createMockContributor({ name: 'Alice' })],
        currentUser: {
            id: 'u1',
            name: 'Admin User',
            picture: 'https://example.com/avatar.jpg',
            role: 'admin' as const,
            email: 'admin@test.com',
        },
        dbStats: {
            recipeCount: 2,
            galleryCount: 0,
            triviaCount: 1,
            isCloudActive: false,
            activeProvider: 'local' as const,
        },
        onAddRecipe: mockOnAddRecipe,
        onAddGallery: mockOnAddGallery,
        onAddTrivia: mockOnAddTrivia,
        onDeleteTrivia: mockOnDeleteTrivia,
        onDeleteRecipe: mockOnDeleteRecipe,
        onUpdateContributor: mockOnUpdateContributor,
        onEditRecipe: mockOnEditRecipe,
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('alert', vi.fn());
        vi.stubGlobal('confirm', vi.fn(() => true));
        vi.stubGlobal('URL', {
            createObjectURL: vi.fn(() => 'blob:mock'),
            revokeObjectURL: vi.fn(),
        });
    });

    it('should render Records tab by default with Manage Recipes', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        expect(screen.getAllByText('Manage Recipes').length).toBeGreaterThan(0);
        expect(screen.getByText('Manage Recipes (2)')).toBeInTheDocument();
    });

    it('should render subtabs for Recipes, Gallery, Trivia, Directory', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        expect(screen.getByText('📖 Recipes')).toBeInTheDocument();
        expect(screen.getByText('🖼️ Gallery')).toBeInTheDocument();
        expect(screen.getByText('💡 Trivia')).toBeInTheDocument();
        expect(screen.getByText('👥 Directory')).toBeInTheDocument();
    });

    it('should filter recipes by search', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        const searchInput = screen.getByPlaceholderText('Search recipes...');
        fireEvent.change(searchInput, { target: { value: 'Apple' } });
        expect(screen.getByText('Apple Pie')).toBeInTheDocument();
        expect(screen.queryByText('Banana Bread')).not.toBeInTheDocument();
        expect(screen.getByText(/Manage Recipes \(1 of 2\)/)).toBeInTheDocument();
    });

    it('should show empty state when search has no matches', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.change(screen.getByPlaceholderText('Search recipes...'), { target: { value: 'xyz' } });
        expect(screen.getByText(/No recipes match "xyz"/)).toBeInTheDocument();
    });

    it('should switch to Gallery tab', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.click(screen.getByText('🖼️ Gallery'));
        expect(screen.getAllByText('Family Archive').length).toBeGreaterThan(0);
    });

    it('should switch to Trivia tab', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.click(screen.getByText('💡 Trivia'));
        expect(screen.getAllByText('Family Trivia').length).toBeGreaterThan(0);
    });

    it('should switch to Directory tab', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.click(screen.getByText('👥 Directory'));
        expect(screen.getByText('Family Directory & Avatars')).toBeInTheDocument();
    });

    it('should show recipe form with title and ingredients inputs when editing', () => {
        const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
        renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);
        expect(screen.getByPlaceholderText('Recipe Title')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('Ingredients (one per line)')).toBeInTheDocument();
    });

    it('should call onEditRecipe when Edit is clicked on a recipe', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        const editButtons = screen.getAllByText('Edit');
        fireEvent.click(editButtons[0]);
        expect(mockOnEditRecipe).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Apple Pie' })
        );
    });

    it('should show editing banner when editingRecipe is set', () => {
        const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
        renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);
        expect(screen.getByText('Editing: Apple Pie')).toBeInTheDocument();
        expect(screen.getByText('Cancel Edit')).toBeInTheDocument();
    });

    it('should call clearEditing when Cancel Edit is clicked', () => {
        const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
        renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);
        fireEvent.click(screen.getByText('Cancel Edit'));
        expect(mockClearEditing).toHaveBeenCalled();
    });

    it('should show bulk image buttons', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        expect(screen.getByText('🖼️ Fill Missing (Imagen)')).toBeInTheDocument();
        expect(screen.getByText('🔄 Regenerate All (Imagen)')).toBeInTheDocument();
    });

    it('should show Recipe images progress when recipes are passed', () => {
        const recipesWithMixedImages = [
            createMockRecipe({ id: 'r1', title: 'With Image', image: 'https://example.com/a.jpg', imageSource: 'upload' }),
            createMockRecipe({ id: 'r2', title: 'No Image', image: '', imageSource: undefined }),
            createMockRecipe({ id: 'r3', title: 'With Imagen', image: 'https://example.com/b.jpg', imageSource: 'nano-banana' }),
        ];
        renderWithProviders(<AdminView {...defaultProps} recipes={recipesWithMixedImages} />);
        expect(screen.getByText('Recipe images')).toBeInTheDocument();
        const recipeImagesSection = screen.getByText('Recipe images').closest('div');
        expect(recipeImagesSection).toHaveTextContent(/2 of 3 recipes have images/);
    });

    it('should call onAddRecipe when the recipe form is submitted', async () => {
        const editingRecipe = createMockRecipe({ id: 'r1', title: 'Editing Pie' });
        renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);

        fireEvent.change(screen.getByPlaceholderText('Recipe Title'), { target: { value: 'New Test Recipe' } });
        fireEvent.change(screen.getByPlaceholderText('Ingredients (one per line)'), { target: { value: 'Apple\nSugar' } });
        fireEvent.change(screen.getByPlaceholderText('Instructions (one per line)'), { target: { value: 'Bake it' } });

        fireEvent.click(screen.getByRole('button', { name: /Update Record/i }));

        await waitFor(() => {
            expect(mockOnAddRecipe).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: 'New Test Recipe',
                    ingredients: ['Apple', 'Sugar'],
                    instructions: ['Bake it'],
                }),
                undefined
            );
        });
    });

    it('should call onDeleteRecipe when delete is confirmed', async () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        const deleteButtons = screen.getAllByRole('button', { name: /Delete/i });
        fireEvent.click(deleteButtons[0]);

        const confirmDialogBtn = await screen.findByRole('button', { name: 'Delete' });
        fireEvent.click(confirmDialogBtn);

        await waitFor(() => {
            expect(mockOnDeleteRecipe).toHaveBeenCalledWith('r1');
        });
    });

    it('should call onAddGallery when gallery form is submitted', async () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.click(screen.getByText('🖼️ Gallery'));

        const file = new File(['dummy content'], 'test.png', { type: 'image/png' });
        const input = screen.getByLabelText(/Choose family photo or video to upload/i);
        fireEvent.change(input, { target: { files: [file] } });

        fireEvent.change(screen.getByPlaceholderText(/Caption/i), { target: { value: 'Test Photo' } });
        fireEvent.click(screen.getByRole('button', { name: /Upload Memory/i }));

        expect(mockOnAddGallery).toHaveBeenCalledWith(
            expect.objectContaining({ caption: 'Test Photo' }),
            file
        );
    });

    it('should call onAddTrivia when trivia form is submitted', async () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.click(screen.getByText('💡 Trivia'));

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Who grew up/i), { target: { value: 'Test Question?' } });
        fireEvent.change(screen.getByPlaceholderText('Option 1'), { target: { value: 'A' } });
        fireEvent.change(screen.getByPlaceholderText('Option 2'), { target: { value: 'B' } });
        fireEvent.change(screen.getByPlaceholderText('Correct Answer'), { target: { value: 'A' } });

        fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));

        expect(mockOnAddTrivia).toHaveBeenCalledWith(
            expect.objectContaining({ question: 'Test Question?', options: ['A', 'B', '', ''], answer: 'A' })
        );
    });

    it('should open gallery edit modal, update caption, and call onUpdateGalleryItem', async () => {
        const mockOnUpdateGalleryItem = vi.fn().mockResolvedValue(undefined);
        const mockOnDeleteGalleryItem = vi.fn().mockResolvedValue(undefined);
        const galleryItem = createMockGalleryItem({
            id: 'g1',
            caption: 'Old Caption',
            created_at: '2020-01-15T00:00:00.000Z'
        });
        renderWithProviders(
            <AdminView
                {...defaultProps}
                gallery={[galleryItem]}
                onUpdateGalleryItem={mockOnUpdateGalleryItem}
                onDeleteGalleryItem={mockOnDeleteGalleryItem}
            />
        );
        fireEvent.click(screen.getByText('🖼️ Gallery'));

        // Edit button appears for existing items
        const editBtn = screen.getByRole('button', { name: /Edit "Old Caption"/i });
        fireEvent.click(editBtn);

        // Modal with caption + date inputs
        const dialog = await screen.findByRole('dialog', { name: /Edit Gallery Item/i });
        expect(dialog).toBeInTheDocument();

        const captionInput = screen.getByLabelText(/^Caption$/) as HTMLInputElement;
        expect(captionInput.value).toBe('Old Caption');
        fireEvent.change(captionInput, { target: { value: 'New Caption' } });

        const dateInput = screen.getByLabelText(/^Date$/) as HTMLInputElement;
        expect(dateInput.value).toBe('2020-01-15');

        fireEvent.click(within(dialog).getByRole('button', { name: /^Save$/i }));

        await waitFor(() => {
            expect(mockOnUpdateGalleryItem).toHaveBeenCalledWith(
                'g1',
                expect.objectContaining({ caption: 'New Caption' })
            );
        });
    });

    it('should show Delete button in gallery subtab list and call onDeleteGalleryItem after confirm', async () => {
        const mockOnUpdateGalleryItem = vi.fn().mockResolvedValue(undefined);
        const mockOnDeleteGalleryItem = vi.fn().mockResolvedValue(undefined);
        const galleryItem = createMockGalleryItem({ id: 'g1', caption: 'Bye' });
        renderWithProviders(
            <AdminView
                {...defaultProps}
                gallery={[galleryItem]}
                onUpdateGalleryItem={mockOnUpdateGalleryItem}
                onDeleteGalleryItem={mockOnDeleteGalleryItem}
            />
        );
        fireEvent.click(screen.getByText('🖼️ Gallery'));

        const deleteBtn = screen.getByRole('button', { name: /Delete "Bye"/i });
        fireEvent.click(deleteBtn);

        const confirmBtn = await screen.findByRole('button', { name: 'Delete' });
        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(mockOnDeleteGalleryItem).toHaveBeenCalledWith('g1');
        });
    });

    it('should trigger merge contributors if superadmin', async () => {
        const superAdminUser = { ...defaultProps.currentUser!, name: 'Kyle' };
        renderWithProviders(<AdminView {...defaultProps} currentUser={superAdminUser} />);
        fireEvent.click(screen.getByText('👥 Directory'));

        fireEvent.change(screen.getByPlaceholderText('e.g. Dawn Schafer Tessmer'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. Dawn'), { target: { value: 'New User' } });

        fireEvent.click(screen.getByRole('button', { name: /🔀 Merge/i }));

        const confirmDialogBtn = await screen.findByRole('button', { name: 'Merge' });
        fireEvent.click(confirmDialogBtn);
        // Expect onAddRecipe to be called to update "Test User" recipes to "New User"
        // Wait for the re-save
        await screen.findByText(/Successfully merged 2 recipes/i).catch(() => { });
        expect(mockOnAddRecipe).toHaveBeenCalledWith(
            expect.objectContaining({ contributor: 'New User' })
        );
    });

    it('should show a validation error toast when saving a recipe with an empty title', async () => {
        // Render with an editing recipe so the form is visible
        const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
        renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);

        // Clear the title field, then submit the form directly to bypass HTML5 required constraint
        const titleInput = screen.getByPlaceholderText('Recipe Title');
        fireEvent.change(titleInput, { target: { value: '' } });
        fireEvent.submit(titleInput.closest('form')!);

        // onAddRecipe must NOT have been called
        expect(mockOnAddRecipe).not.toHaveBeenCalled();
        // A toast with the validation message should appear
        await waitFor(() => {
            expect(screen.getByTestId('toast-stack')).toHaveTextContent(/Recipe title is required/i);
        });
    });

    it('should show an error toast when onAddRecipe rejects (Firebase save failure)', async () => {
        mockOnAddRecipe.mockRejectedValueOnce(new Error('permission-denied'));
        const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
        renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);

        fireEvent.change(screen.getByPlaceholderText('Recipe Title'), { target: { value: 'My Recipe' } });
        fireEvent.change(screen.getByPlaceholderText('Ingredients (one per line)'), { target: { value: 'Egg' } });
        fireEvent.change(screen.getByPlaceholderText('Instructions (one per line)'), { target: { value: 'Cook it' } });
        fireEvent.click(screen.getByRole('button', { name: /Update Record/i }));

        // The save call is awaited inside the handler; wait for the toast to appear
        await waitFor(() => {
            expect(screen.getByTestId('toast-stack')).toHaveTextContent(/permission-denied/i);
        });
        // Confirm the app did not crash – the tab headers are still rendered
        expect(screen.getByText('📖 Recipes')).toBeInTheDocument();
    });

    it('should show an error toast when the image upload rejects', async () => {
        mockOnAddRecipe.mockImplementationOnce((_recipe: unknown, file: File | undefined) => {
            if (file) return Promise.reject(new Error('Upload failed'));
            return Promise.resolve();
        });
        const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
        renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);

        // Attach an image file so the handler code path that uploads fires
        const file = new File(['img'], 'photo.png', { type: 'image/png' });
        const imageInput = screen.getByLabelText(/Upload recipe image/i);
        fireEvent.change(imageInput, { target: { files: [file] } });

        fireEvent.change(screen.getByPlaceholderText('Recipe Title'), { target: { value: 'My Recipe' } });
        fireEvent.change(screen.getByPlaceholderText('Ingredients (one per line)'), { target: { value: 'Egg' } });
        fireEvent.change(screen.getByPlaceholderText('Instructions (one per line)'), { target: { value: 'Cook it' } });
        fireEvent.click(screen.getByRole('button', { name: /Update Record/i }));

        await waitFor(() => {
            expect(screen.getByTestId('toast-stack')).toHaveTextContent(/Upload failed/i);
        });
        // App must still be usable after the error
        expect(screen.getByText('📖 Recipes')).toBeInTheDocument();
    });

    it('should call URL.createObjectURL when "Export as JSON" is clicked', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.click(screen.getByText('⬇️ Export as JSON'));
        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    });

    it('should call URL.createObjectURL when "Export as CSV" is clicked', () => {
        renderWithProviders(<AdminView {...defaultProps} />);
        fireEvent.click(screen.getByText('⬇️ Export as CSV'));
        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    });

    describe('Featured recipes', () => {
        it('shows a Featured badge in the Manage Recipes list for featured recipes', () => {
            const recipesWithFeatured = [
                createMockRecipe({ id: 'f1', title: 'Hero Pie', featured: true }),
                createMockRecipe({ id: 'f2', title: 'Plain Bread' }),
            ];
            renderWithProviders(<AdminView {...defaultProps} recipes={recipesWithFeatured} />);
            expect(screen.getByLabelText(/Hero Pie is featured/i)).toBeInTheDocument();
        });

        it('does not show a Featured badge for non-featured recipes', () => {
            renderWithProviders(<AdminView {...defaultProps} />);
            expect(screen.queryByLabelText(/Apple Pie is featured/i)).not.toBeInTheDocument();
            expect(screen.queryByLabelText(/Banana Bread is featured/i)).not.toBeInTheDocument();
        });

        it('renders the Feature on Home/Recipes toggle when editing a recipe', () => {
            const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
            renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);
            const toggle = screen.getByRole('switch', { name: /Feature on Home and Recipes/i });
            expect(toggle).toBeInTheDocument();
            expect(toggle).not.toBeChecked();
        });

        it('initializes the toggle to checked when the editing recipe is already featured', () => {
            const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie', featured: true });
            renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);
            const toggle = screen.getByRole('switch', { name: /Feature on Home and Recipes/i });
            expect(toggle).toBeChecked();
        });

        it('submits featured=true when the toggle is checked and form is saved', async () => {
            const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie' });
            renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);

            const toggle = screen.getByRole('switch', { name: /Feature on Home and Recipes/i });
            fireEvent.click(toggle);
            expect(toggle).toBeChecked();

            fireEvent.change(screen.getByPlaceholderText('Recipe Title'), { target: { value: 'Featured Pie' } });
            fireEvent.change(screen.getByPlaceholderText('Ingredients (one per line)'), { target: { value: 'Apple' } });
            fireEvent.change(screen.getByPlaceholderText('Instructions (one per line)'), { target: { value: 'Bake' } });

            fireEvent.click(screen.getByRole('button', { name: /Update Record/i }));

            await waitFor(() => {
                expect(mockOnAddRecipe).toHaveBeenCalledWith(
                    expect.objectContaining({ title: 'Featured Pie', featured: true }),
                    undefined,
                );
            });
        });

        it('submits featured=false when the toggle is unchecked on a previously featured recipe', async () => {
            const editingRecipe = createMockRecipe({ id: 'r1', title: 'Apple Pie', featured: true });
            renderWithProviders(<AdminView {...defaultProps} editingRecipe={editingRecipe} />);

            const toggle = screen.getByRole('switch', { name: /Feature on Home and Recipes/i });
            expect(toggle).toBeChecked();
            fireEvent.click(toggle);
            expect(toggle).not.toBeChecked();

            fireEvent.change(screen.getByPlaceholderText('Ingredients (one per line)'), { target: { value: 'Apple' } });
            fireEvent.change(screen.getByPlaceholderText('Instructions (one per line)'), { target: { value: 'Bake' } });

            fireEvent.click(screen.getByRole('button', { name: /Update Record/i }));

            await waitFor(() => {
                expect(mockOnAddRecipe).toHaveBeenCalledWith(
                    expect.objectContaining({ featured: false }),
                    undefined,
                );
            });
        });
    });

    describe('Notify Family form', () => {
        it('sends Bearer Firebase ID token (not x-notify-secret) when custodian is signed in', async () => {
            const getTokenSpy = vi
                .spyOn(firebaseCustodianAuth, 'getCustodianIdToken')
                .mockResolvedValue('admin-firebase-jwt');
            const fetchSpy = vi.fn().mockResolvedValue({
                ok: true,
                status: 200,
                json: async () => ({ sent: 3, failed: 0 }),
            });
            vi.stubGlobal('fetch', fetchSpy);

            renderWithProviders(<AdminView {...defaultProps} />);
            fireEvent.click(screen.getByRole('button', { name: /Notify Family/i }));
            fireEvent.click(screen.getByRole('button', { name: /Send Notification/i }));

            await waitFor(() => {
                expect(fetchSpy).toHaveBeenCalledWith(
                    '/api/notify',
                    expect.objectContaining({
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: 'Bearer admin-firebase-jwt',
                        },
                    }),
                );
            });
            expect(screen.getByTestId('toast-stack')).toHaveTextContent(/Notification sent to 3 family members/i);
            getTokenSpy.mockRestore();
        });

        it('shows an error toast and does not call /api/notify when custodian is not signed in', async () => {
            const getTokenSpy = vi
                .spyOn(firebaseCustodianAuth, 'getCustodianIdToken')
                .mockResolvedValue(null);
            const fetchSpy = vi.fn();
            vi.stubGlobal('fetch', fetchSpy);

            renderWithProviders(<AdminView {...defaultProps} />);
            fireEvent.click(screen.getByRole('button', { name: /Notify Family/i }));
            fireEvent.click(screen.getByRole('button', { name: /Send Notification/i }));

            await waitFor(() => {
                expect(screen.getByTestId('toast-stack')).toHaveTextContent(/Sign in with your custodian Google account/i);
            });
            expect(fetchSpy).not.toHaveBeenCalled();
            getTokenSpy.mockRestore();
        });

        it('shows an error toast when /api/notify returns 401 for an expired token', async () => {
            const getTokenSpy = vi
                .spyOn(firebaseCustodianAuth, 'getCustodianIdToken')
                .mockResolvedValue('expired-jwt');
            const fetchSpy = vi.fn().mockResolvedValue({
                ok: false,
                status: 401,
                json: async () => ({ error: 'Invalid or expired authentication token. Please sign in again.' }),
            });
            vi.stubGlobal('fetch', fetchSpy);

            renderWithProviders(<AdminView {...defaultProps} />);
            fireEvent.click(screen.getByRole('button', { name: /Notify Family/i }));
            fireEvent.click(screen.getByRole('button', { name: /Send Notification/i }));

            await waitFor(() => {
                expect(screen.getByTestId('toast-stack')).toHaveTextContent(/Invalid or expired authentication token/i);
            });
            getTokenSpy.mockRestore();
        });
    });
});
