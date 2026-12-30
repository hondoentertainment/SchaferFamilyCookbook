import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { GalleryUploadPanel } from './GalleryUploadPanel';
import { GALLERY_FILE_ACCEPT } from '../utils/galleryUpload';

describe('GalleryUploadPanel', () => {
    it('renders upload form for contributor', () => {
        render(
            <GalleryUploadPanel contributorName="Alice" onUpload={vi.fn().mockResolvedValue(undefined)} />
        );
        expect(screen.getByRole('region', { name: /share a memory/i })).toBeInTheDocument();
        expect(screen.getByText(/Sharing as/)).toHaveTextContent('Alice');
        expect(screen.getByTestId('gallery-upload-submit')).toBeDisabled();
    });

    it('offers a camera capture and a library picker', () => {
        render(<GalleryUploadPanel contributorName="Alice" onUpload={vi.fn()} />);

        const takePhoto = screen.getByRole('button', { name: 'Take a photo' });
        const choose = screen.getByRole('button', { name: 'Choose from library' });
        expect(takePhoto).toBeEnabled();
        expect(choose).toBeEnabled();

        const camera = screen.getByTestId('gallery-upload-camera');
        expect(camera).toHaveAttribute('accept', GALLERY_FILE_ACCEPT);
        expect(camera).toHaveAttribute('capture', 'environment');
        expect(camera).toHaveAttribute('aria-label', 'Take a photo or video for the family gallery');

        const library = screen.getByTestId('gallery-upload-file');
        expect(library).toHaveAttribute('accept', GALLERY_FILE_ACCEPT);
        expect(library).not.toHaveAttribute('capture');
        expect(library).toHaveAttribute('aria-label', 'Choose a photo or video from your library');

        const cameraClick = vi.spyOn(camera as HTMLInputElement, 'click');
        const libraryClick = vi.spyOn(library as HTMLInputElement, 'click');
        fireEvent.click(takePhoto);
        fireEvent.click(choose);
        expect(cameraClick).toHaveBeenCalledTimes(1);
        expect(libraryClick).toHaveBeenCalledTimes(1);
    });

    it('submits a library photo as pending', async () => {
        const onUpload = vi.fn().mockResolvedValue(undefined);
        render(<GalleryUploadPanel contributorName="Bob" onUpload={onUpload} />);

        const file = new File(['pixels'], 'family.jpg', { type: 'image/jpeg' });
        fireEvent.change(screen.getByTestId('gallery-upload-file'), { target: { files: [file] } });
        expect(screen.getByText('family.jpg')).toBeInTheDocument();

        fireEvent.change(screen.getByTestId('gallery-upload-caption'), {
            target: { value: 'Holiday dinner' },
        });

        fireEvent.click(screen.getByTestId('gallery-upload-submit'));

        await waitFor(() => {
            expect(onUpload).toHaveBeenCalledTimes(1);
        });

        const [item, uploadedFile] = onUpload.mock.calls[0];
        expect(item.caption).toBe('Holiday dinner');
        expect(item.contributor).toBe('Bob');
        expect(item.type).toBe('image');
        expect(item.status).toBe('pending');
        expect(uploadedFile).toBe(file);
    });

    it('prefills a shared photo and caption and still submits as pending', async () => {
        const onUpload = vi.fn().mockResolvedValue(undefined);
        const file = new File(['pixels'], 'shared-picnic.jpg', { type: 'image/jpeg' });
        render(
            <GalleryUploadPanel
                contributorName="Ada"
                onUpload={onUpload}
                initialFile={file}
                initialCaption="From the share sheet"
            />
        );

        expect(screen.getByText('shared-picnic.jpg')).toBeInTheDocument();
        expect(screen.getByTestId('gallery-upload-caption')).toHaveValue('From the share sheet');
        expect(screen.getByTestId('gallery-upload-submit')).toBeEnabled();

        fireEvent.click(screen.getByTestId('gallery-upload-submit'));
        await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
        const [item, uploadedFile] = onUpload.mock.calls[0];
        expect(item.status).toBe('pending');
        expect(item.caption).toBe('From the share sheet');
        expect(item.contributor).toBe('Ada');
        expect(uploadedFile).toBe(file);
    });

    it('shows validation error for invalid file type', async () => {
        const onUpload = vi.fn();
        render(<GalleryUploadPanel contributorName="Bob" onUpload={onUpload} />);

        const file = new File(['x'], 'notes.txt', { type: 'text/plain' });
        fireEvent.change(screen.getByTestId('gallery-upload-file'), { target: { files: [file] } });
        fireEvent.click(screen.getByTestId('gallery-upload-submit'));

        expect(await screen.findByRole('alert')).toHaveTextContent(/photo or video/i);
        expect(onUpload).not.toHaveBeenCalled();
    });

    it('rejects active SVG files in the upload form', async () => {
        const onUpload = vi.fn();
        render(<GalleryUploadPanel contributorName="Bob" onUpload={onUpload} />);

        const svg = new File(['<svg></svg>'], 'marker-test.svg', { type: 'image/svg+xml' });
        fireEvent.change(screen.getByTestId('gallery-upload-file'), { target: { files: [svg] } });
        fireEvent.click(screen.getByTestId('gallery-upload-submit'));

        expect(await screen.findByRole('alert')).toHaveTextContent(/photo or video/i);
        expect(onUpload).not.toHaveBeenCalled();
    });
});
