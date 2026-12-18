/**
 * Vérification : rend UNE image du montage par le chemin de l'export, sans lancer d'export.
 * `buildScene` sans `isPreview` (comme `RendererManager.exportProject`) et un `CanvasRenderer`
 * neuf à la taille du projet (comme `SceneExporter`), puis `renderToCanvas` (= `render` de
 * l'export + copie), exactement comme la vignette du projet (`ProjectManager`).
 * Appelé par le parcours Playwright `__e2e__/transitions.cjs` :
 *   await window.__pinceEssaiRenduExport(secondes) → data URL PNG.
 * Deux aides du même parcours : `__pinceEssaiJonctions()` (instants des jonctions de la piste
 * principale, en secondes), `__pinceEssaiTete(secondes)` (place la tête de lecture) et
 * `__pinceEssaiTransitionDe(id)` (type de la transition d'un clip) ; `__pinceEssaiApercuPret()`
 * (l'aperçu a fini de dessiner l'image de la tête).
 */
import { EditorCore } from "@/core";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import { buildScene } from "@/services/renderer/scene-builder";
import { mediaTimeFromSeconds, mediaTimeToSeconds, type MediaTime, TICKS_PER_SECOND } from "@/wasm";
import { apercuPret } from "../optimisation/compositeur";
import { tempsApercuForce } from "../trim/apercu-bord";
import { jonctions, lireTransition } from "./logique";

export async function renduExportImage(secondes: number): Promise<string> {
	const editor = EditorCore.getInstance();
	const projet = editor.project.getActive();
	const { canvasSize, background, fps } = projet.settings;
	const scene = buildScene({
		tracks: editor.scenes.getActiveScene().tracks,
		mediaAssets: editor.media.getAssets(),
		duration: editor.timeline.getTotalDuration(),
		canvasSize,
		background,
	});
	const renderer = new CanvasRenderer({ width: canvasSize.width, height: canvasSize.height, fps });
	const toile = document.createElement("canvas");
	toile.width = canvasSize.width;
	toile.height = canvasSize.height;
	await renderer.renderToCanvas({ node: scene, time: mediaTimeFromSeconds({ seconds: secondes }), targetCanvas: toile });
	return toile.toDataURL("image/png");
}

function jonctionsEnSecondes(): { sortant: string; entrant: string; temps: number; type: string | null; duree: number | null }[] {
	const main = EditorCore.getInstance().scenes.getActiveScene().tracks.main;
	return jonctions(main.elements as unknown as Parameters<typeof jonctions>[0], TICKS_PER_SECOND).map((j) => ({
		sortant: j.sortant.id,
		entrant: j.entrant.id,
		temps: mediaTimeToSeconds({ time: j.temps as MediaTime }),
		type: lireTransition(j.sortant.params)?.type ?? null,
		duree: lireTransition(j.sortant.params)?.duree ?? null,
	}));
}

/** Type de la transition portée par un clip de la scène (où qu'il soit), ou null. */
function transitionDe(id: string): string | null {
	const { main, overlay, audio } = EditorCore.getInstance().scenes.getActiveScene().tracks;
	for (const piste of [main, ...overlay, ...audio]) {
		const e = piste.elements.find((x) => x.id === id);
		if (e) return lireTransition((e as unknown as { params: Record<string, unknown> }).params)?.type ?? null;
	}
	return null;
}

/**
 * Vrai si l'aperçu a fini de dessiner l'image de la tête de lecture (même calcul de l'image que
 * la boucle de l'aperçu). Les parcours l'attendent après `__pinceEssaiTete` au lieu d'un délai fixe.
 */
function apercuPretALaTete(): boolean {
	const editor = EditorCore.getInstance();
	const { fps } = editor.project.getActive().settings;
	const temps = Math.min(tempsApercuForce() ?? editor.playback.getCurrentTime(), editor.timeline.getLastFrameTime());
	const ticksParImage = Math.round((TICKS_PER_SECOND * fps.denominator) / fps.numerator);
	return apercuPret(Math.floor(temps / ticksParImage));
}

function placerTete(secondes: number): void {
	EditorCore.getInstance().playback.seek({ time: mediaTimeFromSeconds({ seconds: secondes }) });
}

if (typeof window !== "undefined") {
	Object.assign(window, {
		__pinceEssaiRenduExport: renduExportImage,
		__pinceEssaiJonctions: jonctionsEnSecondes,
		__pinceEssaiTete: placerTete,
		__pinceEssaiTransitionDe: transitionDe,
		__pinceEssaiApercuPret: apercuPretALaTete,
	});
}
