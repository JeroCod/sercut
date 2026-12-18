"use client";

/**
 * Outil « Formes » de la barre rapide (lot 6, tâche 3) : ouvre, dans le cadre flottant, l'onglet
 * natif « graphic » d'OpenCut (couleur, contour, coins arrondis…) via `PanneauNatif`. Disponible
 * sur les éléments graphic (formes géométriques).
 *
 * Aucun fichier d'OpenCut modifié. Aucune logique recopiée.
 */
import type { JSX } from "react";
import type { PanneauBarreProps } from "../registre";
import { PanneauNatif } from "./panneau-natif";

export function PanneauFormes({ ctx }: PanneauBarreProps): JSX.Element | null {
	if (!ctx.element) return null;
	return <PanneauNatif element={ctx.element.element} trackId={ctx.element.trackId} onglet="graphic" />;
}
