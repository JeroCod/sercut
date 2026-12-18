/**
 * Animations d'entrée, de sortie et générales dans le rendu d'OpenCut (aperçu ET export :
 * même scène, même résolution du projet, même compositeur). Accroches courtes dans :
 * - `scene-builder.ts` : `pinceAnimation` (animations lues et bornées) sur les nœuds vidéo,
 *   image et autocollant ;
 * - `resolve.ts` : dans `resolveVisualState` (vidéo, image, autocollant) et `resolveTextNode`,
 *   l'effet est appliqué APRÈS les images clés (opacité multipliée, transformation composée,
 *   passes de l'effet Flou ajoutées).
 * Pendant une transition (`pince/transitions`), le clip est résolu à un instant borné dans le
 * clip, puis le mélange de la transition s'ajoute par-dessus : animation puis transition.
 * La logique est dans `logique.ts`, testée.
 */
import { buildGaussianBlurPasses, intensityToSigma } from "@/effects/definitions/blur";
import type { EffectPass } from "@/effects/types";
import { TICKS_PER_SECOND } from "@/wasm";
import { type AnimationsClip, type Effet, effetAuTemps, estNeutre, lireAnimations, transformer, type TransformationPlane } from "./logique";

export type { AnimationsClip };

/** Animations d'un élément de la timeline (durée en ticks), bornées à sa durée. */
export function animationsDeElement(element: { params?: Readonly<Record<string, unknown>>; duration: number }): AnimationsClip | null {
	return lireAnimations(element.params, element.duration / TICKS_PER_SECOND);
}

/** Effet au temps local (ticks) d'un clip de durée `duree` (ticks), ou null s'il est neutre. */
export function effetAnimation(anims: AnimationsClip | null | undefined, tempsLocal: number, duree: number): Effet | null {
	if (!anims) return null;
	const e = effetAuTemps(anims, tempsLocal / TICKS_PER_SECOND, duree / TICKS_PER_SECOND);
	return estNeutre(e) ? null : e;
}

export function animerTransformation<T extends TransformationPlane>(
	t: T,
	effet: Effet | null,
	projet: { width: number; height: number },
): T {
	return effet ? transformer(t, effet, projet) : t;
}

/** Passes de flou d'une animation « Flou » (effet Flou d'OpenCut), ou aucune. */
export function passesFlouAnimation(effet: Effet | null, projet: { width: number; height: number }): EffectPass[][] {
	if (!effet || effet.flou <= 0.01) return [];
	return [
		buildGaussianBlurPasses({
			sigmaX: intensityToSigma({ intensity: effet.flou, resolution: projet.width, reference: 1920 }),
			sigmaY: intensityToSigma({ intensity: effet.flou, resolution: projet.height, reference: 1080 }),
		}),
	];
}
