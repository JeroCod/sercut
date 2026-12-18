/**
 * Réparation de l'en-tête H.264 (« avcC ») fourni par l'encodeur WebCodecs.
 *
 * Constaté sur Firefox 155 : `decoderConfig.description` porte chaque SPS/PPS avec son octet
 * d'en-tête en double et des bits réservés à zéro. Les images portent les bons SPS/PPS, donc
 * ffmpeg lit le film, mais QuickTime et Safari lisent d'abord cet en-tête et peuvent refuser.
 * On le rebâtit à la sortie de l'encodeur, d'après son contenu (aucune détection de navigateur).
 * Le studio refait la même vérification à la réception (pince/studio/normalisation.py).
 */

const PROFILS_HIGH = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135]);
const PROFILS_CONNUS = new Set([66, 77, 88, ...PROFILS_HIGH]);
const PROFILS_ETENDUS = new Set([100, 110, 122, 144]);

type Avcc = { taille: number; sps: Uint8Array[]; pps: Uint8Array[]; reste: Uint8Array };

function lire(d: Uint8Array): Avcc | null {
	if (d.length < 7 || d[0] !== 1) return null;
	const taille = d[4] & 3;
	let i = 6;
	const sps: Uint8Array[] = [];
	const pps: Uint8Array[] = [];
	for (const [liste, compte] of [
		[sps, d[5] & 0x1f],
		[pps, -1],
	] as const) {
		let n = compte;
		if (n < 0) {
			if (i >= d.length) return null;
			n = d[i++];
		}
		for (let k = 0; k < n; k++) {
			if (i + 2 > d.length) return null;
			const lg = (d[i] << 8) | d[i + 1];
			const nal = d.subarray(i + 2, i + 2 + lg);
			if (lg === 0 || nal.length !== lg) return null;
			liste.push(nal);
			i += 2 + lg;
		}
	}
	return { taille, sps, pps, reste: d.subarray(i) };
}

const double = (nal: Uint8Array, type: number) =>
	nal.length >= 2 && nal[0] === nal[1] && (nal[0] & 0x1f) === type;

export function avccConforme(d: Uint8Array): boolean {
	const a = lire(d);
	if (!a || (d[4] & 0xfc) !== 0xfc || (d[5] & 0xe0) !== 0xe0) return false;
	if (a.sps.length === 0 || a.pps.length === 0) return false;
	if (a.sps.some((s) => !PROFILS_CONNUS.has(s[1]) || double(s, 7))) return false;
	if (a.pps.some((p) => double(p, 8))) return false;
	return !(PROFILS_ETENDUS.has(d[1]) && a.reste.length < 4);
}

/** Charge utile sans octets anti-émulation (00 00 03), en-tête NAL exclu. */
function rbsp(nal: Uint8Array): Uint8Array {
	const out: number[] = [];
	let zeros = 0;
	for (let i = 1; i < nal.length; i++) {
		const b = nal[i];
		if (zeros >= 2 && b === 3) {
			zeros = 0;
			continue;
		}
		out.push(b);
		zeros = b === 0 ? zeros + 1 : 0;
	}
	return Uint8Array.from(out);
}

function extensionHigh(sps: Uint8Array): number[] {
	const d = rbsp(sps);
	let bit = 0;
	const u = (n: number) => {
		let v = 0;
		for (let k = 0; k < n; k++, bit++) {
			if (bit >= d.length * 8) throw new Error("SPS tronqué");
			v = (v << 1) | ((d[bit >> 3] >> (7 - (bit & 7))) & 1);
		}
		return v;
	};
	const ue = () => {
		let z = 0;
		while (u(1) === 0) if (++z > 31) throw new Error("SPS illisible");
		return (1 << z) - 1 + u(z);
	};
	const profil = u(8);
	u(16);
	ue();
	let chroma = 1;
	let luma = 0;
	let chrom = 0;
	if (PROFILS_HIGH.has(profil)) {
		chroma = ue();
		if (chroma === 3) u(1);
		luma = ue();
		chrom = ue();
	}
	return [0xfc | (chroma & 3), 0xf8 | (luma & 7), 0xf8 | (chrom & 7), 0];
}

/** L'avcC rebâti, ou null s'il est déjà conforme ou irrécupérable. */
export function reparerAvcc(d: Uint8Array): Uint8Array | null {
	if (avccConforme(d)) return null;
	const a = lire(d);
	if (!a) return null;
	let { sps, pps } = a;
	if (sps.some((s) => double(s, 7) && !PROFILS_CONNUS.has(s[1]))) {
		sps = sps.map((s) => (double(s, 7) ? s.subarray(1) : s));
		pps = pps.map((p) => (double(p, 8) ? p.subarray(1) : p));
	}
	if (
		sps.length === 0 ||
		pps.length === 0 ||
		sps.some((s) => (s[0] & 0x1f) !== 7 || !PROFILS_CONNUS.has(s[1])) ||
		pps.some((p) => (p[0] & 0x1f) !== 8)
	) {
		return null;
	}
	const s0 = sps[0];
	const out: number[] = [1, s0[1], s0[2], s0[3], 0xfc | a.taille, 0xe0 | sps.length];
	for (const s of sps) out.push(s.length >> 8, s.length & 0xff, ...s);
	out.push(pps.length);
	for (const p of pps) out.push(p.length >> 8, p.length & 0xff, ...p);
	if (PROFILS_ETENDUS.has(s0[1])) {
		try {
			out.push(...extensionHigh(s0));
		} catch {
			return null;
		}
	}
	return Uint8Array.from(out);
}

function enOctets(source: AllowSharedBufferSource): Uint8Array {
	if (source instanceof Uint8Array) return source;
	if (ArrayBuffer.isView(source)) {
		return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
	}
	return new Uint8Array(source);
}

let installee = false;
let natif: typeof VideoEncoder | null = null;

/** L'encodeur du navigateur, sans l'enveloppe : le diagnostic doit voir ce qu'il produit
 * vraiment, même après un export dans la même page. */
export function encodeurNatif(): typeof VideoEncoder {
	return natif ?? globalThis.VideoEncoder;
}

/**
 * Enveloppe `VideoEncoder` (une seule fois) : toute description H.264 mal formée sortant de
 * l'encodeur est rebâtie avant d'atteindre le multiplexeur (mediabunny).
 */
export function installerReparationAvcc(): void {
	if (installee || typeof globalThis.VideoEncoder !== "function") return;
	installee = true;
	const Origine = globalThis.VideoEncoder;
	natif = Origine;
	class VideoEncoderRepare extends Origine {
		constructor(init: VideoEncoderInit) {
			super({
				...init,
				output: (chunk, meta) => {
					const desc = meta?.decoderConfig?.description;
					const codec = meta?.decoderConfig?.codec ?? "";
					if (desc && /^avc[13]\./.test(codec)) {
						const neuf = reparerAvcc(enOctets(desc));
						if (neuf) {
							init.output(chunk, {
								...meta,
								decoderConfig: { ...meta.decoderConfig, description: neuf },
							} as EncodedVideoChunkMetadata);
							return;
						}
					}
					init.output(chunk, meta);
				},
			});
		}
	}
	globalThis.VideoEncoder = VideoEncoderRepare as typeof VideoEncoder;
}
