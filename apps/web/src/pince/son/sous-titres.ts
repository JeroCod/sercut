/**
 * Sous-titres par pince : le son du film (mixé comme à l'export, gains et fondus compris) part
 * au studio en WAV 16 kHz mono 16 bits, une génération « transcription » le transcrit, son SRT
 * est lu puis posé par l'insertion native d'OpenCut (une seule étape annulable). Rien n'est posé
 * si le film n'a pas de son, si le son dépasse la limite du studio, ou si la génération échoue.
 */
import type { EditorCore } from "@/core";
import { appelStudio, ErreurPince, MESSAGE_RESEAU, messageErreur } from "../api/client";
import { attendreGeneration, creerGeneration, nouvelleIntention } from "./creer";
import { encoderWav, versMono } from "./wav";
import { parseSrt } from "@/subtitles/srt";
import type { SubtitleCue } from "@/subtitles/types";

/** Fréquence du WAV des sous-titres (mono, 16 bits). */
export const FREQUENCE_SOUS_TITRES = 16000;
/** Limite d'envoi du studio : 24 Mo, soit environ 12 min de WAV 16 kHz mono. */
export const LIMITE_WAV = 24 * 1024 * 1024;
export const MESSAGE_SANS_SON = "Le film n'a pas de son à sous-titrer.";

export interface DepsSousTitres {
	/** Son du film en WAV (défaut : `sonDuFilmEnWav`). */
	wav?: (editor: EditorCore) => Promise<ArrayBuffer | null>;
	/** Pose les sous-titres (défaut : `insertCaptionChunksAsTextTrack`). */
	inserer?: (editor: EditorCore, captions: SubtitleCue[]) => string | null;
	/** Intervalle de lecture de la galerie, en ms. */
	intervalle?: number;
	/** Montage ouvert (défaut : celui de l'éditeur). */
	projetCourant?: () => string | null;
}

/**
 * Où en est une transcription : tenu par l'appelant d'un essai à l'autre. Intention tirée au
 * premier essai ; média envoyé ; création acceptée par le studio. Un nouvel essai reprend là où
 * le précédent s'est arrêté : pas de second envoi, pas de seconde demande payante.
 */
export interface SuiviSousTitres {
	intention: string;
	media?: number;
	id?: number;
}

/** Montage changé pendant la transcription : rien n'est posé (elle est dans la galerie). */
export class MontageChange extends Error {
	constructor(readonly id: number) {
		super(`Sous-titres n° ${id} prêts, mais le montage a changé : rien n'est posé ici, ils sont dans la Galerie pince.`);
		this.name = "MontageChange";
	}
}

/** Mixage du film en WAV 16 kHz mono ; null si aucun clip n'a de son. */
export async function sonDuFilmEnWav(
	editor: EditorCore,
	deps: { mixer?: (editor: EditorCore) => Promise<AudioBuffer | null> } = {},
): Promise<ArrayBuffer | null> {
	const mixer =
		deps.mixer ??
		(async (e: EditorCore) => {
			const { createTimelineAudioBuffer } = await import("@/media/audio");
			return createTimelineAudioBuffer({
				tracks: e.scenes.getActiveScene().tracks,
				mediaAssets: e.media.getAssets(),
				duration: e.timeline.getTotalDuration(),
				sampleRate: FREQUENCE_SOUS_TITRES,
			});
		});
	const buffer = await mixer(editor);
	if (!buffer || buffer.length === 0) return null;
	return encoderWav([versMono(buffer)], buffer.sampleRate || FREQUENCE_SOUS_TITRES);
}

const minutes = (octets: number) => Math.round(octets / (FREQUENCE_SOUS_TITRES * 2) / 60);

async function inserer(editor: EditorCore, captions: SubtitleCue[]): Promise<string | null> {
	const { insertCaptionChunksAsTextTrack } = await import("@/subtitles/insert");
	return insertCaptionChunksAsTextTrack({ editor, captions });
}

/**
 * Rend le nombre de sous-titres posés. `signal` arrête l'attente (AbortError), pas la génération.
 * `suivi` (facultatif) est complété à chaque étape et permet de reprendre sans repayer.
 * `projet` (facultatif) : montage du clic ; s'il n'est plus ouvert à la fin, `MontageChange`.
 */
