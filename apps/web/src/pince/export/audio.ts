import { canEncodeAudio, type Quality } from "mediabunny";

/**
 * Codec du son exporté. MP4 : AAC si l'encodeur du navigateur l'accepte avec les vrais
 * réglages du film (fréquence, canaux, débit), sinon Opus, que le studio convertit en AAC à
 * la réception (pince/studio/normalisation.py). WebM : Opus.
 * `canEncodeAudio` (mediabunny) compte aussi ses encodeurs ajoutés, et reste faux sans
 * `AudioEncoder` : l'ancien test gardait alors AAC sans l'avoir vérifié.
 */
export async function choisirCodecAudio({
	format,
	sampleRate,
	numberOfChannels,
	bitrate,
}: {
	format: "mp4" | "webm";
	sampleRate: number;
	numberOfChannels: number;
	bitrate: Quality;
}): Promise<"aac" | "opus"> {
	if (format === "webm") return "opus";
	try {
		if (await canEncodeAudio("aac", { sampleRate, numberOfChannels, bitrate })) return "aac";
	} catch {
		// Réglages refusés par la vérification : Opus, converti par le studio.
	}
	return "opus";
}
