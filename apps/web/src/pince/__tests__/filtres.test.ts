import { describe, expect, test } from "bun:test";
import {
	AUCUN,
	ajusterNeutre,
	CLE_FILTRE,
	CLE_INTENSITE,
	clePlan,
	FILTRES,
	filtreParId,
	formatSigne,
	INTENSITE,
	lireReglages,
	patchAjusterNeutre,
	patchFiltre,
	patchReglage,
	planDe,
	recetteA,
	REGLAGES,
	resumeAjuster,
	resumeFiltre,
	type ValeursAjuster,
} from "../filtres/logique";
import { reglagesDeElement } from "../filtres/rendu";

const zero = (): ValeursAjuster => ({
	luminosite: 0,
	contraste: 0,
	saturation: 0,
	exposition: 0,
	temperature: 0,
	teinte: 0,
	vignette: 0,
});

describe("catalogue", () => {
	test("au moins 12 filtres, dont les noms du plan, identifiants uniques", () => {
		expect(FILTRES.length).toBeGreaterThanOrEqual(12);
		const noms = FILTRES.map((f) => f.nom);
		for (const n of ["Noir et blanc", "Sépia", "Chaud", "Froid", "Vintage", "Vif", "Doux", "Nuit", "Ciné", "Pastel", "Contraste fort", "Délavé"]) {
			expect(noms).toContain(n);
		}
		expect(new Set(FILTRES.map((f) => f.id)).size).toBe(FILTRES.length);
		expect(FILTRES.some((f) => f.id === AUCUN)).toBe(false);
		for (const f of FILTRES) expect(f.court.length).toBeLessThanOrEqual(7);
	});

	test("chaque filtre change quelque chose à l'intensité par défaut, et deux filtres ne se ressemblent pas", () => {
		const cles = new Set<string>();
		for (const f of FILTRES) {
			const p = planDe({ filtre: f.id, intensite: INTENSITE.defaut, ajuster: zero() });
			expect(p).not.toBeNull();
			if (p) cles.add(clePlan(p));
		}
		expect(cles.size).toBe(FILTRES.length);
	});

	test("sept réglages Ajuster, clés préfixées pince", () => {
		expect(REGLAGES.map((r) => r.nom)).toEqual(["Luminosité", "Contraste", "Saturation", "Exposition", "Température", "Teinte", "Vignette"]);
		for (const r of REGLAGES) expect(r.cle.startsWith("pinceAjuster")).toBe(true);
	});
});

describe("lecture", () => {
	test("rien posé : aucun filtre, intensité 80, réglages à 0", () => {
		const r = lireReglages(undefined);
		expect(r.filtre).toBe(AUCUN);
		expect(r.intensite).toBe(80);
		expect(ajusterNeutre(r.ajuster)).toBe(true);
	});

	test("valeurs inconnues ou hors bornes corrigées", () => {
		const r = lireReglages({
			[CLE_FILTRE]: "inconnu",
			[CLE_INTENSITE]: 250,
			pinceAjusterLuminosite: -400,
			pinceAjusterContraste: "37.6",
			pinceAjusterSaturation: "abc",
			pinceAjusterVignette: Number.NaN,
		});
		expect(r.filtre).toBe(AUCUN);
		expect(r.intensite).toBe(100);
		expect(r.ajuster.luminosite).toBe(-100);
		expect(r.ajuster.contraste).toBe(38);
		expect(r.ajuster.saturation).toBe(0);
		expect(r.ajuster.vignette).toBe(0);
	});

	test("filtre connu lu avec son intensité", () => {
		const r = lireReglages({ [CLE_FILTRE]: "cine", [CLE_INTENSITE]: 40 });
		expect(r.filtre).toBe("cine");
		expect(r.intensite).toBe(40);
	});
});

