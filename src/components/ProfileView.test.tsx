import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { ProfileView } from './ProfileView';
import { renderWithProviders, createMockRecipe, createMockHistoryEntry, createMockContributor } from '../test/utils';

describe('ProfileView', () => {
    const mockOnUpdateProfile = vi.fn();
    const mockOnEditRecipe = vi.fn();
    const mockUser = createMockContributor({ name: 'Test User', role: 'user' });
    const adminContributor = createMockContributor({ id: 'admin-1', name: 'Admin User', role: 'admin' });

    const defaultProps = {
        currentUser: {
            id: mockUser.id,
            name: mockUser.name,
            picture: mockUser.avatar,
            role: mockUser.role,
            email: mockUser.email,
        },
        userRecipes: [],
        userHistory: [],
        favoriteRecipes: [] as ReturnType<typeof createMockRecipe>[],
        recentRecipes: [] as ReturnType<typeof createMockRecipe>[],
        allRecipes: [] as ReturnType<typeof createMockRecipe>[],
        onViewRecipe: vi.fn(),
        onUpdateProfile: mockOnUpdateProfile,
        onEditRecipe: mockOnEditRecipe,
    };

    const createAdminSectionProps = (overrides = {}) => ({
        editingRecipe: null,
        clearEditing: vi.fn(),
        recipes: [],
        trivia: [],
        contributors: [adminContributor],
        dbStats: {
            recipeCount: 0,
            galleryCount: 0,
            triviaCount: 0,
            isCloudActive: false,
            activeProvider: 'local' as const,
        },
        onAddRecipe: vi.fn().mockResolvedValue(undefined),
        onAddGallery: vi.fn().mockResolvedValue(undefined),
        onAddTrivia: vi.fn().mockResolvedValue(undefined),
        onDeleteTrivia: vi.fn(),
        onDeleteRecipe: vi.fn(),
        onUpdateContributor: vi.fn().mockResolvedValue(undefined),
        onUpdateArchivePhone: vi.fn(),
        onEditRecipe: vi.fn(),
        defaultRecipeIds: [],
        ...overrides,
    });

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('offers Join the cookbook on the Me tab', () => {
        renderWithProviders(<ProfileView {...defaultProps} />);
        expect(screen.getByRole('heading', { name: /join the cookbook/i })).toBeInTheDocument();
        expect(screen.getByTestId('join-cookbook-open')).toBeInTheDocument();
    });

    it('should render user profile with name and avatar', () => {
        renderWithProviders(<ProfileView {...defaultProps} />);
        // Name is shown as a heading until the inline-edit pencil is pressed.
        expect(screen.getByTestId('profile-display-name')).toHaveTextContent('Test User');
        expect(screen.getByAltText('Test User')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /edit display name/i })).toBeInTheDocument();
    });

    it('should show Family Member status for non-admin', () => {
        renderWithProviders(<ProfileView {...defaultProps} />);
        // The label appears both as a subhead and as an aria-labeled badge.
        expect(screen.getAllByText(/Family Member/).length).toBeGreaterThan(0);
        expect(screen.getByLabelText('Family Member')).toBeInTheDocument();
    });

    it('should show Legacy Custodian status for admin', () => {
        renderWithProviders(
            <ProfileView {...defaultProps} currentUser={{ ...defaultProps.currentUser, role: 'admin' }} />
        );
        expect(screen.getAllByText(/Legacy Custodian/).length).toBeGreaterThan(0);
        expect(screen.getByLabelText('Legacy Custodian')).toBeInTheDocument();
    });

    it('should render admin tools inline for admin users', () => {
        renderWithProviders(
            <ProfileView
                {...defaultProps}
                currentUser={{ ...defaultProps.currentUser, role: 'admin' }}
                adminSectionProps={createAdminSectionProps()}
            />
        );

        expect(screen.getByRole('button', { name: /Admin — archive control room/i })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Admin — archive control room/i }));
        expect(screen.getByText('Archive control room')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /open admin tools/i })).toBeInTheDocument();
    });

    it('should scroll to admin tools when an admin edit session is active', async () => {
        const scrollIntoView = vi.fn();
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            value: scrollIntoView,
        });

        renderWithProviders(
            <ProfileView
                {...defaultProps}
                currentUser={{ ...defaultProps.currentUser, role: 'admin' }}
                adminSectionProps={createAdminSectionProps({
                    editingRecipe: createMockRecipe({ title: 'Editing Target' }),
                })}
            />
        );

        await waitFor(() => {
            expect(scrollIntoView).toHaveBeenCalled();
        });
        expect(screen.getAllByText(/Editing: Editing Target/).length).toBeGreaterThan(0);
    });

    it('should display user recipes', () => {
        const recipes = [
            createMockRecipe({ title: 'My Recipe', contributor: 'Test User' }),
        ];
        renderWithProviders(<ProfileView {...defaultProps} userRecipes={recipes} />);
        fireEvent.click(screen.getByRole('tab', { name: /my recipes/i }));
        expect(screen.getByText('My Recipe')).toBeInTheDocument();
    });

    it('should call onEditRecipe when edit button is clicked (admin only)', () => {
        const recipe = createMockRecipe({ title: 'Editable', contributor: 'Test User' });
        const adminProps = { ...defaultProps, currentUser: { ...defaultProps.currentUser, role: 'admin' as const } };
        renderWithProviders(<ProfileView {...adminProps} userRecipes={[recipe]} />);
        fireEvent.click(screen.getByRole('tab', { name: /my recipes/i }));
        fireEvent.click(screen.getByRole('button', { name: /edit recipe/i }));
        expect(mockOnEditRecipe).toHaveBeenCalledWith(recipe);
    });

    it('should show View only for non-admin recipes (no edit button)', () => {
        const recipe = createMockRecipe({ title: 'Editable', contributor: 'Test User' });
        renderWithProviders(<ProfileView {...defaultProps} userRecipes={[recipe]} />);
        fireEvent.click(screen.getByRole('tab', { name: /my recipes/i }));
        expect(screen.getByText('View only')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /edit recipe/i })).not.toBeInTheDocument();
    });

    it('should show empty state for no recipes', () => {
        renderWithProviders(<ProfileView {...defaultProps} />);
        fireEvent.click(screen.getByRole('tab', { name: /my recipes/i }));
        expect(screen.getByText('When you contribute a recipe, it will be added to your family shelf here.')).toBeInTheDocument();
    });

    it('should display history entries', () => {
        const history = [
            createMockHistoryEntry({ itemName: 'Added Recipe', action: 'added', type: 'recipe' }),
        ];
        renderWithProviders(<ProfileView {...defaultProps} userHistory={history} />);
        fireEvent.click(screen.getByRole('tab', { name: /^log/i }));
        expect(screen.getByText(/Added recipe/i)).toBeInTheDocument();
        expect(screen.getByText(/"Added Recipe"/)).toBeInTheDocument();
    });

    it('should call onUpdateProfile when display name is edited inline and saved', async () => {
        mockOnUpdateProfile.mockResolvedValue(undefined);
        renderWithProviders(<ProfileView {...defaultProps} />);

        // Open inline edit
        fireEvent.click(screen.getByRole('button', { name: /edit display name/i }));

        const input = await screen.findByRole('textbox', { name: /display name/i });
        fireEvent.change(input, { target: { value: 'Updated Name' } });
        fireEvent.click(screen.getByRole('button', { name: /save display name/i }));

        await waitFor(() => {
            expect(mockOnUpdateProfile).toHaveBeenCalledWith('Updated Name', expect.any(String));
        });
        await waitFor(() => {
            expect(screen.getByTestId('profile-save-announcement')).toHaveTextContent('Display name updated');
        });
    });

    it('should cancel inline name edit on Escape without calling onUpdateProfile', async () => {
        renderWithProviders(<ProfileView {...defaultProps} />);

        fireEvent.click(screen.getByRole('button', { name: /edit display name/i }));
        const input = await screen.findByRole('textbox', { name: /display name/i });
        fireEvent.change(input, { target: { value: 'Discarded' } });
        fireEvent.keyDown(input, { key: 'Escape' });

        await waitFor(() => {
            expect(screen.queryByRole('textbox', { name: /display name/i })).not.toBeInTheDocument();
        });
        expect(screen.getByTestId('profile-display-name')).toHaveTextContent('Test User');
        expect(mockOnUpdateProfile).not.toHaveBeenCalled();
    });

    it('should render activity stats row with favorites count', () => {
        renderWithProviders(<ProfileView {...defaultProps} />);
        expect(screen.getByText('Recipes Cooked This Month')).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /favorites/i })).toBeInTheDocument();
    });

    it('offers a persistent Add to Home Screen path under Help', () => {
        renderWithProviders(<ProfileView {...defaultProps} />);
        expect(screen.getByTestId('add-to-home-screen-card')).toHaveTextContent(/home screen/i);
    });

    it('should render section headings (Identity, Activity, Preferences, Notifications, Privacy)', () => {
        renderWithProviders(<ProfileView {...defaultProps} />);
        expect(screen.getByRole('heading', { name: /^identity$/i })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /^activity$/i })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /^preferences$/i })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /^notifications$/i })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /privacy/i })).toBeInTheDocument();
    });

    it('should render Collections section with CollectionsView', () => {
        renderWithProviders(
            <ProfileView {...defaultProps} allRecipes={[createMockRecipe({ title: 'Archive Recipe' })]} />,
        );

        expect(screen.getByRole('heading', { name: /📚 Collections/i })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: /Recipe collections/i })).toBeInTheDocument();
        expect(screen.getByText(/Collections \(\d+\)/)).toBeInTheDocument();
    });

    it('closes admin tools and returns to identity when Leave admin tools is clicked', () => {
        const scrollIntoView = vi.fn();
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            value: scrollIntoView,
        });
        const adminProps = createAdminSectionProps();

        renderWithProviders(
            <ProfileView
                {...defaultProps}
                currentUser={{ ...defaultProps.currentUser, role: 'admin' }}
                adminSectionProps={adminProps}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: /Admin — archive control room/i }));
        expect(screen.getByTestId('leave-admin-tools')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('leave-admin-tools'));
        expect(adminProps.clearEditing).toHaveBeenCalled();
        expect(screen.queryByTestId('leave-admin-tools')).not.toBeInTheDocument();
        expect(scrollIntoView).toHaveBeenCalled();
    });
});
