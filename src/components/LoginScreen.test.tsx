import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { createMockContributor, createMockRecipe, renderWithProviders } from '../test/utils';
import { LoginScreen } from './LoginScreen';

const contributor = createMockContributor({ id: 'c1', name: 'Alice Schafer' });

function renderLogin(onLogin = vi.fn(), onBrowseGuest = vi.fn()) {
    renderWithProviders(
        <LoginScreen
            contributors={[contributor]}
            recipes={[createMockRecipe({ contributor: 'Alice Schafer' })]}
            gallery={[]}
            trivia={[]}
            recipeCount={12}
            onLogin={onLogin}
            onBrowseGuest={onBrowseGuest}
        />,
    );
    return { onLogin, onBrowseGuest };
}

describe('LoginScreen', () => {
    it('offers a name chooser and guest browse before asking for a name', () => {
        const { onBrowseGuest } = renderLogin();
        expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
        expect(screen.getByText(/12/)).toBeInTheDocument();
        expect(screen.queryByLabelText(/your name/i)).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('login-browse-guest'));
        expect(onBrowseGuest).toHaveBeenCalledTimes(1);
    });

    it('signs in with a typed name and does not autofocus the field', () => {
        const { onLogin } = renderLogin();
        fireEvent.click(screen.getByTestId('login-intent-new'));

        const name = screen.getByLabelText(/your name/i);
        expect(name).not.toHaveAttribute('autofocus');
        fireEvent.change(name, { target: { value: 'Alice Schafer' } });
        expect(screen.getByTestId('login-affiliation-preview')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
        expect(onLogin).toHaveBeenCalledWith('Alice Schafer');
    });

    it('lets a returning member tap their name', () => {
        const { onLogin } = renderLogin();
        fireEvent.click(screen.getByTestId('login-intent-returning'));
        fireEvent.click(screen.getByRole('button', { name: /sign in as alice schafer/i }));
        expect(onLogin).toHaveBeenCalledWith('Alice Schafer');
    });
});