describe("plan", () => {
	test("neutre : null (aucun coût au rendu)", () => {
		expect(planDe({ filtre: AUCUN, intensite: 80, ajuster: zero() })).toBeNull();
		expect(planDe({ filtre: "cine", intensite: 0, ajuster: zero() })).toBeNull();
		expect(reglagesDeElement({ id: "a", params: {} })).toBeNull();
		expect(reglagesDeElement({ id: "a", params: { [CLE_FILTRE]: "cine", [CLE_INTENSITE]: 0 } })).toBeNull();
	});

	test("noir et blanc : grayscale proportionnel à l'intensité", () => {
		const plein = planDe({ filtre: "noir-et-blanc", intensite: 100, ajuster: zero() });
		const moitie = planDe({ filtre: "noir-et-blanc", intensite: 50, ajuster: zero() });
		expect(plein?.filtre).toBe("grayscale(1) contrast(1.12)");
		expect(moitie?.filtre).toBe("grayscale(0.5) contrast(1.06)");
	});

	test("recette à l'intensité k : facteurs et aplats glissent du neutre", () => {
		const f = filtreParId("vintage");
		expect(f).not.toBeNull();
		if (!f) return;
		const r0 = recetteA(f.recette, 0);
		expect(r0.saturation).toBe(1);
		expect(r0.sepia).toBe(0);
		expect(r0.vignette).toBe(0);
		expect((r0.lavis ?? []).every((l) => l.force === 0)).toBe(true);
		const r5 = recetteA(f.recette, 0.5);
		expect(r5.contraste).toBeCloseTo(0.94, 6);
		expect(r5.vignette).toBeCloseTo(0.225, 6);
	});

	test("chaque réglage Ajuster seul donne un plan, et le signe compte", () => {
		for (const r of REGLAGES) {
			const plus = planDe({ filtre: AUCUN, intensite: 80, ajuster: { ...zero(), [r.id]: 60 } });
			const moins = planDe({ filtre: AUCUN, intensite: 80, ajuster: { ...zero(), [r.id]: -60 } });
			expect(plus).not.toBeNull();
			expect(moins).not.toBeNull();
			if (plus && moins) expect(clePlan(plus)).not.toBe(clePlan(moins));
		}
	});

	test("valeurs des fonctions CSS des réglages", () => {
		const a = (id: keyof ValeursAjuster, v: number) => planDe({ filtre: AUCUN, intensite: 80, ajuster: { ...zero(), [id]: v } });
		expect(a("exposition", 100)?.filtre).toBe("brightness(2)");
		expect(a("exposition", -100)?.filtre).toBe("brightness(0.5)");
		expect(a("saturation", -100)?.filtre).toBe("saturate(0)");
		expect(a("saturation", 100)?.filtre).toBe("saturate(2)");
		expect(a("contraste", 50)?.filtre).toBe("contrast(1.3)");
		expect(a("luminosite", 100)?.filtre).toBe("brightness(1.3)");
		expect(a("luminosite", 100)?.lavis).toEqual([{ mode: "screen", couleur: [255, 255, 255], force: 0.12 }]);
		expect(a("temperature", 100)?.filtre).toBe("none");
		expect(a("temperature", 100)?.lavis[0]).toEqual({ mode: "soft-light", couleur: [255, 140, 40], force: 0.5 });
		expect(a("temperature", -50)?.lavis[0].couleur).toEqual([40, 130, 255]);
		expect(a("teinte", 100)?.lavis[0].couleur).toEqual([255, 40, 200]);
		expect(a("teinte", -100)?.lavis[0].couleur).toEqual([40, 220, 90]);
		expect(a("vignette", -40)?.vignette).toBe(-0.4);
	});

	test("filtre et réglages se composent : filtre d'abord, Ajuster ensuite ; vignette bornée", () => {
		const p = planDe({ filtre: "cine", intensite: 100, ajuster: { ...zero(), contraste: 50, vignette: 100 } });
		expect(p?.filtre).toBe("saturate(0.85) contrast(1.2) contrast(1.3)");
		expect(p?.vignette).toBe(1);
		expect(p?.lavis.length).toBe(1);
	});

	test("même réglage, même clé ; réglage différent, clé différente", () => {
		const a = reglagesDeElement({ id: "x", params: { [CLE_FILTRE]: "chaud", [CLE_INTENSITE]: 80 } });
		const b = reglagesDeElement({ id: "x", params: { [CLE_FILTRE]: "chaud", [CLE_INTENSITE]: 80 } });
		const c = reglagesDeElement({ id: "x", params: { [CLE_FILTRE]: "chaud", [CLE_INTENSITE]: 81 } });
		expect(a?.cle).toBe(b?.cle as string);
		expect(a?.cle).not.toBe(c?.cle as string);
		expect(a?.id).toBe("x");
	});
});

describe("écriture et textes", () => {
	test("patches", () => {
		expect(patchFiltre("sepia", 55.4)).toEqual({ [CLE_FILTRE]: "sepia", [CLE_INTENSITE]: 55 });
		expect(patchFiltre("sepia", 300)).toEqual({ [CLE_FILTRE]: "sepia", [CLE_INTENSITE]: 100 });
		expect(patchFiltre(AUCUN, 80)).toEqual({ [CLE_FILTRE]: AUCUN });
		expect(patchReglage("teinte", -130)).toEqual({ pinceAjusterTeinte: -100 });
		const z = patchAjusterNeutre();
		expect(Object.keys(z).length).toBe(7);
		expect(Object.values(z).every((v) => v === 0)).toBe(true);
		// Relu : neutre.
		expect(ajusterNeutre(lireReglages(z).ajuster)).toBe(true);
	});

	test("textes de la rangée", () => {
		expect(resumeFiltre(lireReglages({ [CLE_FILTRE]: "noir-et-blanc" }))).toBe("N&B");
		expect(resumeFiltre(lireReglages({ [CLE_FILTRE]: "noir-et-blanc", [CLE_INTENSITE]: 0 }))).toBeNull();
		expect(resumeFiltre(lireReglages({}))).toBeNull();
		expect(resumeAjuster(zero())).toBeNull();
		expect(resumeAjuster({ ...zero(), contraste: 20 })).toBe("+20");
		expect(resumeAjuster({ ...zero(), contraste: -20 })).toBe("−20");
		expect(resumeAjuster({ ...zero(), contraste: 20, teinte: 5 })).toBe("2 rég.");
		expect(formatSigne(0)).toBe("0");
	});
});

describe("toiles filtrées gardées en mémoire (M4)", () => {
	test("au plus N, la moins récemment servie part la première", async () => {
		const { prendre, ranger } = await import("../optimisation/lru");
		const m = new Map<string, number>();
		for (const [i, k] of ["a", "b", "c"].entries()) ranger(m, k, i, 3);
		expect(prendre(m, "a")).toBe(0); // « a » vient de servir
		ranger(m, "d", 3, 3);
		expect([...m.keys()]).toEqual(["c", "a", "d"]);
		expect(prendre(m, "b")).toBeUndefined();
	});
});
