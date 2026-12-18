import { beforeEach, describe, expect, mock, test } from "bun:test";

// I1 (revue finale du lot son) : scinder, rogner le début ou déplacer un clip ne casse ni ses
// fondus ni son atténuation.
const TICKS_PER_SECOND = 120000;
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => TICKS_PER_SECOND,
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	roundToFrame: (v: number) => v,
	snappedSeekTime: (v: number) => v,
	mediaTimeFromSeconds: (a: number | { seconds: number }) =>
		Math.round((typeof a === "number" ? a : a.seconds) * TICKS_PER_SECOND),
	mediaTimeToSeconds: (a: number | { time: number }) => (typeof a === "number" ? a : a.time) / TICKS_PER_SECOND,
}));

// Éditeur minimal : la commande de scission lit la scène et écrit les pistes.
let scene: unknown = null;
mock.module("@/core", () => ({
	EditorCore: {
		getInstance: () => ({
			scenes: { getActiveScene: () => ({ tracks: scene }) },
			timeline: {
				updateTracks: (t: unknown) => {
					scene = t;
				},
			},
		}),
	},
}));

const { SplitElementsCommand } = await import("@/commands/timeline/element/split-elements");
const { applyElementUpdate } = await import("@/timeline/update-pipeline");
const { paramsScission } = await import("../scission");
const { recalerPlages } = await import("../son/gain");

const s = (x: number) => Math.round(x * TICKS_PER_SECOND);
const att = (plages: [number, number][]) => JSON.stringify({ db: -12, rampe: 0.3, plages });
const plagesDe = (p: Record<string, unknown>) =>
	typeof p.pinceAttenuation === "string" && p.pinceAttenuation !== ""
		? (JSON.parse(p.pinceAttenuation).plages as [number, number][])
		: null;

function musique(params: Record<string, unknown>, debut = 0, duree = 10) {
	return {
		id: "mus",
		type: "audio",
		name: "musique",
		sourceType: "upload",
		mediaId: "m1",
		startTime: s(debut),
		duration: s(duree),
		trimStart: 0,
		trimEnd: 0,
		sourceDuration: s(duree),
		params: { volume: 0, muted: false, pinceSorte: "musique", ...params },
	};
}
function poser(el: ReturnType<typeof musique>) {
	scene = {
		overlay: [],
		main: { id: "main", type: "video", elements: [] },
		audio: [{ id: "a1", type: "audio", elements: [el] }],
	};
}
const elements = () => (scene as { audio: { elements: { params: Record<string, unknown>; duration: number }[] }[] }).audio[0].elements;

const REGLAGES = { pinceFonduEntree: 1, pinceFonduSortie: 2, pinceAttenuation: att([[1, 3], [6, 8]]) };

describe("recalerPlages", () => {
	test("décalées, rognées, vides retirées", () => {
		expect(recalerPlages([[1, 3], [6, 8]], 5, 5)).toEqual([[1, 3]]);
		expect(recalerPlages([[1, 3], [6, 8]], 7, 3)).toEqual([[0, 1]]);
		expect(recalerPlages([[1, 3], [6, 8]], 0, 7)).toEqual([[1, 3], [6, 7]]);
		expect(recalerPlages([[1, 3]], 4, 6)).toEqual([]);
	});
});

