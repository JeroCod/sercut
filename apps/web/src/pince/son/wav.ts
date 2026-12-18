/** WAV PCM 16 bits (entête RIFF de 44 octets, canaux entrelacés) et mixage mono. */

/** Fréquence du WAV de la voix au micro. */
export const FREQUENCE_MICRO = 48000;

export function encoderWav(canaux: Float32Array[], frequence: number): ArrayBuffer {
	const n = canaux.length;
	const trames = n > 0 ? canaux[0].length : 0;
	const octets = trames * n * 2;
	const buf = new ArrayBuffer(44 + octets);
	const v = new DataView(buf);
	const texte = (o: number, s: string) => {
		for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
	};
	texte(0, "RIFF");
	v.setUint32(4, 36 + octets, true);
	texte(8, "WAVE");
	texte(12, "fmt ");
	v.setUint32(16, 16, true);
	v.setUint16(20, 1, true);
	v.setUint16(22, n, true);
	v.setUint32(24, frequence, true);
	v.setUint32(28, frequence * n * 2, true);
	v.setUint16(32, n * 2, true);
	v.setUint16(34, 16, true);
	texte(36, "data");
	v.setUint32(40, octets, true);
	let o = 44;
	for (let i = 0; i < trames; i++) {
		for (let c = 0; c < n; c++) {
			const x = Math.max(-1, Math.min(1, canaux[c][i]));
			v.setInt16(o, x < 0 ? Math.round(x * 32768) : Math.round(x * 32767), true);
			o += 2;
		}
	}
	return buf;
}

/** Moyenne des canaux d'un AudioBuffer. */
export function versMono(buffer: AudioBuffer): Float32Array {
	const n = buffer.numberOfChannels;
	const sortie = new Float32Array(buffer.length);
	for (let c = 0; c < n; c++) {
		const d = buffer.getChannelData(c);
		for (let i = 0; i < sortie.length; i++) sortie[i] += d[i] / n;
	}
	return sortie;
}

/** `voix-off-micro-AAAAMMJJ-HHMMSS.wav` (heure locale). */
export function nomVoixMicro(d: Date): string {
	const p = (x: number, l = 2) => String(x).padStart(l, "0");
	return `voix-off-micro-${p(d.getFullYear(), 4)}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.wav`;
}
