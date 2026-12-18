/**
 * Banc d'essai réel, lancé à la demande depuis l'écran de diagnostic : un vrai encodage
 * H.264 1080p, son décodage, et l'envoi d'images vers la carte graphique (le chemin de
 * chaque image de l'aperçu). Rien n'est envoyé au studio ; tout reste dans la page.
 */
import { avccConforme, encodeurNatif, reparerAvcc } from "../export/avcc";

const LARGEUR = 1920;
const HAUTEUR = 1080;
const IMAGES = 90;
const CODEC = "avc1.640028";

export type Accel = "no-preference" | "prefer-hardware";
export type Encodage = {
	accel: Accel;
	imagesParSeconde: number;
	entete: "conforme" | "réparé" | "absent" | "irréparable";
	chunks: EncodedVideoChunk[];
	description: Uint8Array | null;
};
export type Resultat = {
	encodages: Encodage[];
	decodage: { imagesParSeconde: number; images: number } | null;
	televersementMs: number | null;
	/** Informations (pas des pannes) : réglage non proposé par ce navigateur. */
	notes: string[];
	erreurs: string[];
};

function dessiner(ctx: OffscreenCanvasRenderingContext2D, i: number) {
	const g = ctx.createLinearGradient(0, 0, LARGEUR, HAUTEUR);
	g.addColorStop(0, `hsl(${(i * 4) % 360} 70% 45%)`);
	g.addColorStop(1, `hsl(${(i * 4 + 180) % 360} 70% 30%)`);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
	ctx.fillStyle = "#fff";
	ctx.font = "bold 160px sans-serif";
	ctx.fillText(`pince ${i}`, 120 + i * 8, 560);
}

async function encoder(accel: Accel): Promise<Encodage> {
	const chunks: EncodedVideoChunk[] = [];
	let description: Uint8Array | null = null;
	let erreur: unknown = null;
	const enc = new (encodeurNatif())({
		output: (c, meta) => {
			chunks.push(c);
			const d = meta?.decoderConfig?.description;
			if (d && !description) {
				description = ArrayBuffer.isView(d)
					? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice()
					: new Uint8Array(d as ArrayBuffer).slice();
			}
		},
		error: (e) => {
			erreur = e;
		},
	});
	enc.configure({
		codec: CODEC,
		width: LARGEUR,
		height: HAUTEUR,
		bitrate: 8_000_000,
		framerate: 30,
		latencyMode: "quality",
		hardwareAcceleration: accel,
		avc: { format: "avc" },
	});
	const toile = new OffscreenCanvas(LARGEUR, HAUTEUR);
	const ctx = toile.getContext("2d");
	if (!ctx) throw new Error("toile 2D indisponible");
	const debut = performance.now();
	for (let i = 0; i < IMAGES; i++) {
		dessiner(ctx, i);
		const f = new VideoFrame(toile, { timestamp: Math.round((i * 1e6) / 30) });
		enc.encode(f, { keyFrame: i % 60 === 0 });
		f.close();
		// Comme l'export réel : on n'empile pas plus de quelques images en attente.
		while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1));
	}
	await enc.flush();
	const duree = (performance.now() - debut) / 1000;
	enc.close();
	if (erreur) throw erreur;
	let entete: Encodage["entete"] = "absent";
	const d = description as Uint8Array | null;
	if (d) {
		entete = avccConforme(d) ? "conforme" : reparerAvcc(d) ? "réparé" : "irréparable";
	}
	return { accel, imagesParSeconde: IMAGES / duree, entete, chunks, description: d };
}

async function decoder(e: Encodage): Promise<{ imagesParSeconde: number; images: number }> {
	let images = 0;
	let erreur: unknown = null;
	const dec = new VideoDecoder({
		output: (f) => {
			images++;
			f.close();
		},
		error: (x) => {
			erreur = x;
		},
	});
	const description = e.description ? (reparerAvcc(e.description) ?? e.description) : undefined;
	dec.configure({ codec: CODEC, codedWidth: LARGEUR, codedHeight: HAUTEUR, description });
	const debut = performance.now();
	for (const c of e.chunks) dec.decode(c);
	await dec.flush();
	const duree = (performance.now() - debut) / 1000;
	dec.close();
	if (erreur) throw erreur;
	return { imagesParSeconde: images / duree, images };
}

/** Durée moyenne d'envoi d'une image 1080p vers la carte graphique (WebGL2). */
function televerser(): number | null {
	const toile = document.createElement("canvas");
	toile.width = 64;
	toile.height = 64;
	const gl = toile.getContext("webgl2");
	if (!gl) return null;
	const source = new OffscreenCanvas(LARGEUR, HAUTEUR);
	const ctx = source.getContext("2d");
	if (!ctx) return null;
	const tex = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, tex);
	const n = 40;
	const pixel = new Uint8Array(4);
	const debut = performance.now();
	for (let i = 0; i < n; i++) {
		dessiner(ctx, i);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
		gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // attend la fin réelle
	}
	const ms = (performance.now() - debut) / n;
	gl.getExtension("WEBGL_lose_context")?.loseContext();
	return ms;
}

export async function lancerBanc(): Promise<Resultat> {
	const r: Resultat = { encodages: [], decodage: null, televersementMs: null, notes: [], erreurs: [] };
	if (typeof VideoEncoder === "undefined") {
		r.erreurs.push("Ce navigateur n'a pas d'encodeur vidéo (WebCodecs).");
		return r;
	}
	for (const accel of ["no-preference", "prefer-hardware"] as const) {
		try {
			const ok = await encodeurNatif().isConfigSupported({
				codec: CODEC,
				width: LARGEUR,
				height: HAUTEUR,
				hardwareAcceleration: accel,
			});
			if (!ok.supported) {
				r.notes.push(
					accel === "prefer-hardware"
						? "Encodage par la puce vidéo : non proposé par ce navigateur (l'automatique est utilisé)."
						: "Encodage automatique : refusé par ce navigateur.",
				);
				continue;
			}
			r.encodages.push(await encoder(accel));
		} catch (e) {
			r.erreurs.push(`Encodage (${accel === "prefer-hardware" ? "puce vidéo" : "automatique"}) : ${e instanceof Error ? e.message : String(e)}`);
		}
	}
	const base = r.encodages[0];
	if (base) {
		try {
			r.decodage = await decoder(base);
		} catch (e) {
			r.erreurs.push(`Décodage : ${e instanceof Error ? e.message : String(e)}`);
		}
	}
	try {
		r.televersementMs = televerser();
	} catch (e) {
		r.erreurs.push(`Envoi vers la carte graphique : ${e instanceof Error ? e.message : String(e)}`);
	}
	for (const e of r.encodages) e.chunks = []; // libère la mémoire
	return r;
}

/** Verdict lisible pour un débit d'images (projet à 30 images/s). */
export function verdict(imagesParSeconde: number): string {
	if (imagesParSeconde >= 60) return "rapide";
	if (imagesParSeconde >= 30) return "suffisant";
	if (imagesParSeconde >= 15) return "lent";
	return "très lent";
}
