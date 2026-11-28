import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';

describe('KeyboardShortcutsModal', () => {
    it('renders nothing while closed', () => {
        render(<KeyboardShortcutsModal open={false} onClose={vi.fn()} />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('lists shortcuts and closes from the button, backdrop, and Escape', () => {
        const onClose = vi.fn();
        render(<KeyboardShortcutsModal open onClose={onClose} />);

        expect(screen.getByRole('dialog', { name: /keyboard shortcuts/i })).toBeInTheDocument();
        expect(screen.getByText(/search the cookbook/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /close shortcuts/i }));
        expect(onClose).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: /dismiss shortcuts/i }));
        expect(onClose).toHaveBeenCalledTimes(2);

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(3);
    });
});
