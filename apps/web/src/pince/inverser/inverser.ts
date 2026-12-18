/**
 * Inverser un clip vidéo (comme Videoleap) : le clip lit sa source à l'envers, coupe gardée.
 *
 * 1. Le média du clip est relié à un média pince (table `pinceMedias` ; sinon comme la
 *    sauvegarde serveur : création de la galerie, ou fichier envoyé une fois au studio).
 * 2. Le studio rend la version inversée (`POST /api/medias/<id>/inverse`), calculée une fois
 *    et gardée au magasin. Pendant le calcul, la timeline reste utilisable.
 * 3. Le média inversé entre au projet par l'import natif (`processMediaAssets`, puis
 *    AddMediaAssetCommand), sauf s'il y est déjà ; puis la source du clip est remplacée, bornes
 *    recalculées (`bornesInversees`), vitesse gardée. Un seul lot (BatchCommand) : un Ctrl+Z
 *    défait tout.
 * Le couple (original, inversé) est noté sur le clip (`CLE_COUPLE`) : réinverser revient au
 * média d'origine sans appeler le studio.
 */
import { toast } from "sonner";
import { BatchCommand } from "@/commands";
import type { Command } from "@/commands/base-command";
import { AddMediaAssetCommand } from "@/commands/media";
import { UpdateElementsCommand } from "@/commands/timeline";
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import { findTrackInSceneTracks, type TimelineElement, type VideoElement } from "@/timeline";
import { mediaTimeFromSeconds } from "@/wasm";
import { ErreurPince, messageErreur } from "../api/client";
import { urlMedia } from "../api/generations";
import { mediaPinceDe } from "../serveur/envoi";
import { lireTable, relier } from "../serveur/logique";
import { bornesRetour, CLE_AVANT, CLE_COUPLE, mediaDuProjet, noterBornes, nomInverse } from "./logique";

type Cible = { trackId: string; elementId: string };

let enCours = false;
const ecouteurs = new Set<(enCours: boolean) => void>();

/** Pour l'outil : être prévenu du début et de la fin d'un calcul (libellé « Inversion… »). */
export function ecouterInversion(f: (enCours: boolean) => void): () => void {
	ecouteurs.add(f);
	return () => ecouteurs.delete(f);
}

function poser(v: boolean): void {
	enCours = v;
	for (const f of ecouteurs) f(v);
}

export function inversionEnCours(): boolean {
	return enCours;
}

function trouver(editor: EditorCore, cible: Cible): TimelineElement | undefined {
	return findTrackInSceneTracks({ tracks: editor.scenes.getActiveScene().tracks, trackId: cible.trackId })?.elements.find(
		(el) => el.id === cible.elementId,
	);
}

/** Remplace la source du clip par `mediaId` (durée `secondes`) ; `ajout` d'abord s'il y en a un. */
function remplacer(
	editor: EditorCore,
	cible: Cible,
	clip: VideoElement,
	mediaId: string,
	secondes: number | undefined,
	ajout: AddMediaAssetCommand | null,
): boolean {
	if (!(typeof secondes === "number" && secondes > 0)) throw new Error("durée du média inversé illisible");
	const bornes = bornesRetour(clip, clip.params[CLE_AVANT], mediaTimeFromSeconds({ seconds: secondes }));
	if (!bornes) throw new Error("la partie visible du clip est hors de la version inversée");
	const patch = {
		mediaId,
		...bornes,
		params: { [CLE_COUPLE]: clip.mediaId, [CLE_AVANT]: noterBornes(clip) },
	} as unknown as Partial<TimelineElement>;
	const maj = new UpdateElementsCommand({ updates: [{ ...cible, patch }] });
	const commandes: Command[] = ajout ? [ajout, maj] : [maj];
	editor.command.execute({ command: commandes.length > 1 ? new BatchCommand(commandes) : maj });
	return true;
}

