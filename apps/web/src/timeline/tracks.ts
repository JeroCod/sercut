import type { TrackType } from "@/timeline";

export const DEFAULT_TRACK_NAMES: Record<TrackType, string> = {
	video: "Piste vidéo",
	text: "Piste de texte",
	audio: "Piste audio",
	graphic: "Piste de formes",
	effect: "Piste d’effets",
} as const;
