import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { JoinCookbookShare } from './JoinCookbookShare';
import { renderWithProviders } from '../test/utils';
import { siteConfig } from '../config/site';

vi.mock('qrcode', () => ({
    toDataURL: vi.fn(async (value: string) => `data:image/png;base64,${encodeURIComponent(value)}`),
}));

describe('JoinCookbookShare', () => {
    const writeText = vi.fn(async () => undefined);
    const share = vi.fn(async () => undefined);

    beforeEach(() => {
        writeText.mockClear();
        share.mockReset();
        share.mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText },
        });
        Object.defineProperty(navigator, 'share', {
            configurable: true,
            value: share,
        });
    });

    afterEach(() => {
        Reflect.deleteProperty(navigator, 'share');
    });

    it('opens from the Me-tab control with the site link, copy, share, and a QR code', async () => {
        renderWithProviders(<JoinCookbookShare />);
        fireEvent.click(screen.getByTestId('join-cookbook-open'));

        const dialog = screen.getByRole('dialog', { name: /join the cookbook/i });
        expect(dialog).toBeInTheDocument();
        expect(screen.getByTestId('join-cookbook-link')).toHaveValue(siteConfig.baseUrl);
        expect(await screen.findByTestId('join-cookbook-qr')).toHaveAttribute('src', expect.stringContaining('data:image/png'));

        fireEvent.click(screen.getByTestId('join-cookbook-copy'));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(siteConfig.baseUrl));
        expect(screen.getByText('Copied')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('join-cookbook-share'));
        await waitFor(() =>
            expect(share).toHaveBeenCalledWith({
                title: siteConfig.siteName,
                text: 'Join the Schafer family cookbook.',
                url: siteConfig.baseUrl,
            }),
        );
    });

    it('closes from Escape and the close button', () => {
        renderWithProviders(<JoinCookbookShare />);
        fireEvent.click(screen.getByTestId('join-cookbook-open'));
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByRole('dialog', { name: /join the cookbook/i })).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('join-cookbook-open'));
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.queryByTestId('join-cookbook-dialog')).not.toBeInTheDocument();
    });

    it('hides Web Share when the browser does not provide it', () => {
        Reflect.deleteProperty(navigator, 'share');
        renderWithProviders(<JoinCookbookShare />);
        fireEvent.click(screen.getByTestId('join-cookbook-open'));
        expect(screen.queryByTestId('join-cookbook-share')).not.toBeInTheDocument();
        expect(screen.getByTestId('join-cookbook-copy')).toBeInTheDocument();
    });

    it('copies the link when system share fails for a reason other than cancel', async () => {
        share.mockRejectedValueOnce(new Error('no share target'));
        renderWithProviders(<JoinCookbookShare />);
        fireEvent.click(screen.getByTestId('join-cookbook-open'));
        fireEvent.click(screen.getByTestId('join-cookbook-share'));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(siteConfig.baseUrl));
    });

    it('leaves the link uncopied when the share sheet is dismissed', async () => {
        share.mockRejectedValueOnce(Object.assign(new Error('cancel'), { name: 'AbortError' }));
        renderWithProviders(<JoinCookbookShare />);
        fireEvent.click(screen.getByTestId('join-cookbook-open'));
        fireEvent.click(screen.getByTestId('join-cookbook-share'));
        await waitFor(() => expect(share).toHaveBeenCalled());
        expect(writeText).not.toHaveBeenCalled();
    });

    it('explains a clipboard failure', async () => {
        writeText.mockRejectedValueOnce(new Error('denied'));
        renderWithProviders(<JoinCookbookShare />);
        fireEvent.click(screen.getByTestId('join-cookbook-open'));
        fireEvent.click(screen.getByTestId('join-cookbook-copy'));
        expect(await screen.findByText(/select the link and copy it manually/i)).toBeInTheDocument();
    });
});
