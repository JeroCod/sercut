"use client";

/**
 * Outil « Texte » de la barre rapide (lot 6, tâche 3) : ouvre, dans le cadre flottant, l'onglet
 * natif « text » d'OpenCut (police, graisse, taille, couleur, fond…) via `PanneauNatif`. Distinct
 * de l'outil « Modifier le texte » (saisie du contenu) qui reste disponible en parallèle.
 *
 * Aucun fichier d'OpenCut modifié. Aucune logique recopiée : les champs natifs valident leurs
 * changements comme l'éditeur le fait (une annulation par champ).
 */
import type { JSX } from "react";
import type { PanneauBarreProps } from "../registre";
import { PanneauNatif } from "./panneau-natif";

export function PanneauTexteNatif({ ctx }: PanneauBarreProps): JSX.Element | null {
	if (!ctx.element) return null;
	return <PanneauNatif element={ctx.element.element} trackId={ctx.element.trackId} onglet="text" />;
}
