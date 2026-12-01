import { useCallback, useEffect, useState } from 'react';
import {
    clearStashedShare,
    fileFromStash,
    hasGalleryShareQuery,
    readStashedShare,
    stripGalleryShareQuery,
} from './shareTarget';

export interface GallerySharePrefill {
    file: File;
    caption: string;
}

export interface UseGalleryShareOptions {
    /** Real family sign-in. Guest browse stays false so the photo is kept until they sign in. */
    signedIn: boolean;
    onOpenGallery: () => void;
    onEmptyShare?: () => void;
}

/**
 * Watch for a Web Share Target handoff.
 * The file stays in IndexedDB until a signed-in member submits it or the share had no media.
 */
export function useGalleryShare({ signedIn, onOpenGallery, onEmptyShare }: UseGalleryShareOptions): {
    prefill: GallerySharePrefill | null;
    needsSignIn: boolean;
    consumePrefill: () => Promise<void>;
} {
    const [prefill, setPrefill] = useState<GallerySharePrefill | null>(null);
    const [needsSignIn, setNeedsSignIn] = useState(() => {
        if (typeof window === 'undefined') return false;
        return hasGalleryShareQuery(window.location.search);
    });

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            const flagged = hasGalleryShareQuery(window.location.search);
            const record = await readStashedShare().catch(() => null);
            if (cancelled) return;

            const file = fileFromStash(record);
            const waiting = flagged || !!file;
            if (!waiting) {
                setNeedsSignIn(false);
                return;
            }
            if (!signedIn) {
                setNeedsSignIn(true);
                setPrefill(null);
                return;
            }

            setNeedsSignIn(false);
            onOpenGallery();
            stripGalleryShareQuery();
            if (!file) {
                try {
                    await clearStashedShare();
                } catch {
                    /* The empty handoff can be ignored on the next visit. */
                }
                if (!cancelled) onEmptyShare?.();
                return;
            }
            if (!cancelled) {
                setPrefill({ file, caption: record?.caption ?? '' });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [signedIn, onOpenGallery, onEmptyShare]);

    const consumePrefill = useCallback(async () => {
        try {
            await clearStashedShare();
        } catch {
            /* Submit already succeeded; dropping the local copy is best-effort. */
        }
        setPrefill(null);
        setNeedsSignIn(false);
    }, []);

    return { prefill, needsSignIn, consumePrefill };
}
