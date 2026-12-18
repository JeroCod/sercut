/**
 * Vérification (parcours Playwright `__e2e__/son.cjs`) : tous les clips de la scène active
 * (piste principale, pistes du dessus, pistes audio), en secondes, avec leurs paramètres ;
 * et la sélection d'un clip par son identifiant (comme un clic sur la timeline), pour ouvrir
 * la barre rapide d'un clip audio. Chargé seulement derrière le drapeau d'essai (`pince/essais.ts`).
 */
import { EditorCore } from "@/core";
import { TICKS_PER_SECOND } from "@/wasm";

const s = (t: number) => t / TICKS_PER_SECOND;

function clipsEnSecondes() {
	const { main, overlay, audio } = EditorCore.getInstance().scenes.getActiveScene().tracks;
	const pistes = [
		{ sorte: "principale", piste: main },
		...overlay.map((piste) => ({ sorte: "dessus", piste })),
		...audio.map((piste) => ({ sorte: "audio", piste })),
	];
	return pistes.flatMap(({ sorte, piste }) =>
		piste.elements.map((el) => {
			const e = el as unknown as Record<string, unknown> & { retime?: { rate: number; maintainPitch?: boolean } };
			return {
				pisteSorte: sorte,
				piste: piste.id,
				pisteType: piste.type,
				pisteMuette: (piste as { muted?: boolean }).muted === true,
				id: el.id,
				type: el.type,
				nom: el.name,
				media: "mediaId" in el ? el.mediaId : null,
				debut: s(el.startTime),
				duree: s(el.duration),
				trimStart: s(el.trimStart),
				trimEnd: s(el.trimEnd),
				sourceDuree: typeof e.sourceDuration === "number" ? s(e.sourceDuration) : null,
				retime: e.retime ? { rate: e.retime.rate, maintainPitch: e.retime.maintainPitch === true } : null,
				sonSource: el.type === "video" ? e.isSourceAudioEnabled !== false : null,
				params: JSON.parse(JSON.stringify(el.params ?? {})) as Record<string, unknown>,
			};
		}),
	);
}

function choisir(id: string): boolean {
	const editor = EditorCore.getInstance();
	const { main, overlay, audio } = editor.scenes.getActiveScene().tracks;
	for (const piste of [main, ...overlay, ...audio]) {
		if (piste.elements.some((e) => e.id === id)) {
			editor.selection.setSelectedElements({ elements: [{ trackId: piste.id, elementId: id }] });
			return true;
		}
	}
	return false;
}

if (typeof window !== "undefined") {
	Object.assign(window, {
		__pinceEssaiClips: clipsEnSecondes,
		__pinceEssaiChoisir: choisir,
		__pinceEssaiDureeTotale: () => s(EditorCore.getInstance().timeline.getTotalDuration()),
	});
}
