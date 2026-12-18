"use client";

/**
 * Outil « Masques » de la barre rapide (lot 6, rang 95) : ouvre, dans le cadre flottant, l'onglet
 * natif « masks » d'OpenCut via `PanneauNatif`, ET fait basculer l'aperçu en mode masque (les
 * poignées de masque remplacent les poignées de transformation).
 *
 * Le basculement passe par le store natif des propriétés (`usePropertiesStore`) : l'overlay de
 * l'aperçu lit `activeTabPerType[element.type]` et montre les poignées de masque quand c'est
 * « masks ». À l'ouverture on écrit « masks » ; à la fermeture (nettoyage du `useEffect`) on
 * remet l'onglet par défaut de l'élément (le premier onglet de son config, ex. « transform »),
 * pour que l'aperçu revienne aux poignées de transformation. Aucun fichier d'OpenCut modifié.
 *
 * Disponible pour les éléments visuels qui ont l'onglet « masks » (vidéo, image, graphique) et
 * pas pour l'audio, le texte ni l'autocollant : le critère regarde directement
 * `getPropertiesConfig`, qui est la source de vérité.
 */
import type { JSX } from "react";
import { useEffect } from "react";
import { EditorCore } from "@/core";
import type { TimelineElement } from "@/timeline";
import { getPropertiesConfig } from "@/components/editor/panels/properties/registry";
import { usePropertiesStore } from "@/components/editor/panels/properties/stores/properties-store";
import type { PanneauBarreProps } from "../registre";
import { PanneauNatif } from "./panneau-natif";

/** Onglet par défaut d'un élément (premier onglet de son config), pour revenir à l'ouverture. */
function ongletParDefaut(element: TimelineElement): string {
	return getPropertiesConfig({ element, mediaAssets: EditorCore.getInstance().media.getAssets() }).tabs[0]?.id ?? "transform";
}

export function PanneauMasques({ ctx }: PanneauBarreProps): JSX.Element | null {
	const choisi = ctx.element;
	// À la monture : bascule l'aperçu en mode masque. À la démonture : revient à l'onglet par
	// défaut (poignées de transformation). `useEffect` est toujours appelé (règle des Hooks) ; le
	// rendu rend `null` plus bas si l'élément manque.
	useEffect(() => {
		if (!choisi) return;
		const elementType = choisi.element.type;
		usePropertiesStore.getState().setActiveTab({ elementType, tabId: "masks" });
		return () => {
			usePropertiesStore.getState().setActiveTab({ elementType, tabId: ongletParDefaut(choisi.element) });
		};
	}, [choisi]);

	if (!choisi) return null;
	return <PanneauNatif element={choisi.element} trackId={choisi.trackId} onglet="masks" />;
}
