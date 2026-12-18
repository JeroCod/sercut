import { describe, expect, test } from "bun:test";
import { encoderWav, versMono } from "../son/wav";

const texte = (v: DataView, o: number, n: number) =>
	Array.from({ length: n }, (_, i) => String.fromCharCode(v.getUint8(o + i))).join("");

describe("encoderWav", () => {
	const buf = encoderWav([new Float32Array([0, 1, -1])], 48000);
	const v = new DataView(buf);
	test("taille et entête RIFF de 44 octets", () => {
		expect(buf.byteLength).toBe(50);
		expect(texte(v, 0, 4)).toBe("RIFF");
		expect(v.getUint32(4, true)).toBe(42);
		expect(texte(v, 8, 4)).toBe("WAVE");
		expect(texte(v, 12, 4)).toBe("fmt ");
		expect(texte(v, 36, 4)).toBe("data");
		expect(v.getUint32(40, true)).toBe(6);
	});
	test("format PCM 16 bits mono 48 kHz", () => {
		expect(v.getUint16(20, true)).toBe(1);
		expect(v.getUint16(22, true)).toBe(1);
		expect(v.getUint32(24, true)).toBe(48000);
		expect(v.getUint32(28, true)).toBe(96000);
		expect(v.getUint16(32, true)).toBe(2);
		expect(v.getUint16(34, true)).toBe(16);
	});
	test("échantillons", () => {
		expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32768]);
	});
	test("valeurs hors de [-1, 1] écrêtées", () => {
		const w = new DataView(encoderWav([new Float32Array([3, -3])], 48000));
		expect([w.getInt16(44, true), w.getInt16(46, true)]).toEqual([32767, -32768]);
	});
	test("canaux entrelacés", () => {
		const w = new DataView(encoderWav([new Float32Array([1, 0]), new Float32Array([-1, 1])], 44100));
		expect(w.getUint16(22, true)).toBe(2);
		expect([44, 46, 48, 50].map((o) => w.getInt16(o, true))).toEqual([32767, -32768, 0, 32767]);
	});
});

describe("versMono", () => {
	test("moyenne des canaux", () => {
		const canaux = [new Float32Array([1, 0, 0.5]), new Float32Array([0, 0, -0.5])];
		const b = { numberOfChannels: 2, length: 3, getChannelData: (i: number) => canaux[i] } as unknown as AudioBuffer;
		expect(Array.from(versMono(b))).toEqual([0.5, 0, 0]);
	});
	test("un seul canal : copie", () => {
		const c = new Float32Array([0.25, -0.25]);
		const b = { numberOfChannels: 1, length: 2, getChannelData: () => c } as unknown as AudioBuffer;
		expect(Array.from(versMono(b))).toEqual([0.25, -0.25]);
	});
});
