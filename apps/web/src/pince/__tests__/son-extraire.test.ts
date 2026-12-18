import { describe, expect, mock, test } from "bun:test";

// Le vrai TICKS_PER_SECOND vient du wasm d'OpenCut, non chargeable sous bun test.
const TICKS_PER_SECOND = 120000;
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => TICKS_PER_SECOND,
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	roundToFrame: (v: number) => v,
	snappedSeekTime: (v: number) => v,
	mediaTimeFromSeconds: (s: number) => Math.round(s * TICKS_PER_SECOND),
	mediaTimeToSeconds: (t: number) => t / TICKS_PER_SECOND,
}));

const { buildSeparatedAudioElement } = await import("@/timeline/audio-separation");
const { paramsGainPince } = await import("../son/gain");

const video = (params: Record<string, unknown>) =>
	({
		id: "v1",
		type: "video",
		name: "clip",
		mediaId: "m1",
		startTime: 0,
		duration: 10 * TICKS_PER_SECOND,
		trimStart: 0,
		trimEnd: 0,
		sourceDuration: 10 * TICKS_PER_SECOND,
		params,
	}) as never;

describe("Extraire le son garde le gain pince", () => {
	test("fondus et atténuation passent au clip audio extrait", () => {
		const att = JSON.stringify({ db: -12, rampe: 0.3, plages: [[1, 2]] });
		const a = buildSeparatedAudioElement({
			sourceElement: video({ volume: 0, muted: false, pinceFonduEntree: 1, pinceFonduSortie: 2, pinceAttenuation: att }),
		});
		expect(a.params.pinceFonduEntree).toBe(1);
		expect(a.params.pinceFonduSortie).toBe(2);
		expect(a.params.pinceAttenuation).toBe(att);
		expect(a.params.muted).toBe(false);
	});

	test("sans réglage pince : aucune clé ajoutée", () => {
		const a = buildSeparatedAudioElement({ sourceElement: video({ volume: 0 }) });
		expect(Object.keys(a.params).sort()).toEqual(["muted", "volume"]);
	});

	test("paramsGainPince ne garde que les réglages valides", () => {
		expect(paramsGainPince({ pinceFonduEntree: 1, pinceFonduSortie: "x", pinceAttenuation: "", autre: 3 })).toEqual({
			pinceFonduEntree: 1,
		});
	});
});
