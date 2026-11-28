import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { captureException } from '@sentry/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

function Boom(): React.ReactElement {
    throw new Error('render blew up');
}

describe('ErrorBoundary', () => {
    it('renders children when nothing throws', () => {
        render(
            <ErrorBoundary>
                <p>Cookbook is fine</p>
            </ErrorBoundary>,
        );
        expect(screen.getByText('Cookbook is fine')).toBeInTheDocument();
    });

    it('shows a reload alert and reports the error when a child throws', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const reload = vi.fn();
        vi.stubGlobal('location', { ...window.location, reload });

        render(
            <ErrorBoundary>
                <Boom />
            </ErrorBoundary>,
        );

        expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
        expect(captureException).toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: /reload/i }));
        expect(reload).toHaveBeenCalled();
        errorSpy.mockRestore();
        vi.unstubAllGlobals();
    });
});
