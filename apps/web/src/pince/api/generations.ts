import { lireJson } from "./client";

export type SortePince = "image" | "video" | "voix" | "musique" | "bruitage" | "transcription";
export type TypeOpenCut = "image" | "video" | "audio";

/** Une création de la galerie pince, telle que `GET /api/generations` la décrit. */
export interface Generation {
	id: number;
	sorte: SortePince;
	modele: string;
	prompt: string;
	reglages: { duree?: number; format?: string } & Record<string, unknown>;
	media_id: number | null;
	etat: string;
	message: string | null;
}

export interface PageGalerie {
	generations: Generation[];
	suite: boolean;
}

export function listerGenerations({ avant }: { avant?: number } = {}): Promise<PageGalerie> {
	const q = avant ? `?avant=${encodeURIComponent(String(avant))}` : "";
	return lireJson<PageGalerie>(`/api/generations${q}`);
}

/** Type de média OpenCut d'une sorte pince ; null si elle ne se monte pas (sous-titres). */
export function typeOpenCut(sorte: SortePince): TypeOpenCut | null {
	if (sorte === "image" || sorte === "video") return sorte;
	if (sorte === "voix" || sorte === "musique" || sorte === "bruitage") return "audio";
	return null;
}

/** Une création se pose sur la timeline seulement terminée, avec son fichier. */
export function utilisable(g: Generation): boolean {
	return g.etat === "faite" && g.media_id != null && typeOpenCut(g.sorte) !== null;
}

export function urlMedia(mediaId: number): string {
	return `/media/${mediaId}`;
}

/** WebP léger (grand côté 640 px) servi par le studio : les galeries ne chargent jamais
 * l'original, qui peut peser 22 Mo (65 Mo décodé). L'original n'est lu qu'à l'import. */
export function urlVignette(mediaId: number): string {
	return `/media/${mediaId}/vignette`;
}

const EXTENSIONS: Record<SortePince, string> = {
	image: ".png",
	video: ".mp4",
	voix: ".mp3",
	musique: ".mp3",
	bruitage: ".mp3",
	transcription: ".srt",
};

/** Nom du média importé dans le projet : numéro et début du prompt. */
export function nomFichier(g: Generation): string {
	const debut = (g.prompt || g.sorte).split(/\s+/).slice(0, 6).join(" ").replace(/[/\\:*?"<>|]/g, " ");
	return `n${g.id} ${debut}`.trim().slice(0, 80) + EXTENSIONS[g.sorte];
}

/** Nom du catalogue sans le fournisseur ni la parenthèse (comme la page Générer). */
export function nomOfficielCourt(nom: string): string {
	return nom.replace(/^[^:]+:\s*/, "").replace(/\s*\(.*\)\s*$/, "");
}

/** Nom court d'un modèle absent du catalogue (« x-ai/grok-imagine-video » -> « Grok Imagine Video »). */
export function nomModeleCourt(modele: string): string {
	const brut = (modele.split("/").pop() || modele).replace(/:.*$/, "").replace(/[-_]+/g, " ").trim();
	return brut.replace(/(^|\s)(\p{L})/gu, (_t, e, c) => e + c.toUpperCase()) || "modèle inconnu";
}

export type FiltreGalerie = "tout" | "video" | "image" | "son";

export function passeFiltre(g: Generation, filtre: FiltreGalerie): boolean {
	if (filtre === "tout") return typeOpenCut(g.sorte) !== null;
	if (filtre === "son") return typeOpenCut(g.sorte) === "audio";
	return g.sorte === filtre;
}

/**
 * Message à montrer quand la liste visible (après filtre) est vide. `null` = ne rien montrer.
 * « vide » : aucune création du tout et plus aucune page à charger ; « filtre » : des créations
 * existent (ou d'autres pages restent à charger) mais aucune ne passe le filtre courant.
 */
export function messageGalerieVide({
	total,
	suite,
	visibles,
}: {
	total: number;
	suite: boolean;
	visibles: number;
}): "vide" | "filtre" | null {
	if (visibles > 0) return null;
	if (total === 0 && !suite) return "vide";
	return "filtre";
}