/** Inverse le clip vidéo `cible`. Rend vrai si le clip a été inversé. */
export async function inverserClip(editor: EditorCore, cible: Cible): Promise<boolean> {
	if (enCours) return false;
	const clip = trouver(editor, cible);
	const projet = editor.project.getActiveOrNull();
	if (!clip || clip.type !== "video" || !projet) return false;
	const projetId = projet.metadata.id;
	const assets = editor.media.getAssets();

	// Couple connu : retour au média d'origine (ou à l'inversé), sans appel au studio.
	const couple = clip.params[CLE_COUPLE];
	const autre = typeof couple === "string" ? assets.find((a) => a.id === couple) : undefined;
	if (autre) {
		try {
			remplacer(editor, cible, clip, autre.id, autre.duration, null);
			toast.success("Clip inversé", { description: "Ctrl+Z pour revenir." });
			return true;
		} catch (erreur) {
			toast.error("Inversion impossible", { description: erreur instanceof Error ? erreur.message : undefined });
			return false;
		}
	}

	const source = assets.find((a) => a.id === clip.mediaId);
	if (!source) {
		toast.error("Source du clip introuvable");
		return false;
	}
	poser(true);
	const avis = toast.loading("Inversion…", {
		description: "Le studio prépare la version inversée. Le montage reste utilisable.",
	});
	try {
		const pince = await mediaPinceDe(projetId, source.id);
		if (pince === null) throw new Error("le studio a refusé la source du clip");
		const r = await fetch(`/api/medias/${pince}/inverse`, {
			method: "POST",
			credentials: "same-origin",
			headers: { "Content-Type": "application/json" },
			body: "{}",
		});
		if (!r.ok) throw new ErreurPince(await messageErreur(r), r.status);
		const inverse = ((await r.json()) as { id: number }).id;

		const ouvert = () => editor.project.getActiveOrNull()?.metadata.id === projetId;
		let mediaId = mediaDuProjet(
			lireTable(localStorage, projetId),
			inverse,
			new Set(editor.media.getAssets().map((a) => a.id)),
		);
		let secondes = mediaId ? editor.media.getAssets().find((a) => a.id === mediaId)?.duration : undefined;
		let ajout: AddMediaAssetCommand | null = null;
		let nom = source.name;
		if (!mediaId) {
			const f = await fetch(urlMedia(inverse), { credentials: "same-origin" });
			if (!f.ok) throw new ErreurPince(await messageErreur(f), f.status);
			const blob = await f.blob();
			nom = nomInverse(source.name);
			const fichier = new File([blob], nom, { type: blob.type || "video/mp4" });
			if (!ouvert()) {
				toast.dismiss(avis);
				return false;
			}
			const [traite] = await processMediaAssets({ files: [fichier] });
			if (!traite) throw new Error("le montage n'a pas pu lire la version inversée");
			ajout = new AddMediaAssetCommand({ projectId: projetId, asset: traite });
			mediaId = ajout.getAssetId();
			secondes = traite.duration;
		}

		// Pendant l'attente, le clip a pu changer : on revérifie avant d'écrire.
		const actuel = trouver(editor, cible);
		if (!ouvert() || !actuel || actuel.type !== "video" || actuel.mediaId !== clip.mediaId) {
			toast.error("Le clip a changé pendant l'inversion", { id: avis, description: "Relancez Inverser." });
			return false;
		}
		remplacer(editor, cible, actuel, mediaId, secondes, ajout);
		// Sauvegarde serveur : ce média du projet est déjà au studio, il ne sera jamais renvoyé.
		relier(localStorage, projetId, mediaId, { media: inverse, nom, type: "video" });
		toast.success("Clip inversé", { id: avis, description: "Ctrl+Z pour revenir." });
		return true;
	} catch (erreur) {
		console.error("Inverser :", erreur);
		// `fetch` rejeté (TypeError) : réseau coupé ; sinon le message (français) du studio.
		const injoignable = !(erreur instanceof Error) || erreur instanceof TypeError;
		toast.error("Inversion impossible", {
			id: avis,
			description: injoignable ? "studio injoignable (réseau ou VPN coupé)" : erreur.message,
		});
		return false;
	} finally {
		poser(false);
	}
}
