import React from 'react';
import { createPortal } from 'react-dom';
import type { Recipe } from '../types';

interface RecipePrintCardProps {
    recipe: Recipe;
    /** Scaled ingredient lines currently shown in the recipe. Falls back to the stored list. */
    ingredients?: string[];
    /** Selected yield, such as "Serves 8", so the card matches the on-screen scale. */
    servingsLabel?: string;
}

/** Screen-hidden recipe card. Print CSS reveals only this sheet. */
export const RecipePrintCard: React.FC<RecipePrintCardProps> = ({ recipe, ingredients, servingsLabel }) => {
    const notes = recipe.notes?.trim();
    const contributor = recipe.contributor?.trim();
    const lines = ingredients ?? recipe.ingredients;
    const servings = servingsLabel?.trim();

    const card = (
        <article className="recipe-print-card recipe-print-portal" aria-hidden="true" data-testid="recipe-print-card">
            <p className="recipe-print-kicker">Schafer Family Cookbook</p>
            <h1>{recipe.title}</h1>
            {contributor ? <p className="recipe-print-byline">From {contributor}</p> : null}
            {servings ? <p className="recipe-print-servings">{servings}</p> : null}
            <div className="recipe-print-columns">
                <section>
                    <h2>Ingredients</h2>
                    <ul>
                        {lines.map((item, index) => (
                            <li key={`${index}-${item}`}>{item}</li>
                        ))}
                    </ul>
                </section>
                <section>
                    <h2>Steps</h2>
                    <ol>
                        {recipe.instructions.map((step, index) => (
                            <li key={`${index}-${step}`}>{step}</li>
                        ))}
                    </ol>
                </section>
            </div>
            {notes ? (
                <section className="recipe-print-notes">
                    <h2>Notes</h2>
                    <p>{notes}</p>
                </section>
            ) : null}
        </article>
    );

    if (typeof document === 'undefined') return card;
    return createPortal(card, document.body);
};
