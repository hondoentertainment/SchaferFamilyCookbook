import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { RecipePrintCard } from './RecipePrintCard';
import { createMockRecipe, renderWithProviders } from '../test/utils';

describe('RecipePrintCard', () => {
    it('prints title, contributor, ingredients, steps, and notes without controls', () => {
        renderWithProviders(
            <RecipePrintCard
                recipe={createMockRecipe({
                    title: 'Sunday Gravy',
                    contributor: 'Nonna',
                    ingredients: ['tomatoes', 'basil'],
                    instructions: ['Simmer', 'Serve'],
                    notes: 'Taste for salt.',
                })}
            />,
        );

        const card = screen.getByTestId('recipe-print-card');
        expect(card).toHaveTextContent('Sunday Gravy');
        expect(card).toHaveTextContent('From Nonna');
        expect(card).toHaveTextContent('tomatoes');
        expect(card).toHaveTextContent('Simmer');
        expect(card).toHaveTextContent('Taste for salt.');
        expect(card.querySelector('button, nav, a')).toBeNull();
    });

    it('prints the scaled ingredient list and the selected serving count', () => {
        renderWithProviders(
            <RecipePrintCard
                recipe={createMockRecipe({ ingredients: ['1 cup flour'] })}
                ingredients={['2 cups flour']}
                servingsLabel="Serves 8"
            />,
        );
        const card = screen.getByTestId('recipe-print-card');
        expect(card).toHaveTextContent('2 cups flour');
        expect(card).toHaveTextContent('Serves 8');
        expect(card).not.toHaveTextContent('1 cup flour');
    });

    it('omits the notes block when the recipe has none', () => {
        renderWithProviders(<RecipePrintCard recipe={createMockRecipe({ notes: '   ' })} />);
        const card = screen.getByTestId('recipe-print-card');
        expect(card).not.toHaveTextContent('Notes');
    });
});
