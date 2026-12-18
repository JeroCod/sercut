import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { ContexteBarre, ActionsBarre } from "../barre/registre";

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
const messages: string[] = [];
mock.module("sonner", () => ({
	toast: Object.assign((m: string) => void messages.push(m), {
		error: (m: string) => void messages.push(m),
		info: (m: string) => void messages.push(m),
		success: (m: string) => void messages.push(m),
		warning: (m: string) => void messages.push(m),
	}),
}));

const { plagesDeVoix } = await import("../son/plages");
const { enregistrerOutilsDeBase, _oublierOutilsDeBase } = await import("../barre/outils-de-base");
const { _viderRegistre, outilsPour } = await import("../barre/registre");
const { enregistrerOutilsSon, _oublierOutilsSon } = await import("../son/outils-son");

const s = (x: number) => Math.round(x * TICKS_PER_SECOND);

function audio(id: string, debut: number, fin: number, params: Record<string, unknown> = {}) {
	return { id, type: "audio", startTime: s(debut), duration: s(fin - debut), params };
}
function pistes(...elements: ReturnType<typeof audio>[]) {
	return { overlay: [], main: { id: "m", type: "video", elements: [] }, audio: [{ id: "a1", type: "audio", elements }] } as never;
}
const cible = (debut: number, fin: number) => ({ startTime: s(debut), duration: s(fin - debut) });

describe("plagesDeVoix", () => {
	test("voix 3 à 6 et micro 5 à 9 sous une musique 0 à 20 : [[3, 9]]", () => {
		const p = pistes(
			audio("mus", 0, 20, { pinceSorte: "musique" }),
			audio("v", 3, 6, { pinceSorte: "voix" }),
			audio("mi", 5, 9, { pinceSorte: "micro" }),
		);
		expect(plagesDeVoix(p, cible(0, 20), "mus")).toEqual([[3, 9]]);
	});
	test("voix muette ignorée", () => {
		const p = pistes(audio("mus", 0, 20), audio("v", 3, 6, { pinceSorte: "voix", muted: true }));
		expect(plagesDeVoix(p, cible(0, 20), "mus")).toEqual([]);
	});
	test("voix hors de la musique : []", () => {
		const p = pistes(audio("mus", 0, 5), audio("v", 8, 12, { pinceSorte: "voix" }));
		expect(plagesDeVoix(p, cible(0, 5), "mus")).toEqual([]);
	});
	test("musique à 10 s, voix de 12 à 14 s : [[2, 4]]", () => {
		const p = pistes(audio("mus", 10, 30), audio("v", 12, 14, { pinceSorte: "voix" }));
		expect(plagesDeVoix(p, cible(10, 30), "mus")).toEqual([[2, 4]]);
	});
	test("rognée à la cible, musique et bruitage ne comptent pas", () => {
		const p = pistes(
			audio("mus", 10, 20),
			audio("v", 8, 12, { pinceSorte: "voix" }),
			audio("b", 14, 16, { pinceSorte: "bruitage" }),
			audio("m2", 0, 99, { pinceSorte: "musique" }),
		);
		expect(plagesDeVoix(p, cible(10, 20), "mus")).toEqual([[0, 2]]);
	});
});

function ctxPour(sorte: "son" | "video", element: Record<string, unknown>, p: unknown = null): ContexteBarre {
	const choisi = { trackId: "a1", element: element as never };
	return { sorte, elements: [choisi], element: choisi, tempsLecture: 0, pistes: p as never, mediaDe: () => ({ hasAudio: true }) };
}
function actionsEspion() {
	const appels: unknown[] = [];
	const a = {
		valider: (c: unknown, patch: unknown) => void appels.push([c, patch]),
		apercu: () => {},
		abandonner: () => {},
	} as unknown as ActionsBarre;
	return { a, appels };
}

