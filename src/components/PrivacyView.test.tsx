import { describe, expect, it } from 'vitest';
import { renderWithProviders, screen } from '../test/utils';
import { PrivacyView } from './PrivacyView';

describe('PrivacyView', () => {
    it('explains what the cookbook stores and who can see it', () => {
        renderWithProviders(<PrivacyView />);

        expect(screen.getByRole('heading', { name: /privacy & data/i })).toBeInTheDocument();
        expect(screen.getByText(/what this site stores/i)).toBeInTheDocument();
        expect(screen.getByText(/on your device/i)).toBeInTheDocument();
        expect(screen.getByText(/who can see it/i)).toBeInTheDocument();
        expect(screen.getByText(/publicly readable/i)).toBeInTheDocument();
        expect(screen.getByText(/questions/i)).toBeInTheDocument();
    });
});