describe("scission du son (paramsScission)", () => {
	test("gauche : garde l'entrée, perd la sortie ; droite : perd l'entrée, garde la sortie", () => {
		const g = paramsScission<Record<string, unknown>>(REGLAGES, "gauche", { gauche: 5, droite: 5 });
		const d = paramsScission<Record<string, unknown>>(REGLAGES, "droite", { gauche: 5, droite: 5 });
		expect(g.pinceFonduEntree).toBe(1);
		expect("pinceFonduSortie" in g).toBe(false);
		expect("pinceFonduEntree" in d).toBe(false);
		expect(d.pinceFonduSortie).toBe(2);
	});
	test("fondus bornés par fonduMax de chaque moitié", () => {
		const p = { pinceFonduEntree: 4, pinceFonduSortie: 4 };
		expect(paramsScission<Record<string, unknown>>(p, "gauche", { gauche: 1, droite: 9 }).pinceFonduEntree).toBe(1);
		expect(paramsScission<Record<string, unknown>>(p, "droite", { gauche: 8, droite: 2 }).pinceFonduSortie).toBe(2);
		expect(paramsScission<Record<string, unknown>>(p, "droite", { gauche: 1, droite: 9 }).pinceFonduSortie).toBe(4);
	});
	test("atténuation : gauche rognée, droite recalée de la durée gauche", () => {
		const g = paramsScission<Record<string, unknown>>(REGLAGES, "gauche", { gauche: 7, droite: 3 });
		const d = paramsScission<Record<string, unknown>>(REGLAGES, "droite", { gauche: 7, droite: 3 });
		expect(plagesDe(g)).toEqual([[1, 3], [6, 7]]);
		expect(plagesDe(d)).toEqual([[0, 1]]);
	});
	test("plus aucune plage : le réglage disparaît", () => {
		const d = paramsScission<Record<string, unknown>>(REGLAGES, "droite", { gauche: 9, droite: 1 });
		expect("pinceAttenuation" in d).toBe(false);
	});
	test("garder seulement la droite (trim du début) : fondus gardés, atténuation recalée", () => {
		const d = paramsScission<Record<string, unknown>>(REGLAGES, "droite-seule", { gauche: 5, droite: 5 });
		expect(d.pinceFonduEntree).toBe(1);
		expect(d.pinceFonduSortie).toBe(2);
		expect(plagesDe(d)).toEqual([[1, 3]]);
	});
	test("garder seulement la gauche (trim de la fin) : fondus gardés, atténuation rognée", () => {
		const g = paramsScission<Record<string, unknown>>(REGLAGES, "gauche-seule", { gauche: 7, droite: 3 });
		expect(g.pinceFonduEntree).toBe(1);
		expect(g.pinceFonduSortie).toBe(2);
		expect(plagesDe(g)).toEqual([[1, 3], [6, 7]]);
	});
	test("sans réglage du son : params inchangés", () => {
		const p = { volume: 0 };
		expect(paramsScission<Record<string, unknown>>(p, "droite", { gauche: 5, droite: 5 })).toEqual(p);
	});
});

describe("commande Scinder d'OpenCut", () => {
	beforeEach(() => poser(musique(REGLAGES)));

	test("deux moitiés : fondus et atténuation justes, une seule commande annulable", () => {
		const avant = scene;
		const c = new SplitElementsCommand({ elements: [{ trackId: "a1", elementId: "mus" }], splitTime: s(5) as never });
		c.execute();
		const [g, d] = elements();
		expect(g.params.pinceFonduEntree).toBe(1);
		expect("pinceFonduSortie" in g.params).toBe(false);
		expect(plagesDe(g.params)).toEqual([[1, 3]]);
		expect("pinceFonduEntree" in d.params).toBe(false);
		expect(d.params.pinceFonduSortie).toBe(2);
		expect(plagesDe(d.params)).toEqual([[1, 3]]);
		c.undo();
		expect(scene).toBe(avant);
	});

	test("garder la droite : atténuation recalée, fondus gardés", () => {
		const c = new SplitElementsCommand({
			elements: [{ trackId: "a1", elementId: "mus" }],
			splitTime: s(5) as never,
			retainSide: "right",
		});
		c.execute();
		const [d] = elements();
		expect(d.params.pinceFonduEntree).toBe(1);
		expect(d.params.pinceFonduSortie).toBe(2);
		expect(plagesDe(d.params)).toEqual([[1, 3]]);
	});
});

describe("rogner le début (pipeline de mise à jour)", () => {
	const ctx = (el: ReturnType<typeof musique>) => ({
		tracks: {
			overlay: [],
			main: { id: "main", type: "video", elements: [] },
			audio: [{ id: "a1", type: "audio", elements: [el] }],
		} as never,
		trackId: "a1",
	});

	test("début rogné de 2 s : plages recalées de 2 s, fondus gardés", () => {
		const el = musique(REGLAGES, 2, 10);
		const r = applyElementUpdate({
			element: el as never,
			patch: { startTime: s(4), trimStart: s(2), duration: s(8), trimEnd: 0 } as never,
			context: ctx(el),
		}) as unknown as { params: Record<string, unknown> };
		expect(plagesDe(r.params)).toEqual([[0, 1], [4, 6]]);
		expect(r.params.pinceFonduEntree).toBe(1);
		expect(r.params.pinceFonduSortie).toBe(2);
	});

	test("début rogné au-delà des voix : le réglage disparaît", () => {
		const el = musique({ pinceAttenuation: att([[1, 3]]) }, 0, 10);
		const r = applyElementUpdate({
			element: el as never,
			patch: { startTime: s(4), trimStart: s(4), duration: s(6), trimEnd: 0 } as never,
			context: ctx(el),
		}) as unknown as { params: Record<string, unknown> };
		expect("pinceAttenuation" in r.params).toBe(false);
	});

	test("simple déplacement (startTime seul) : plages inchangées", () => {
		const el = musique(REGLAGES, 2, 10);
		const r = applyElementUpdate({
			element: el as never,
			patch: { startTime: s(5) } as never,
			context: ctx(el),
		}) as unknown as { params: Record<string, unknown> };
		expect(r.params.pinceAttenuation).toBe(REGLAGES.pinceAttenuation);
	});
});