describe("outils du son dans le registre", () => {
	beforeEach(() => {
		_viderRegistre();
		_oublierOutilsDeBase();
		_oublierOutilsSon();
		enregistrerOutilsDeBase();
		enregistrerOutilsSon();
		messages.length = 0;
	});
	test("son : sourdine, fondu, attenuer-voix après volume", () => {
		const ids = outilsPour(ctxPour("son", audio("x", 0, 5))).map((o) => o.id);
		const i = ids.indexOf("volume");
		expect(ids.slice(i, i + 4)).toEqual(["volume", "sourdine", "fondu", "attenuer-voix"]);
	});
	test("video : sourdine, fondu, extraire-son", () => {
		const video = { id: "v", type: "video", startTime: 0, duration: s(5), mediaId: "med", params: {} };
		const ids = outilsPour(ctxPour("video", video)).map((o) => o.id);
		expect(ids).toContain("sourdine");
		expect(ids.indexOf("fondu")).toBeGreaterThan(ids.indexOf("sourdine"));
		expect(ids.indexOf("extraire-son")).toBeGreaterThan(ids.indexOf("fondu"));
	});
	test("extraire-son absent si la vidéo n'a pas de son", () => {
		const video = { id: "v", type: "video", startTime: 0, duration: s(5), mediaId: "med", params: {} };
		const ctx = { ...ctxPour("video", video), mediaDe: () => ({ hasAudio: false }) };
		expect(outilsPour(ctx).map((o) => o.id)).not.toContain("extraire-son");
	});
	test("extraire-son : « Extraire », « Rejoindre » quand le son est déjà séparé", () => {
		const video = { id: "v", type: "video", startTime: 0, duration: s(5), mediaId: "med", params: {} };
		const separee = { ...video, isSourceAudioEnabled: false };
		const o = outilsPour(ctxPour("video", video)).find((t) => t.id === "extraire-son");
		expect(o?.libelleSelon?.(ctxPour("video", video))).toBe("Extraire");
		expect(o?.libelleSelon?.(ctxPour("video", separee))).toBe("Rejoindre");
	});
	test("attenuer-voix absent sur une voix", () => {
		const ids = outilsPour(ctxPour("son", audio("x", 0, 5, { pinceSorte: "voix" }))).map((o) => o.id);
		expect(ids).not.toContain("attenuer-voix");
	});
	test("sourdine bascule muted et s'affiche « Muet »", () => {
		const o = outilsPour(ctxPour("son", audio("x", 0, 5))).find((t) => t.id === "sourdine");
		const { a, appels } = actionsEspion();
		const ctx = ctxPour("son", audio("x", 0, 5, { muted: true }));
		expect(o?.valeurAffichee?.(ctx)).toBe("Muet");
		expect(o?.valeurAffichee?.(ctxPour("son", audio("x", 0, 5)))).toBeNull();
		if (o?.sorte === "action") o.executer(ctx, a);
		expect((appels[0] as [unknown, { params: { muted: boolean } }])[1].params.muted).toBe(false);
	});
	test("attenuer-voix sans voix : message, pas de valider", () => {
		const mus = audio("mus", 0, 20, { pinceSorte: "musique" });
		const ctx = ctxPour("son", mus, pistes(mus));
		const o = outilsPour(ctx).find((t) => t.id === "attenuer-voix");
		const { a, appels } = actionsEspion();
		if (o?.sorte === "action") o.executer(ctx, a);
		expect(appels).toEqual([]);
		expect(messages).toContain("Aucune voix sous ce son.");
	});
	test("attenuer-voix avec voix : pose −12 dB, second clic retire", () => {
		const mus = audio("mus", 0, 20, { pinceSorte: "musique" });
		const v = audio("v", 3, 6, { pinceSorte: "voix" });
		const ctx = ctxPour("son", mus, pistes(mus, v));
		const o = outilsPour(ctx).find((t) => t.id === "attenuer-voix");
		const { a, appels } = actionsEspion();
		if (o?.sorte === "action") o.executer(ctx, a);
		const brut = (appels[0] as [unknown, { params: { pinceAttenuation: string } }])[1].params.pinceAttenuation;
		expect(JSON.parse(brut)).toEqual({ db: -12, rampe: 0.3, plages: [[3, 6]] });
		const pose = audio("mus", 0, 20, { pinceSorte: "musique", pinceAttenuation: brut });
		const ctx2 = ctxPour("son", pose, pistes(pose, v));
		expect(o?.valeurAffichee?.(ctx2)).toBe("−12");
		if (o?.sorte === "action") o.executer(ctx2, a);
		const retire = (appels[1] as [unknown, { params: { pinceAttenuation: string } }])[1].params.pinceAttenuation;
		expect(retire).toBe("");
	});
	test("attenuer-voix à jour : libellé normal, aide qui le dit", () => {
		const mus = audio("mus", 0, 20, { pinceSorte: "musique", pinceAttenuation: JSON.stringify({ db: -12, rampe: 0.3, plages: [[3, 6]] }) });
		const v = audio("v", 3, 6, { pinceSorte: "voix" });
		const ctx = ctxPour("son", mus, pistes(mus, v));
		const o = outilsPour(ctx).find((t) => t.id === "attenuer-voix");
		expect(o?.libelleSelon?.(ctx) ?? o?.libelle).toBe("Sous la voix");
		expect(o?.aide?.(ctx) ?? null).toBeNull();
	});
	test("attenuer-voix après un déplacement (I1) : « Recaler », aide en français, clic recalcule", () => {
		const brut = JSON.stringify({ db: -12, rampe: 0.3, plages: [[3, 6]] });
		// La musique a bougé de 4 s : la voix (3 à 6 s de timeline) est maintenant à 0 à 2 s du clip.
		const mus = audio("mus", 4, 24, { pinceSorte: "musique", pinceAttenuation: brut });
		const v = audio("v", 3, 6, { pinceSorte: "voix" });
		const ctx = ctxPour("son", mus, pistes(mus, v));
		const o = outilsPour(ctx).find((t) => t.id === "attenuer-voix");
		expect(o?.libelleSelon?.(ctx)).toBe("Recaler");
		expect(o?.valeurAffichee?.(ctx)).toBe("−12");
		const aide = o?.aide?.(ctx) ?? "";
		expect(aide).toContain("Les voix ne sont plus où elles étaient");
		expect(aide).not.toContain("—");
		const { a, appels } = actionsEspion();
		if (o?.sorte === "action") o.executer(ctx, a);
		const recale = (appels[0] as [unknown, { params: { pinceAttenuation: string } }])[1].params.pinceAttenuation;
		expect(JSON.parse(recale).plages).toEqual([[0, 2]]);
	});
	test("attenuer-voix : clip raccourci par la fin, plages au-delà ignorées (pas « Recaler »)", () => {
		const brut = JSON.stringify({ db: -12, rampe: 0.3, plages: [[3, 6], [15, 18]] });
		const mus = audio("mus", 0, 10, { pinceSorte: "musique", pinceAttenuation: brut });
		const ctx = ctxPour("son", mus, pistes(mus, audio("v", 3, 6, { pinceSorte: "voix" }), audio("v2", 15, 18, { pinceSorte: "voix" })));
		const o = outilsPour(ctx).find((t) => t.id === "attenuer-voix");
		expect(o?.libelleSelon?.(ctx)).toBe("Sous la voix");
	});
	test("attenuer-voix périmée sans plus aucune voix : le clic retire, message", () => {
		const brut = JSON.stringify({ db: -12, rampe: 0.3, plages: [[3, 6]] });
		const mus = audio("mus", 0, 20, { pinceSorte: "musique", pinceAttenuation: brut });
		const ctx = ctxPour("son", mus, pistes(mus));
		const o = outilsPour(ctx).find((t) => t.id === "attenuer-voix");
		expect(o?.libelleSelon?.(ctx)).toBe("Recaler");
		const { a, appels } = actionsEspion();
		if (o?.sorte === "action") o.executer(ctx, a);
		expect((appels[0] as [unknown, { params: { pinceAttenuation: string } }])[1].params.pinceAttenuation).toBe("");
		expect(messages).toContain("Plus aucune voix sous ce son : atténuation retirée.");
	});
});

describe("avecSorte (marquage à la pose depuis la galerie)", () => {
	test("clip audio : pinceSorte posé, params gardés", async () => {
		const { avecSorte } = await import("../son/sorte");
		const el: { type: string; params: Record<string, unknown> } = { type: "audio", params: { volume: 0 } };
		expect(avecSorte(el, "voix").params).toEqual({ volume: 0, pinceSorte: "voix" });
		expect(avecSorte(el, "bruitage").params?.pinceSorte).toBe("bruitage");
		expect(el.params).toEqual({ volume: 0 });
	});
	test("vidéo ou sorte inconnue : inchangé", async () => {
		const { avecSorte } = await import("../son/sorte");
		const v = { type: "video", params: {} };
		expect(avecSorte(v, "video")).toBe(v);
		const a = { type: "audio", params: {} };
		expect(avecSorte(a, "image")).toBe(a);
	});
});
