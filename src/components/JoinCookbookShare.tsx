import React, { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { siteConfig } from '../config/site';
import { useUI } from '../context/UIContext';
import { useFocusTrap } from '../utils/focusTrap';
import { getCookbookJoinUrl } from '../utils/cookbookLink';
import { hapticLight } from '../utils/haptics';

const JoinCookbookQr = lazy(() => import('./JoinCookbookQr'));

export const JoinCookbookShare: React.FC = () => {
    const { toast } = useUI();
    const [open, setOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    const dialogRef = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const url = getCookbookJoinUrl(import.meta.env.VITE_SHARE_BASE, siteConfig.baseUrl);
    const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    useFocusTrap(open, dialogRef);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            toast('Cookbook link copied', 'success');
        } catch {
            toast('Select the link and copy it manually.', 'error');
        }
    };

    const shareLink = async () => {
        if (!navigator.share) return;
        try {
            await navigator.share({
                title: siteConfig.siteName,
                text: 'Join the Schafer family cookbook.',
                url,
            });
        } catch (err) {
            if ((err as Error).name !== 'AbortError') {
                await copyLink();
            }
        }
    };

    return (
        <>
            <div className="bg-white dark:bg-[var(--card-bg)] rounded-3xl p-6 border border-stone-100 dark:border-[var(--border-color)] shadow-sm space-y-4">
                <p className="text-sm text-stone-600 dark:text-stone-400 font-serif italic leading-relaxed">
                    Send the family a link or a QR code so they can open the cookbook on their phone.
                </p>
                <button
                    type="button"
                    data-testid="join-cookbook-open"
                    onClick={() => {
                        hapticLight();
                        setCopied(false);
                        setOpen(true);
                    }}
                    className="inline-flex items-center min-h-11 px-6 py-3 bg-[var(--color-brand)] text-white rounded-full label shadow-md hover:bg-[#24382b] transition-colors focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] focus-visible:ring-offset-2 motion-reduce:transition-none"
                >
                    Join the cookbook
                </button>
            </div>
            {open ? (
                <div className="fixed inset-0 z-[160] flex items-end sm:items-center justify-center">
                    <button
                        type="button"
                        className="absolute inset-0 bg-stone-900/60"
                        aria-label="Close join dialog"
                        onClick={() => setOpen(false)}
                    />
                    <div
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        data-testid="join-cookbook-dialog"
                        className="relative z-10 w-full sm:max-w-md max-h-[100dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-5"
                    >
                        <div className="flex items-start justify-between gap-3">
                            <h2 id={titleId} className="font-serif italic text-3xl text-[var(--color-brand)] leading-tight">
                                Join the cookbook
                            </h2>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Close"
                                className="min-h-11 min-w-11 rounded-full border border-stone-200 text-stone-600 hover:bg-white"
                            >
                                ✕
                            </button>
                        </div>
                        <p className="text-sm text-stone-600 font-serif italic">
                            Anyone you send this to can open the family cookbook.
                        </p>
                        <label className="block space-y-2">
                            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-500">Cookbook link</span>
                            <input
                                readOnly
                                value={url}
                                data-testid="join-cookbook-link"
                                aria-label="Cookbook link"
                                onFocus={(event) => event.currentTarget.select()}
                                className="w-full min-h-11 rounded-2xl border border-stone-200 bg-white px-3 font-mono text-sm text-stone-800"
                            />
                        </label>
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                data-testid="join-cookbook-copy"
                                onClick={() => void copyLink()}
                                className="min-h-11 px-5 rounded-full bg-[var(--color-brand)] text-white text-xs font-bold uppercase tracking-widest"
                            >
                                {copied ? 'Copied' : 'Copy link'}
                            </button>
                            {canShare ? (
                                <button
                                    type="button"
                                    data-testid="join-cookbook-share"
                                    onClick={() => void shareLink()}
                                    className="min-h-11 px-5 rounded-full border border-[var(--color-brand)] text-[var(--color-brand)] text-xs font-bold uppercase tracking-widest"
                                >
                                    Share
                                </button>
                            ) : null}
                        </div>
                        <div className="flex justify-center">
                            <Suspense
                                fallback={
                                    <p role="status" className="text-sm text-stone-500">
                                        Generating QR code…
                                    </p>
                                }
                            >
                                <JoinCookbookQr value={url} />
                            </Suspense>
                        </div>
                        <p className="sr-only" aria-live="polite">
                            {copied ? 'Link copied' : ''}
                        </p>
                    </div>
                </div>
            ) : null}
        </>
    );
};
