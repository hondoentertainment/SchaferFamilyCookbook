import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { STORAGE_KEYS, SESSION_KEYS } from '../constants/storage';
import { setupLocalStorage } from '../test/utils';
import { OnboardingWalkthrough } from './OnboardingWalkthrough';

describe('OnboardingWalkthrough', () => {
    it('walks chapters, then finishes and remembers the tour', () => {
        setupLocalStorage();
        const onComplete = vi.fn();
        render(<OnboardingWalkthrough onComplete={onComplete} />);

        expect(screen.getByText(/chapter 1 of 5/i)).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /your home dashboard/i })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /next/i }));
        expect(screen.getByText(/chapter 2 of 5/i)).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /find recipes/i })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /next/i }));
        fireEvent.click(screen.getByRole('button', { name: /next/i }));
        fireEvent.click(screen.getByRole('button', { name: /next/i }));
        expect(screen.getByRole('button', { name: /let's cook/i })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /let's cook/i }));

        expect(onComplete).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem(STORAGE_KEYS.onboardingDone)).toBe('true');
    });

    it('skips the tour and can resume later without marking it done', () => {
        setupLocalStorage();
        const onComplete = vi.fn();
        render(<OnboardingWalkthrough onComplete={onComplete} />);

        fireEvent.click(screen.getByRole('button', { name: /resume later/i }));
        expect(sessionStorage.getItem(SESSION_KEYS.onboardingDefer)).toBe('1');
        expect(localStorage.getItem(STORAGE_KEYS.onboardingDone)).toBeNull();
        expect(onComplete).toHaveBeenCalledTimes(1);

        onComplete.mockClear();
        cleanup();
        render(<OnboardingWalkthrough onComplete={onComplete} />);
        fireEvent.click(screen.getByRole('button', { name: /skip tour/i }));
        expect(localStorage.getItem(STORAGE_KEYS.onboardingDone)).toBe('true');
        expect(onComplete).toHaveBeenCalledTimes(1);
    });
});
