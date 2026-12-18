/**
 * Ce que le navigateur sait faire, lu par détection de capacité (jamais par le nom du
 * navigateur). « Disponible » : réglage accepté ; le banc d'essai (banc.ts) le prouve
 * ensuite par un vrai travail.
 */
import { canEncodeAudio } from "mediabunny";

export type Etat = "ok" | "non" | "inconnu";
export type Ligne = { groupe: string; nom: string; etat: Etat; valeur: string };

const OUI = (valeur = "Disponible"): Pick<Ligne, "etat" | "valeur"> => ({ etat: "ok", valeur });
const NON = (valeur = "Indisponible"): Pick<Ligne, "etat" | "valeur"> => ({ etat: "non", valeur });

async function encodeVideo(codec: string, largeur: number, hauteur: number): Promise<boolean> {
	if (typeof VideoEncoder === "undefined") return false;
	try {
		const r = await VideoEncoder.isConfigSupported({
			codec,
			width: largeur,
			height: hauteur,
			bitrate: largeur * hauteur * 4,
			framerate: 30,
		});
		return r.supported === true;
	} catch {
		return false;
	}
}

async function decodeVideo(codec: string): Promise<boolean> {
	if (typeof VideoDecoder === "undefined") return false;
	try {
		return (await VideoDecoder.isConfigSupported({ codec })).supported === true;
	} catch {
		return false;
	}
}

async function encodeAudio(codec: "aac" | "opus"): Promise<boolean> {
	try {
		return await canEncodeAudio(codec, { sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 });
	} catch {
		return false;
	}
}

function webgl2(): { carte: string | null; texture: number } | null {
	try {
		const gl = document.createElement("canvas").getContext("webgl2");
		if (!gl) return null;
		const info = gl.getExtension("WEBGL_debug_renderer_info");
		const carte = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
		const texture = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
		gl.getExtension("WEBGL_lose_context")?.loseContext();
		return { carte, texture };
	} catch {
		return null;
	}
}

async function webgpu(): Promise<boolean> {
	const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
	if (!gpu) return false;
	try {
		return (await gpu.requestAdapter()) != null;
	} catch {
		return false;
	}
}

const Mo = (octets: number) => `${Math.round(octets / 1024 / 1024).toLocaleString("fr-FR")} Mo`;

export async function lireCapacites(): Promise<Ligne[]> {
	const lignes: Ligne[] = [];
	const ajouter = (groupe: string, nom: string, e: Pick<Ligne, "etat" | "valeur">) =>
		lignes.push({ groupe, nom, ...e });

	const gl = webgl2();
	const wgpu = await webgpu();
	ajouter("Moteur graphique", "WebGL2", gl ? OUI() : NON("Absent : le montage ne peut pas s'afficher"));
	ajouter("Moteur graphique", "WebGPU", wgpu ? OUI() : NON("Indisponible (WebGL2 prend le relais)"));
	ajouter(
		"Moteur graphique",
		"Moteur utilisé par le montage",
		wgpu ? OUI("WebGPU") : gl ? OUI("WebGL2") : NON("Aucun"),
	);
	if (gl?.carte) ajouter("Moteur graphique", "Carte graphique", OUI(gl.carte));
	if (gl) ajouter("Moteur graphique", "Taille maximale d'image", OUI(`${gl.texture.toLocaleString("fr-FR")} px`));

	const v: [string, string, Promise<boolean>][] = [
		["Lecture H.264", "Fonctionne", decodeVideo("avc1.640028")],
		["Lecture HEVC (vidéos d'iPhone)", "Fonctionne", decodeVideo("hvc1.1.6.L120.90")],
		["Lecture VP9", "Fonctionne", decodeVideo("vp09.00.10.08")],
		["Export H.264 1080p", "Accepté", encodeVideo("avc1.640028", 1920, 1080)],
		["Export H.264 4K", "Accepté", encodeVideo("avc1.640033", 3840, 2160)],
		["Export VP9 (WebM)", "Accepté", encodeVideo("vp09.00.10.08", 1920, 1080)],
	];
	for (const [nom, oui, p] of v) ajouter("Vidéo", nom, (await p) ? OUI(oui) : NON());

	const aac = await encodeAudio("aac");
	const opus = await encodeAudio("opus");
	ajouter("Son", "Export AAC", aac ? OUI("Accepté") : NON("Indisponible : le studio convertit en AAC"));
	ajouter("Son", "Export Opus", opus ? OUI("Accepté") : NON());
	ajouter("Son", "Son des films rangés dans pince", OUI("AAC, garanti par le studio"));

	try {
		const persiste = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
		ajouter(
			"Stockage",
			"Montages protégés de l'effacement",
			persiste ? OUI("Oui") : { etat: "inconnu", valeur: "Non demandé ou refusé" },
		);
		const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
		if (est?.quota) {
			ajouter("Stockage", "Place utilisée par le montage", OUI(`${Mo(est.usage ?? 0)} sur ${Mo(est.quota)}`));
		}
	} catch {
		ajouter("Stockage", "Stockage du navigateur", { etat: "inconnu", valeur: "Illisible" });
	}
	ajouter("Navigateur", "Cœurs du processeur", OUI(String(navigator.hardwareConcurrency || "?")));
	ajouter("Navigateur", "Écran", OUI(`${screen.width} × ${screen.height}, densité ${window.devicePixelRatio}`));
	return lignes;
}
