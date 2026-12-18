"use client";

/**
 * Passerelle vers les champs natifs du panneau des propriétés d'OpenCut (lot 5). Rend un onglet
 * natif (`getPropertiesConfig`) tel quel, dans le cadre flottant de la barre rapide, sans en
 * recopier la logique : la barre réutilise les vrais champs (saisie, images clés, défauts) et
 * chaque champ valide son changement comme une étape annulable (comportement natif, une annulation
 * par champ ; pas de session transactionnelle, ce sera le lot 8).
 *
 * `onglet` est l'identifiant d'un onglet du natif (ex. « transform », « blending »…). Si l'élément
 * n'a pas cet onglet, le composant rend `null`.
 */
import type { JSX } from "react";
import { useEditor } from "@/editor/use-editor";
import type { TimelineElement } from "@/timeline";
import type { MediaAsset } from "@/media/types";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getPropertiesConfig } from "@/components/editor/panels/properties/registry";

/**
 * Vrai si l'élément expose l'onglet natif `id` (ex. « masks », « transform »). La source de
 * vérité est `getPropertiesConfig` : les médias du projet comptent (ex. l'onglet « audio » d'une
 * vidéo dépend de la présence de son), d'où `mediaAssets`.
 */
export function aOnglet(element: TimelineElement, mediaAssets: MediaAsset[], id: string): boolean {
	return getPropertiesConfig({ element, mediaAssets }).tabs.some((t) => t.id === id);
}

export function PanneauNatif({
	element,
	trackId,
	onglet,
}: {
	element: TimelineElement;
	trackId: string;
	onglet: string;
}): JSX.Element | null {
	// Abonnement réactif aux médias : certains onglets (vidéo) dépendent de l'asset (son présent…).
	const mediaAssets = useEditor((e) => e.media.getAssets());
	const config = getPropertiesConfig({ element, mediaAssets });
	const tab = config.tabs.find((t) => t.id === onglet);
	if (!tab) return null;
	return (
		<TooltipProvider delayDuration={0}>
			<div className="min-w-0 flex-1" data-pince-panneau="natif" data-pince-onglet={onglet}>
				{tab.content({ trackId })}
			</div>
		</TooltipProvider>
	);
}
