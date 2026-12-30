import React, { useEffect, useRef, useState } from 'react';
import type { GalleryItem } from '../types';
import {
    buildGalleryItem,
    GALLERY_FILE_ACCEPT,
    MAX_GALLERY_CAPTION_LENGTH,
    validateGalleryFile,
} from '../utils/galleryUpload';

export interface GalleryUploadPanelProps {
    contributorName: string;
    onUpload: (item: GalleryItem, file: File) => Promise<void>;
    disabled?: boolean;
    className?: string;
    /** Photo handed off from the Web Share Target, or restored after sign-in. */
    initialFile?: File | null;
    initialCaption?: string;
}

export const GalleryUploadPanel: React.FC<GalleryUploadPanelProps> = ({
    contributorName,
    onUpload,
    disabled = false,
    className = '',
    initialFile = null,
    initialCaption = '',
}) => {
    const [file, setFile] = useState<File | null>(initialFile);
    const [caption, setCaption] = useState(initialCaption);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const libraryInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!initialFile) return;
        setFile(initialFile);
        setCaption(initialCaption);
        setError(null);
    }, [initialFile, initialCaption]);

    const resetForm = () => {
        setFile(null);
        setCaption('');
        setError(null);
        if (cameraInputRef.current) cameraInputRef.current.value = '';
        if (libraryInputRef.current) libraryInputRef.current.value = '';
    };

    const handleFile = (next: File | null) => {
        setFile(next);
        setError(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!file || disabled || isSubmitting) return;

        const validation = validateGalleryFile(file);
        if (validation.ok === false) {
            setError(validation.message);
            return;
        }

        setIsSubmitting(true);
        setError(null);
        try {
            const item = buildGalleryItem(file, caption, contributorName);
            await onUpload(item, file);
            resetForm();
        } catch {
            setError('Upload failed. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const controlsDisabled = disabled || isSubmitting;

    return (
        <section
            className={`rounded-[2rem] border border-stone-200 dark:border-stone-700 bg-white dark:bg-[var(--card-bg)] p-6 shadow-sm ${className}`.trim()}
            aria-labelledby="gallery-upload-heading"
        >
            <div className="flex items-start gap-4 mb-5">
                <span className="text-3xl" aria-hidden="true">
                    📤
                </span>
                <div>
                    <h3
                        id="gallery-upload-heading"
                        className="label text-[var(--color-brand)] dark:text-emerald-300 leading-none mb-1"
                    >
                        Share a memory
                    </h3>
                    <p className="text-sm text-stone-500 dark:text-stone-400 font-serif italic">
                        Add a photo or video for the family gallery. Sharing as{' '}
                        <span className="font-bold not-italic text-[#A0522D]">{contributorName}</span>.
                    </p>
                </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                        type="button"
                        className="btn btn-accent min-h-12 w-full"
                        disabled={controlsDisabled}
                        aria-describedby="gallery-upload-hint"
                        onClick={() => cameraInputRef.current?.click()}
                    >
                        Take a photo
                    </button>
                    <button
                        type="button"
                        className="btn btn-secondary min-h-12 w-full"
                        disabled={controlsDisabled}
                        aria-describedby="gallery-upload-hint"
                        onClick={() => libraryInputRef.current?.click()}
                    >
                        Choose from library
                    </button>
                </div>
                <input
                    ref={cameraInputRef}
                    id="gallery-upload-camera"
                    data-testid="gallery-upload-camera"
                    type="file"
                    accept={GALLERY_FILE_ACCEPT}
                    capture="environment"
                    tabIndex={-1}
                    disabled={controlsDisabled}
                    onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                    aria-label="Take a photo or video for the family gallery"
                />
                <input
                    ref={libraryInputRef}
                    id="gallery-upload-file"
                    data-testid="gallery-upload-file"
                    type="file"
                    accept={GALLERY_FILE_ACCEPT}
                    tabIndex={-1}
                    disabled={controlsDisabled}
                    onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                    aria-label="Choose a photo or video from your library"
                />

                <div
                    className="w-full min-h-[5.5rem] border-2 border-dashed border-stone-200 dark:border-stone-600 rounded-[1.5rem] flex flex-col items-center justify-center gap-1 text-stone-500 px-4 py-4"
                    aria-live="polite"
                >
                    <span className="text-2xl" aria-hidden="true">
                        🏞️
                    </span>
                    <span className="label text-center text-[var(--color-brand)] dark:text-emerald-200">
                        {file ? file.name : 'No photo selected yet'}
                    </span>
                    <span className="text-[10px] text-stone-400">Max 25 MB</span>
                </div>

                <p id="gallery-upload-hint" className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                    On Android, you can also share a photo or video to Schafer Cookbook from your camera roll.
                    iPhone uses these buttons — Safari does not open this app from the share sheet.
                </p>

                <div>
                    <label htmlFor="gallery-upload-caption" className="sr-only">
                        Caption (optional)
                    </label>
                    <input
                        id="gallery-upload-caption"
                        data-testid="gallery-upload-caption"
                        type="text"
                        placeholder="Caption (e.g. Summer BBQ 1985)"
                        maxLength={MAX_GALLERY_CAPTION_LENGTH}
                        disabled={controlsDisabled}
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        className="w-full p-4 border border-stone-200 dark:border-stone-600 rounded-2xl text-base bg-white dark:bg-[var(--bg-secondary)] outline-none focus:ring-2 focus:ring-[var(--color-brand)]/20 disabled:opacity-60"
                    />
                </div>

                {error && (
                    <p className="text-sm text-red-600 dark:text-red-400" role="alert">
                        {error}
                    </p>
                )}

                <button
                    type="submit"
                    data-testid="gallery-upload-submit"
                    disabled={!file || controlsDisabled}
                    aria-busy={isSubmitting}
                    className="btn btn-accent w-full"
                >
                    {isSubmitting ? 'Uploading…' : 'Add to gallery'}
                </button>
            </form>
        </section>
    );
};
