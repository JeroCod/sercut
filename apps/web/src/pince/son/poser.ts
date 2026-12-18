/**
 * Pose d'un son créé (voix, micro, musique, bruitage) sur une piste audio, comme la galerie
 * (`buildElementFromMedia` puis `insertElement`, placement automatique) : une seule commande,
 * donc une seule étape annulable. Le clip porte déjà sa sorte, son calage et son fondu.
 */
import type { EditorCore } from "@/core";
import type { MediaAsset } from "@/media/types";
import type { CreateUploadAudioElement, SceneTracks } from "@/timeline";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { type MediaTime, mediaTimeFromSeconds, roundMediaTime, TICKS_PER_SECOND } from "@/wasm";
import { CLE_FONDU_SORTIE } from "./gain";
import { avecSorte, type SorteAudio } from "./sorte";

export interface PoseSon {
	/** Tête de lecture au moment du clic. */
	tete: MediaTime;
	sorte: SorteAudio;
	/** Durée maximale sur la timeline, en secondes (musique coupée à la fin du film). */
	duree?: number;
	/** Vitesse de calage (voix), hauteur gardée. */
	rapport?: number;
	/** Fondu de sortie, en secondes. */
	fonduSortie?: number;
}

const VISUELS = new Set(["video", "image", "text", "sticker"]);

/**
 * Fin du film, en secondes : fin du dernier élément visuel (vidéo, image, texte, autocollant).
 * Les clips audio ne comptent pas : une musique plus longue que la vidéo ne repousse pas la fin.
 */
export function finDuFilm(pistes: SceneTracks): number {
	let fin = 0;
	for (const piste of [pistes.main, ...pistes.overlay]) {
		for (const el of piste.elements) {
			if (VISUELS.has(el.type)) fin = Math.max(fin, el.startTime + el.duration);
		}
	}
	return fin / TICKS_PER_SECOND;
}

type MediaSon = Pick<MediaAsset, "id" | "name" | "type" | "duration">;

/** Le clip à insérer (pur). */
export function elementSon(media: MediaSon, d: PoseSon): CreateUploadAudioElement {
	if (media.type !== "audio") throw new Error(`« ${media.name} » n'est pas un son`);
	if (!(typeof media.duration === "number" && media.duration > 0)) {
		throw new Error(`durée de « ${media.name} » illisible`);
	}
	const source = mediaTimeFromSeconds({ seconds: media.duration });
	const base = buildElementFromMedia({
		mediaId: media.id,
		mediaType: "audio",
		name: media.name,
		duration: source,
		startTime: d.tete,
	}) as CreateUploadAudioElement;

	const rate = d.rapport && Number.isFinite(d.rapport) && d.rapport > 0 && d.rapport !== 1 ? d.rapport : 1;
	// Durée sur la timeline : la source entière à cette vitesse, coupée à `duree` si demandé.
	let duration = roundMediaTime({ time: source / rate });
	if (d.duree != null && Number.isFinite(d.duree) && d.duree > 0) {
		duration = Math.min(duration, mediaTimeFromSeconds({ seconds: d.duree })) as MediaTime;
	}
	// Ce qui dépasse est rogné à la fin (temps source).
	const trimEnd = roundMediaTime({ time: Math.max(0, source - duration * rate) });

	const params: Record<string, unknown> = { ...base.params };
	if (d.fonduSortie && d.fonduSortie > 0) params[CLE_FONDU_SORTIE] = d.fonduSortie;
	const element: CreateUploadAudioElement = {
		...base,
		duration,
		trimEnd,
		sourceDuration: source,
		params: params as CreateUploadAudioElement["params"],
		...(rate !== 1 && { retime: { rate, maintainPitch: true } }),
	};
	return avecSorte(element, d.sorte);
}

export function poserSon(editor: Pick<EditorCore, "timeline">, media: MediaSon, d: PoseSon): void {
	editor.timeline.insertElement({ element: elementSon(media, d), placement: { mode: "auto" } });
}
