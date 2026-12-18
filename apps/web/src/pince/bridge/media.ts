/**
 * Import d'une création pince dans le projet OpenCut ouvert, par le pipeline natif
 * (processMediaAssets puis addMediaAsset) : le média devient un média ordinaire du projet.
 * Une création déjà importée est réutilisée ; deux demandes simultanées n'en font qu'une.
 */
import { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import { appelStudio, ErreurPince, MESSAGE_RESEAU, messageErreur } from "../api/client";
import { type Generation, nomFichier, urlMedia, utilisable } from "../api/generations";
import { relier } from "../serveur/logique";
import { lier, mediaLie } from "./links";

const enCours = new Map<string, Promise<MediaAsset | null>>();

/**
 * Rend le média du projet, ou null si le projet a changé pendant l'import (rien n'est alors
 * ajouté nulle part : le média irait dans la liste du nouveau projet mais dans le stockage de
 * l'ancien).
 */
export function importerGeneration(g: Generation): Promise<MediaAsset | null> {
	const editor = EditorCore.getInstance();
	const projet = editor.project.getActive();
	if (!projet) return Promise.reject(new Error("aucun projet ouvert"));
	const projetId = projet.metadata.id;
	const cle = `${projetId}:${g.id}`;
	const deja = enCours.get(cle);
	if (deja) return deja;
	const p = importer(editor, projetId, g).finally(() => enCours.delete(cle));
	enCours.set(cle, p);
	return p;
}

function toujoursOuvert(editor: EditorCore, projetId: string): boolean {
	return editor.project.getActiveOrNull()?.metadata.id === projetId;
}

async function importer(editor: EditorCore, projetId: string, g: Generation): Promise<MediaAsset | null> {
	if (!utilisable(g) || g.media_id == null) {
		throw new Error(`la création n° ${g.id} n'est pas prête (${g.etat})`);
	}
	const medias = editor.media.getAssets();
	const existant = mediaLie({
		stockage: localStorage,
		projetId,
		generationId: g.id,
		mediasExistants: new Set(medias.map((m) => m.id)),
	});
	if (existant) {
		const m = medias.find((x) => x.id === existant);
		if (m) {
			relier(localStorage, projetId, m.id, { media: g.media_id, nom: m.name, type: m.type });
			return m;
		}
	}
	const r = await appelStudio(urlMedia(g.media_id));
	if (!r.ok) throw new ErreurPince(await messageErreur(r), r.status);
	const blob = await r.blob().catch(() => Promise.reject(new ErreurPince(MESSAGE_RESEAU, 0)));
	const fichier = new File([blob], nomFichier(g), { type: blob.type || r.headers.get("Content-Type") || "" });
	if (!toujoursOuvert(editor, projetId)) return null;
	const [traite] = await processMediaAssets({ files: [fichier] });
	if (!traite) throw new Error(`la création n° ${g.id} n'a pas pu être lue par le montage`);
	if (!toujoursOuvert(editor, projetId)) return null;
	const ajoute = await editor.media.addMediaAsset({ projectId: projetId, asset: traite });
	if (!ajoute) throw new Error(`la création n° ${g.id} n'a pas pu être enregistrée dans le projet`);
	lier({ stockage: localStorage, projetId, generationId: g.id, mediaId: ajoute.id });
	// Sauvegarde serveur : ce média du projet est déjà au studio, il ne sera jamais renvoyé.
	relier(localStorage, projetId, ajoute.id, { media: g.media_id, nom: ajoute.name, type: ajoute.type });
	return ajoute;
}

const importsMedia = new Map<string, Promise<MediaAsset | null>>();

/**
 * Import d'un média du studio qui n'a pas de génération (voix enregistrée au micro) : même
 * pipeline natif que `importerGeneration`, puis lien média pince pour qu'il ne soit jamais
 * renvoyé. Null si le projet a changé pendant l'import.
 */
export function importerMedia(id: number, nom: string): Promise<MediaAsset | null> {
	const editor = EditorCore.getInstance();
	const projet = editor.project.getActive();
	if (!projet) return Promise.reject(new Error("aucun projet ouvert"));
	const projetId = projet.metadata.id;
	const cle = `${projetId}:media:${id}`;
	const deja = importsMedia.get(cle);
	if (deja) return deja;
	const p = importerFichier(editor, projetId, id, nom).finally(() => importsMedia.delete(cle));
	importsMedia.set(cle, p);
	return p;
}

async function importerFichier(
	editor: EditorCore,
	projetId: string,
	id: number,
	nom: string,
): Promise<MediaAsset | null> {
	const r = await appelStudio(urlMedia(id));
	if (!r.ok) throw new ErreurPince(await messageErreur(r), r.status);
	const blob = await r.blob().catch(() => Promise.reject(new ErreurPince(MESSAGE_RESEAU, 0)));
	const fichier = new File([blob], nom, { type: blob.type || r.headers.get("Content-Type") || "" });
	if (!toujoursOuvert(editor, projetId)) return null;
	const [traite] = await processMediaAssets({ files: [fichier] });
	if (!traite) throw new Error(`le média n° ${id} n'a pas pu être lu par le montage`);
	if (!toujoursOuvert(editor, projetId)) return null;
	const ajoute = await editor.media.addMediaAsset({ projectId: projetId, asset: traite });
	if (!ajoute) throw new Error(`le média n° ${id} n'a pas pu être enregistré dans le projet`);
	relier(localStorage, projetId, ajoute.id, { media: id, nom: ajoute.name, type: ajoute.type });
	return ajoute;
}
