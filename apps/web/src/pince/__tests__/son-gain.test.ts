import { describe, expect, mock, test } from "bun:test";
import type { AudioCapableElement } from "@/timeline/audio-state";
import {
	aDesReglagesPince,
	ecrireAttenuation,
	facteurPince,
	fonduMax,
	lireAttenuation,
} from "../son/gain";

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
const { buildAudioGainAutomation, dBToLinear, hasAnimatedVolume, hasGainAutomation, resolveEffectiveAudioGain } = await import(
	"@/timeline/audio-state"
);

const proche = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

describe("gain pince", () => {
	test("sans réglage : 1", () => {
		expect(facteurPince({}, 1, 10)).toBe(1);
		expect(aDesReglagesPince({})).toBe(false);
	});

	test("fondu d'entrée 2 s", () => {
		const p = { pinceFonduEntree: 2 };
		expect(aDesReglagesPince(p)).toBe(true);
		expect(facteurPince(p, 0, 10)).toBe(0);
		expect(proche(facteurPince(p, 1, 10), 0.5)).toBe(true);
		expect(facteurPince(p, 2, 10)).toBe(1);
		expect(facteurPince(p, 7, 10)).toBe(1);
	});

	test("fondu de sortie 2 s sur 10 s", () => {
		const p = { pinceFonduSortie: 2 };
		expect(facteurPince(p, 8, 10)).toBe(1);
		expect(proche(facteurPince(p, 9, 10), 0.5)).toBe(true);
		expect(facteurPince(p, 10, 10)).toBe(0);
	});

	test("chevauchement : minimum des deux, borné 0..1", () => {
		const p = { pinceFonduEntree: 4, pinceFonduSortie: 4 };
		expect(proche(facteurPince(p, 2.5, 5), 0.625)).toBe(true);
		for (let t = 0; t <= 5.0001; t += 0.1) {
			const f = facteurPince(p, t, 5);
			expect(f).toBeGreaterThanOrEqual(0);
			expect(f).toBeLessThanOrEqual(1);
		}
	});

	test("fondu borné par fonduMax", () => {
		expect(fonduMax(3)).toBe(3);
		expect(fonduMax(100)).toBe(5);
		const p = { pinceFonduEntree: 9 };
		expect(proche(facteurPince(p, 1.5, 3), 0.5)).toBe(true);
		expect(facteurPince(p, 3, 3)).toBe(1);
	});

	test("atténuation avec rampes", () => {
		const a = { db: -12, rampe: 0.3, plages: [[2, 4]] as [number, number][] };
		const p = { pinceAttenuation: ecrireAttenuation(a) };
		const niveau = 10 ** (-12 / 20);
		expect(facteurPince(p, 1, 10)).toBe(1);
		expect(proche(facteurPince(p, 3, 10), niveau)).toBe(true);
		const avant = facteurPince(p, 1.85, 10);
		expect(avant).toBeLessThan(1);
		expect(avant).toBeGreaterThan(niveau);
		const apres = facteurPince(p, 4.15, 10);
		expect(apres).toBeLessThan(1);
		expect(apres).toBeGreaterThan(niveau);
		expect(proche(facteurPince(p, 2, 10), niveau)).toBe(true);
		expect(facteurPince(p, 5, 10)).toBe(1);
	});

	test("JSON invalide : null et facteur 1", () => {
		const p = { pinceAttenuation: "{pas du json" };
		expect(lireAttenuation(p)).toBeNull();
		expect(facteurPince(p, 1, 10)).toBe(1);
		expect(aDesReglagesPince(p)).toBe(false);
	});

	test("aller-retour écrire/lire", () => {
		const a = { db: -9, rampe: 0.5, plages: [[1, 2]] as [number, number][] };
		expect(lireAttenuation({ pinceAttenuation: ecrireAttenuation(a) })).toEqual(a);
	});
});

describe("intégration audio-state", () => {
	test("buildAudioGainAutomation : fondu d'entrée 1 s", () => {
		const element = {
			type: "audio",
			duration: 10 * TICKS_PER_SECOND,
			animations: undefined,
			params: { volume: -6, pinceFonduEntree: 1 },
		} as unknown as AudioCapableElement;
		const points = buildAudioGainAutomation({
			element,
			fromLocalTime: 0,
			toLocalTime: 3,
			stepSeconds: 0.5,
		});
		expect(points[0].gain).toBe(0);
		const p1 = points.find((p) => proche(p.localTime, 1));
		expect(p1).toBeDefined();
		expect(proche(p1?.gain ?? -1, dBToLinear(-6))).toBe(true);
	});

	test("fondu seul : pas de volume animé, mais gain automatisé", () => {
		const element = {
			type: "audio",
			duration: 10 * TICKS_PER_SECOND,
			animations: undefined,
			params: { volume: 0, pinceFonduEntree: 1 },
		} as unknown as AudioCapableElement;
		expect(hasAnimatedVolume({ element })).toBe(false);
		expect(hasGainAutomation({ element })).toBe(true);
	});
});

