"use client";

/**
 * Outil « Effets » de la barre rapide (lot 6, rang 85) : ouvre, dans le cadre flottant, l'onglet
 * natif « effects » d'OpenCut via `PanneauNatif` (flou, effets de clip). Aucun basculement de
 * l'aperçu n'est requis (contrairement à Masques). Aucun fichier d'OpenCut modifié.
 *
 * Orthogonal à l'outil « Ajuster » (filtres et réglages) : les deux coexistent dans la rangée.
 */
import type { JSX } from "react";
import type { PanneauBarreProps } from "../registre";
import { PanneauNatif } from "./panneau-natif";

export function PanneauEffets({ ctx }: PanneauBarreProps): JSX.Element | null {
	if (!ctx.element) return null;
	return <PanneauNatif element={ctx.element.element} trackId={ctx.element.trackId} onglet="effects" />;
}
