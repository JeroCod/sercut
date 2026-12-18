// Où une voix parle sous un clip : sert à l'atténuation (« Atténuer sous la voix »).
// Pur : lit les pistes audio de la scène, ne touche à rien.
import type { SceneTracks } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";

/** Sortes pince qui comptent comme une voix à protéger. */
const SORTES_VOIX = new Set(["voix", "micro"]);

/**
 * Plages (secondes locales à la cible, triées, fusionnées, rognées à la cible) où un autre clip
 * audio marqué `voix` ou `micro`, non muet, joue. Les temps de la timeline sont des ticks.
 */
export function plagesDeVoix(
	pistes: SceneTracks,
	cible: { startTime: number; duration: number },
	idCible: string,
): [number, number][] {
	const debutCible = cible.startTime;
	const finCible = cible.startTime + cible.duration;
	const brutes: [number, number][] = [];
	for (const piste of pistes.audio) {
		if ((piste as { muted?: boolean }).muted === true) continue;
		for (const el of piste.elements) {
			if (el.id === idCible || el.type !== "audio") continue;
			const params = el.params as Record<string, unknown>;
			if (params.muted === true) continue;
			if (typeof params.pinceSorte !== "string" || !SORTES_VOIX.has(params.pinceSorte)) continue;
			const debut = Math.max(el.startTime, debutCible);
			const fin = Math.min(el.startTime + el.duration, finCible);
			if (fin > debut) {
				brutes.push([(debut - debutCible) / TICKS_PER_SECOND, (fin - debutCible) / TICKS_PER_SECOND]);
			}
		}
	}
	brutes.sort((a, b) => a[0] - b[0]);
	const fusion: [number, number][] = [];
	for (const [d, f] of brutes) {
		const dernier = fusion[fusion.length - 1];
		if (dernier && d <= dernier[1]) dernier[1] = Math.max(dernier[1], f);
		else fusion.push([d, f]);
	}
	return fusion;
}
