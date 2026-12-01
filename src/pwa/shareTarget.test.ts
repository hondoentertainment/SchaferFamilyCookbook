import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    captionFromShareFields,
    clearStashedShare,
    createIndexedDbShareStore,
    createMemoryShareStore,
    fileFromStash,
    galleryShareRedirectUrl,
    getShareTargetStore,
    handleShareTargetRequest,
    hasGalleryShareQuery,
    hrefWithoutGalleryShareQuery,
    isShareTargetPath,
    parseShareFormData,
    registerShareTargetFetch,
    saveStashedShare,
    setShareTargetStore,
    SHARE_TARGET_PATH,
} from './shareTarget';

function mediaFile(name: string, type: string, contents = 'pixels') {
    return new File([contents], name, { type });
}

describe('share target handler', () => {
    afterEach(() => {
        setShareTargetStore(createMemoryShareStore());
    });

    it('recognizes the share-target path under the site root or a subpath', () => {
        expect(isShareTargetPath(SHARE_TARGET_PATH)).toBe(true);
        expect(isShareTargetPath('/cookbook/share-target')).toBe(true);
        expect(isShareTargetPath('/share-target/')).toBe(true);
        expect(isShareTargetPath('/gallery')).toBe(false);
    });

    it('builds a caption from optional title and text', () => {
        expect(captionFromShareFields('Picnic', 'June 1994')).toBe('Picnic — June 1994');
        expect(captionFromShareFields('Picnic', 'Picnic')).toBe('Picnic');
        expect(captionFromShareFields('', 'Just the note')).toBe('Just the note');
        expect(captionFromShareFields('   ', null)).toBe('');
        expect(captionFromShareFields('a'.repeat(600), '')).toHaveLength(500);
    });

    it('keeps image and video files and drops everything else', async () => {
        const form = new FormData();
        form.set('title', 'Reunion');
        form.set('text', 'On the porch');
        form.append('media', mediaFile('porch.jpg', 'image/jpeg'));
        form.append('media', mediaFile('clip.mp4', 'video/mp4', 'frames'));
        form.append('media', mediaFile('notes.txt', 'text/plain', 'nope'));
        form.append('media', new File([], 'empty.jpg', { type: 'image/jpeg' }));

        const parsed = await parseShareFormData(form);
        expect(parsed.files.map((file) => file.name)).toEqual(['porch.jpg', 'clip.mp4']);
        expect(parsed.files[0]?.type).toBe('image/jpeg');
        expect(parsed.caption).toBe('Reunion — On the porch');
        expect(fileFromStash(parsed)?.name).toBe('porch.jpg');
        expect(fileFromStash({ ...parsed, files: [] })).toBeNull();
    });

    it('stashes the POST and redirects to the Gallery tab', async () => {
        const store = createMemoryShareStore();
        const form = new FormData();
        form.set('title', 'Birthday');
        form.append('media', mediaFile('cake.jpg', 'image/jpeg'));
        const request = new Request('https://cookbook.example/share-target', { method: 'POST', body: form });

        const response = await handleShareTargetRequest(request, store);

        expect(response.status).toBe(303);
        expect(response.headers.get('location')).toBe('https://cookbook.example/?galleryShare=1#gallery');
        const saved = await store.read();
        expect(saved?.files).toHaveLength(1);
        expect(saved?.caption).toBe('Birthday');
        expect(galleryShareRedirectUrl('https://cookbook.example/family/share-target')).toBe(
            'https://cookbook.example/family/?galleryShare=1#gallery',
        );
    });

    it('only claims POST requests to the share target', async () => {
        const store = createMemoryShareStore();
        const listeners: Array<(event: { request: Request; respondWith: (value: Promise<Response> | Response) => void }) => void> = [];
        registerShareTargetFetch(
            {
                addEventListener(_type, listener) {
                    listeners.push(listener);
                },
            },
            store,
        );

        const respondWith = vi.fn();
        listeners[0]?.({
            request: new Request('https://cookbook.example/recipes'),
            respondWith,
        });
        listeners[0]?.({
            request: new Request('https://cookbook.example/share-target', { method: 'POST' }),
            respondWith,
        });

        expect(respondWith).toHaveBeenCalledTimes(1);
        const pending = respondWith.mock.calls[0]?.[0] as Promise<Response>;
        const response = await pending;
        expect(response.status).toBe(303);
        expect(response.headers.get('location')).toContain('galleryShare=1');
        expect((await store.read())?.files).toEqual([]);
    });

    it('round-trips a file through IndexedDB when the platform provides it', async () => {
        if (typeof indexedDB === 'undefined') return;
        const store = createIndexedDbShareStore();
        const form = new FormData();
        form.set('text', 'Indexed');
        form.append('media', mediaFile('idb.png', 'image/png', 'png'));
        const parsed = await parseShareFormData(form);
        await store.save(parsed);
        const read = await store.read();
        expect(read?.caption).toBe('Indexed');
        expect(fileFromStash(read)?.name).toBe('idb.png');
        expect(await fileFromStash(read)?.text()).toBe('png');
        await store.clear();
        expect(await store.read()).toBeNull();
    });

    it('uses the active store for save and clear helpers', async () => {
        const store = createMemoryShareStore();
        setShareTargetStore(store);
        expect(getShareTargetStore()).toBe(store);
        await saveStashedShare({ files: [], caption: 'note', savedAt: 1 });
        expect((await store.read())?.caption).toBe('note');
        await clearStashedShare();
        expect(await store.read()).toBeNull();
    });

    it('strips the gallery share flag without dropping the hash', () => {
        expect(hasGalleryShareQuery('?galleryShare=1')).toBe(true);
        expect(hasGalleryShareQuery('?other=1')).toBe(false);
        expect(hrefWithoutGalleryShareQuery('https://cookbook.example/?galleryShare=1&x=2#gallery')).toBe(
            '/?x=2#gallery',
        );
    });
});
