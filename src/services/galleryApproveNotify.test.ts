import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { GalleryItem } from '../types';
import { notifyGalleryApproved } from './galleryApproveNotify';
import { getCustodianIdToken } from './firebaseCustodianAuth';

vi.mock('./firebaseCustodianAuth', () => ({
    getCustodianIdToken: vi.fn(),
}));

const mockFetch = vi.fn();

const sampleItem: GalleryItem = {
    id: 'g1',
    contributor: 'Dawn',
    caption: 'Family picnic',
    url: 'https://example.com/photo.jpg',
    type: 'image',
    status: 'approved',
};

describe('notifyGalleryApproved', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', mockFetch);
        mockFetch.mockReset();
        mockFetch.mockResolvedValue({ ok: true, status: 200 });
        vi.mocked(getCustodianIdToken).mockReset();
    });

    it('no-ops when no custodian is signed in (null ID token)', async () => {
        vi.mocked(getCustodianIdToken).mockResolvedValue(null);
        await notifyGalleryApproved(sampleItem);
        expect(mockFetch).not.toHaveBeenCalled();
    });

    it('no-ops and warns when fetching custodian ID token throws', async () => {
        vi.mocked(getCustodianIdToken).mockRejectedValue(new Error('auth error'));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        await notifyGalleryApproved(sampleItem);

        expect(mockFetch).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledWith('Gallery approve notify auth error:', expect.any(Error));
        warn.mockRestore();
    });

    it('POSTs to /api/notify with Bearer Firebase ID token and no x-notify-secret header', async () => {
        vi.mocked(getCustodianIdToken).mockResolvedValue('firebase-admin-id-token');
        await notifyGalleryApproved(sampleItem);

        expect(mockFetch).toHaveBeenCalledOnce();
        const [url, init] = mockFetch.mock.calls[0] as [string, { method?: string; headers?: Record<string, string>; body?: string }];
        expect(url).toBe('/api/notify');
        expect(init.method).toBe('POST');
        expect(init.headers).toEqual({
            'Content-Type': 'application/json',
            Authorization: 'Bearer firebase-admin-id-token',
        });
        expect(init.headers?.['x-notify-secret']).toBeUndefined();
        const body = JSON.parse(String(init.body));
        expect(body.title).toBe('Your photo is live!');
        expect(body.body).toContain('Family picnic');
        expect(body.userName).toBe('Dawn');
    });

    it('uses fallback caption when item caption is empty', async () => {
        vi.mocked(getCustodianIdToken).mockResolvedValue('firebase-admin-id-token');
        await notifyGalleryApproved({ ...sampleItem, caption: '   ' });

        const body = JSON.parse(String(mockFetch.mock.calls[0]![1]!.body));
        expect(body.body).toContain('Your memory');
    });

    it('logs warning when notify returns non-OK status', async () => {
        vi.mocked(getCustodianIdToken).mockResolvedValue('firebase-admin-id-token');
        mockFetch.mockResolvedValue({ ok: false, status: 500 });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        await notifyGalleryApproved(sampleItem);

        expect(warn).toHaveBeenCalledWith('Gallery approve notify failed:', 500);
        warn.mockRestore();
    });

    it('logs warning when fetch throws', async () => {
        vi.mocked(getCustodianIdToken).mockResolvedValue('firebase-admin-id-token');
        mockFetch.mockRejectedValue(new Error('network'));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        await notifyGalleryApproved(sampleItem);

        expect(warn).toHaveBeenCalledWith('Gallery approve notify error:', expect.any(Error));
        warn.mockRestore();
    });
});