describe("gain pince : cas limites (relecture de la tâche 2)", () => {
	test("plages vides : pas d'atténuation", () => {
		const brut = JSON.stringify({ db: -12, rampe: 0.3, plages: [] });
		expect(lireAttenuation({ pinceAttenuation: brut })).toBeNull();
		expect(aDesReglagesPince({ pinceAttenuation: brut })).toBe(false);
	});
	test("plages toutes invalides : pas d'atténuation", () => {
		const brut = JSON.stringify({ db: -12, rampe: 0.3, plages: [[5, 2]] });
		expect(lireAttenuation({ pinceAttenuation: brut })).toBeNull();
	});
	test("db positif ramené à 0 à la lecture (jamais d'amplification)", () => {
		const brut = JSON.stringify({ db: 6, rampe: 0.3, plages: [[1, 2]] });
		expect(lireAttenuation({ pinceAttenuation: brut })?.db).toBe(0);
		expect(facteurPince({ pinceAttenuation: brut }, 1.5, 10)).toBe(1);
	});
	test("clip de durée 0 : fondu max 0, gain 1, pas de NaN", () => {
		expect(fonduMax(0)).toBe(0);
		const f = facteurPince({ pinceFonduEntree: 2, pinceFonduSortie: 2 }, 0, 0);
		expect(f).toBe(1);
	});
	test("fondu négatif : traité comme 0", () => {
		expect(facteurPince({ pinceFonduEntree: -3, pinceFonduSortie: -1 }, 0, 10)).toBe(1);
		expect(aDesReglagesPince({ pinceFonduEntree: -3 })).toBe(false);
	});
});

describe("coût du gain par échantillon (I4)", () => {
	const element = (params: Record<string, unknown>) =>
		({
			id: "e",
			type: "audio",
			startTime: 0,
			duration: 30 * TICKS_PER_SECOND,
			trimStart: 0,
			trimEnd: 0,
			params: { volume: 0, muted: false, ...params },
			animations: undefined,
		}) as unknown as AudioCapableElement;

	// Même boucle que `mixAudioChannels` (export, mixage des sous-titres) : 10 s à 48 kHz.
	const mesurer = (el: AudioCapableElement) => {
		const n = 48000 * 10;
		let somme = 0;
		const debut = performance.now();
		const automatise = hasGainAutomation({ element: el });
		for (let i = 0; i < n; i++) {
			somme += automatise ? resolveEffectiveAudioGain({ element: el, localTime: i / 48000 }) : 1;
		}
		return { ms: performance.now() - debut, somme };
	};

	test("atténuation lue une fois par valeur : même texte, même objet", () => {
		const brut = ecrireAttenuation({ db: -12, rampe: 0.3, plages: [[3, 6]] });
		const a = lireAttenuation({ pinceAttenuation: brut });
		expect(a).not.toBeNull();
		expect(lireAttenuation({ pinceAttenuation: `${brut}` })).toBe(a);
		// Un autre texte donne une autre lecture (pas de valeur périmée).
		expect(lireAttenuation({ pinceAttenuation: ecrireAttenuation({ db: -6, rampe: 0.3, plages: [[3, 6]] }) })?.db).toBe(-6);
	});

	test("musique avec fondu et atténuation : coût proche du fondu seul", () => {
		const fondu = element({ pinceFonduSortie: 2 });
		const attenue = element({
			pinceFonduSortie: 2,
			pinceAttenuation: ecrireAttenuation({ db: -12, rampe: 0.3, plages: [[3, 6], [10, 14], [20, 25]] }),
		});
		mesurer(fondu);
		mesurer(attenue);
		const ref = Math.min(...[0, 1, 2].map(() => mesurer(fondu).ms));
		const att = Math.min(...[0, 1, 2].map(() => mesurer(attenue).ms));
		console.log(`gain par échantillon, 10 s à 48 kHz : fondu seul ${ref.toFixed(1)} ms, avec atténuation ${att.toFixed(1)} ms`);
		expect(att).toBeLessThan(ref * 3 + 5);
	});
});
