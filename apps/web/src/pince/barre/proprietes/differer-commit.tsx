"use client";

/**
 * Contexte DiffererCommit : quand vrai, le hook natif `useKeyframedParamProperty`
 * rend son `onCommit` muet (ne grave pas l'apercu immediatement). C'est le panneau
 * enveloppant (ex. PanneauTransformer) qui grave en un seul bloc via « Valider ».
 *
 * Par defaut (hors Provider) la valeur est false : comportement natif inchange.
 */
import React from "react";

export const DiffererCommitContext = React.createContext(false);

/** Vrai si le commit doit etre differe (accumule dans l'apercu, grave par « Valider »). */
export function useDiffererCommit(): boolean {
	return React.useContext(DiffererCommitContext);
}
