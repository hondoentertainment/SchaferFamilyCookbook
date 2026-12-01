import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryShareStore, setShareTargetStore } from './shareTarget';
import { useGalleryShare } from './useGalleryShare';

function installLocation(url: string) {
    const parsed = new URL(url);
    window.history.replaceState(null, '', `${parsed.pathname}${parsed.search}${parsed.hash}`);
}

describe('useGalleryShare', () => {
    afterEach(() => {
        setShareTargetStore(createMemoryShareStore());
        installLocation('https://cookbook.example/');
    });

    it('keeps a shared photo and asks for sign-in when nobody is signed in', async () => {
        const store = createMemoryShareStore();
        setShareTargetStore(store);
        const file = new File(['pixels'], 'waiting.jpg', { type: 'image/jpeg' });
        await store.save({
            files: [{ name: file.name, type: file.type, buffer: await file.arrayBuffer() }],
            caption: 'Keep me',
            savedAt: 1,
        });
        installLocation('https://cookbook.example/?galleryShare=1#gallery');
        const onOpenGallery = vi.fn();

        const { result } = renderHook(() => useGalleryShare({ signedIn: false, onOpenGallery }));

        await waitFor(() => expect(result.current.needsSignIn).toBe(true));
        expect(result.current.prefill).toBeNull();
        expect(onOpenGallery).not.toHaveBeenCalled();
        expect((await store.read())?.caption).toBe('Keep me');
        expect(window.location.search).toContain('galleryShare=1');
    });

    it('prefills the shared file after sign-in and opens the Gallery', async () => {
        const store = createMemoryShareStore();
        setShareTargetStore(store);
        const file = new File(['pixels'], 'signed-in.jpg', { type: 'image/jpeg' });
        await store.save({
            files: [{ name: file.name, type: file.type, buffer: await file.arrayBuffer() }],
            caption: 'Ready',
            savedAt: 2,
        });
        installLocation('https://cookbook.example/?galleryShare=1#gallery');
        const onOpenGallery = vi.fn();

        const { result } = renderHook(() => useGalleryShare({ signedIn: true, onOpenGallery }));

        await waitFor(() => expect(result.current.prefill?.file.name).toBe('signed-in.jpg'));
        expect(result.current.prefill?.caption).toBe('Ready');
        expect(result.current.needsSignIn).toBe(false);
        expect(onOpenGallery).toHaveBeenCalled();
        expect(window.location.search).not.toContain('galleryShare');
        expect(window.location.hash).toBe('#gallery');
        expect((await store.read())?.files).toHaveLength(1);

        await result.current.consumePrefill();
        await waitFor(() => expect(result.current.prefill).toBeNull());
        expect(await store.read()).toBeNull();
    });

    it('clears an empty handoff once someone is signed in', async () => {
        const store = createMemoryShareStore();
        setShareTargetStore(store);
        await store.save({ files: [], caption: '', savedAt: 3 });
        installLocation('https://cookbook.example/?galleryShare=1#gallery');
        const onEmptyShare = vi.fn();
        const onOpenGallery = vi.fn();

        const { result } = renderHook(() =>
            useGalleryShare({ signedIn: true, onOpenGallery, onEmptyShare }),
        );

        await waitFor(() => expect(onEmptyShare).toHaveBeenCalled());
        expect(onOpenGallery).toHaveBeenCalled();
        expect(result.current.prefill).toBeNull();
        expect(await store.read()).toBeNull();
    });
});
