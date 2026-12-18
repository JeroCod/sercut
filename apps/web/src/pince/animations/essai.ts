/**
 * Vérification (parcours Playwright `__e2e__/animations.cjs`) : liste des éléments de la scène
 * active, en secondes, avec leurs animations lues ; position de la tête de lecture. Le rendu par le chemin de l'export et la
 * tête de lecture passent par les aides des transitions (`__pinceEssaiRenduExport`,
 * `__pinceEssaiTete`). Chargé seulement derrière le drapeau d'essai (`pince/essais.ts`).
 */
import { EditorCore } from "@/core";
import { TICKS_PER_SECOND } from "@/wasm";
import { lireAnimations } from "./logique";

function elementsEnSecondes() {
	const { main, overlay } = EditorCore.getInstance().scenes.getActiveScene().tracks;
	return [main, ...overlay].flatMap((piste) =>
		piste.elements.map((el) => ({
			piste: piste.id,
			id: el.id,
			type: el.type,
			media: "mediaId" in el ? el.mediaId : null,
			debut: el.startTime / TICKS_PER_SECOND,
			duree: el.duration / TICKS_PER_SECOND,
			animations: lireAnimations(el.params, el.duration / TICKS_PER_SECOND),
		})),
	);
}

if (typeof window !== "undefined") {
	Object.assign(window, {
		__pinceEssaiElements: elementsEnSecondes,
		__pinceEssaiTemps: () => EditorCore.getInstance().playback.getCurrentTime() / TICKS_PER_SECOND,
	});
}