export async function sousTitresParPince(
	editor: EditorCore,
	d: {
		modele: string;
		langue: string;
		plafond: string;
		signal: AbortSignal;
		surEtat: (texte: string) => void;
		suivi?: SuiviSousTitres;
		projet?: string | null;
	},
	deps: DepsSousTitres = {},
): Promise<number> {
	const suivi = d.suivi ?? { intention: nouvelleIntention() };
	if (suivi.id === undefined) {
		if (suivi.media === undefined) {
			d.surEtat("Mixage du son du film…");
			const wav = await (deps.wav ?? sonDuFilmEnWav)(editor);
			if (!wav) throw new Error(MESSAGE_SANS_SON);
			if (wav.byteLength > LIMITE_WAV) {
				throw new Error(
					`Le son du film est trop long pour le studio (${minutes(wav.byteLength)} min, 12 min au plus) : rien n'est envoyé. Coupe le film ou sous-titre une partie seulement.`,
				);
			}

			d.surEtat("Envoi du son au studio…");
			const nom = `sous-titres-${new Date().toISOString().replace(/[:.]/g, "-")}.wav`;
			const r = await appelStudio(`/api/medias?${new URLSearchParams({ role: "voix", nom })}`, {
				method: "PUT",
				headers: { "Content-Type": "audio/wav" },
				body: new Blob([wav], { type: "audio/wav" }),
			});
			if (!r.ok) throw new ErreurPince(await messageErreur(r), r.status);
			suivi.media = ((await r.json()) as { id: number }).id;
		}

		const reglages: Record<string, unknown> = { plafond: d.plafond };
		if (d.langue && d.langue !== "auto") reglages.langue = d.langue;
		d.surEtat("Demande au studio…");
		suivi.id = (
			await creerGeneration({
				sorte: "transcription",
				modele: d.modele,
				prompt: "",
				reglages,
				entrees: { source: suivi.media },
				intention: suivi.intention,
				prixMax: d.plafond,
			})
		).id;
	}
	const id = suivi.id;

	const EN_COURS = "Transcription en cours…";
	d.surEtat(EN_COURS);
	await attendreGeneration(id, d.signal, () => {}, deps.intervalle, (perdu) =>
		d.surEtat(perdu ? "Studio injoignable, nouvel essai…" : EN_COURS),
	);

	const rs = await appelStudio(`/api/generations/${id}/srt`);
	if (!rs.ok) throw new ErreurPince(await messageErreur(rs), rs.status);
	const texte = await rs.text().catch(() => Promise.reject(new ErreurPince(MESSAGE_RESEAU, 0)));
	const { captions } = parseSrt({ input: texte });
	if (captions.length === 0) throw new Error(`Aucun sous-titre dans la création n° ${id}.`);

	if (d.projet !== undefined) {
		const courant = (deps.projetCourant ?? (() => editor.project.getActiveOrNull()?.metadata.id ?? null))();
		if (courant !== d.projet) throw new MontageChange(id);
	}
	d.surEtat("Pose des sous-titres…");
	if (deps.inserer) deps.inserer(editor, captions);
	else await inserer(editor, captions);
	return captions.length;
}

/** Clé des préférences de la page Générer du studio (même origine, `localStorage`). */
export const CLE_PREFS_STUDIO = "studio.generer.v2";

/**
 * Modèle de transcription par défaut : celui que le studio a gardé (page Générer), s'il est
 * dans la liste ; sinon le premier.
 */
export function modeleParDefaut<T extends { id: string }>(
	modeles: T[],
	lire: () => string | null = () => {
		try {
			return globalThis.localStorage?.getItem(CLE_PREFS_STUDIO) ?? null;
		} catch {
			return null;
		}
	},
): T | undefined {
	try {
		const choisi = JSON.parse(lire() ?? "null")?.transcription?.modele;
		const m = typeof choisi === "string" ? modeles.find((x) => x.id === choisi) : undefined;
		if (m) return m;
	} catch {
		/* préférences illisibles */
	}
	return modeles[0];
}
