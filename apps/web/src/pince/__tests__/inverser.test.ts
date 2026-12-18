import { describe, expect, test } from "bun:test";
import { FAMILLES_FUSION, libelleMode, MODES_FUSION, modeDe } from "../fusion/modes";
import { bornesInversees, bornesRetour, dureeSource, mediaDuProjet, noterBornes, nomInverse } from "../inverser/logique";

// Échelle arbitraire pour les tests (le vrai TICKS_PER_SECOND vient du wasm d'OpenCut).
const S = 120_000;

describe("Inverser : bornes du clip dans la source inversée", () => {
	test("sans coupe : tout le clip, durée gardée", () => {
		const clip = { trimStart: 0, trimEnd: 0, duration: 10 * S, sourceDuration: 10 * S };
		expect(bornesInversees(clip, 10 * S)).toEqual({ trimStart: 0, trimEnd: 0, sourceDuration: 10 * S, duration: 10 * S });
	});

	test("[trimStart, S − trimEnd] devient [trimEnd, S − trimStart]", () => {
		const clip = { trimStart: 1 * S, trimEnd: 3 * S, duration: 6 * S, sourceDuration: 10 * S };
		const b = bornesInversees(clip, 10 * S);
		expect(b).toEqual({ trimStart: 3 * S, trimEnd: 1 * S, sourceDuration: 10 * S, duration: 6 * S });
		// Réinverser rend les bornes d'origine.
		expect(bornesInversees({ ...clip, ...b! }, 10 * S)).toEqual({
			trimStart: 1 * S,
			trimEnd: 3 * S,
			sourceDuration: 10 * S,
			duration: 6 * S,
		});
	});

	test("vitesse 2× gardée : mêmes coupes échangées, même durée à l'écran", () => {
		const clip = { trimStart: 1 * S, trimEnd: 3 * S, duration: 3 * S, sourceDuration: 10 * S, retime: { rate: 2 } };
		expect(bornesInversees(clip, 10 * S)).toEqual({ trimStart: 3 * S, trimEnd: 1 * S, sourceDuration: 10 * S, duration: 3 * S });
	});

	test("vitesse 0,5× sans sourceDuration : source déduite des coupes", () => {
		const clip = { trimStart: 2 * S, trimEnd: 0, duration: 8 * S, retime: { rate: 0.5 } };
		expect(dureeSource(clip)).toBe(6 * S);
		expect(bornesInversees(clip, 6 * S)).toEqual({ trimStart: 0, trimEnd: 2 * S, sourceDuration: 6 * S, duration: 8 * S });
	});

	test("original au son plus long que l'image : miroir sur la durée de l'image", () => {
		// Original 10,04 s (son), image 10 s ; l'inversé dure 10 s.
		const s = 10.04 * S;
		const clip = { trimStart: 1 * S, trimEnd: 3.04 * S, duration: 6 * S, sourceDuration: s };
		expect(bornesInversees(clip, 10 * S)).toEqual({ trimStart: 3 * S, trimEnd: 1 * S, sourceDuration: 10 * S, duration: 6 * S });
		// Retour vers l'original : mêmes images, durée de l'original.
		const retour = { trimStart: 3 * S, trimEnd: 1 * S, duration: 6 * S, sourceDuration: 10 * S };
		expect(bornesInversees(retour, s)).toEqual({ trimStart: 1 * S, trimEnd: 3.04 * S, sourceDuration: s, duration: 6 * S });
	});

	test("partie visible qui déborde sur le son seul : longueur gardée, miroir décalé d'autant", () => {
		const s = 10.04 * S;
		// Début rogné de 2 s, fin dans le son seul (l'image s'arrête à 10 s) : 8,04 s visibles.
		const clip = { trimStart: 2 * S, trimEnd: 0, duration: 4.02 * S, sourceDuration: s, retime: { rate: 2 } };
		expect(bornesInversees(clip, 10 * S)).toEqual({ trimStart: 0, trimEnd: 1.96 * S, sourceDuration: 10 * S, duration: 4.02 * S });
	});

	test("plus long que la nouvelle source : toute la source, durée recalculée avec la vitesse", () => {
		const clip = { trimStart: 0, trimEnd: 0, duration: 5.25 * S, sourceDuration: 10.5 * S, retime: { rate: 2 } };
		expect(bornesInversees(clip, 10 * S)).toEqual({ trimStart: 0, trimEnd: 0, sourceDuration: 10 * S, duration: 5 * S });
	});

	test("nouvelle source vide : null", () => {
		expect(bornesInversees({ trimStart: 0, trimEnd: 0, duration: S, sourceDuration: S }, 0)).toBeNull();
	});

	test("aller-retour exact, même quand la coupe touchait le son seul", () => {
		const s = 10.04 * S;
		const a = { trimStart: 2 * S, trimEnd: 0, duration: 8.04 * S, sourceDuration: s };
		const b = bornesRetour(a, undefined, 10 * S)!;
		expect(b).toEqual({ trimStart: 0, trimEnd: 1.96 * S, sourceDuration: 10 * S, duration: 8.04 * S });
		// Sans mémoire, le miroir seul décalerait le retour.
		expect(bornesInversees(b, s)!.trimStart).not.toBe(2 * S);
		expect(bornesRetour(b, noterBornes(a), s)).toEqual(a);
	});

	test("clip retouché depuis l'inversion : bornes recalculées, pas celles d'avant", () => {
		const a = { trimStart: 1 * S, trimEnd: 3 * S, duration: 6 * S, sourceDuration: 10 * S };
		const b = { ...bornesRetour(a, undefined, 10 * S)!, trimEnd: 2 * S, duration: 5 * S };
		expect(bornesRetour(b, noterBornes(a), 10 * S)).toEqual({ trimStart: 2 * S, trimEnd: 3 * S, sourceDuration: 10 * S, duration: 5 * S });
		expect(bornesRetour(a, "illisible", 10 * S)).toEqual(bornesInversees(a, 10 * S));
	});

	test("ticks entiers", () => {
		const clip = { trimStart: 1001, trimEnd: 333, duration: 50_000, sourceDuration: 51_334 };
		const b = bornesInversees(clip, 51_334.4)!;
		for (const v of Object.values(b)) expect(Number.isInteger(v)).toBe(true);
		expect(b.trimStart).toBe(333);
		expect(b.trimEnd).toBe(1001);
	});
});

describe("Inverser : noms et liens", () => {
	test("nom du média inversé", () => {
		expect(nomInverse("plage.mov")).toBe("plage (inversé).mp4");
		expect(nomInverse("plage (inversé).mp4")).toBe("plage (inversé).mp4");
		expect(nomInverse("")).toBe("video (inversé).mp4");
	});
	test("média du projet relié à un média pince, s'il est encore là", () => {
		const table = { a: { media: 5 }, b: { media: 9 }, c: { media: 9 } };
		expect(mediaDuProjet(table, 9, new Set(["c"]))).toBe("c");
		expect(mediaDuProjet(table, 9, new Set(["a"]))).toBeNull();
		expect(mediaDuProjet(table, 7, new Set(["a", "b", "c"]))).toBeNull();
	});
});

describe("Fusion : modes du moteur", () => {
	test("17 modes, chacun une fois, libellés français", () => {
		const valeurs = MODES_FUSION.map((m) => m.valeur);
		expect(valeurs.length).toBe(17);
		expect(new Set(valeurs).size).toBe(17);
		expect(FAMILLES_FUSION[0].modes[0].valeur).toBe("normal");
		expect(libelleMode("multiply")).toBe("Produit");
		expect(libelleMode("overlay")).toBe("Superposition");
		expect(libelleMode("soft-light")).toBe("Lumière tamisée");
		expect(libelleMode("color-burn")).toBe("Densité couleur +");
		for (const m of MODES_FUSION) expect(m.libelle).not.toMatch(/—/);
	});
	test("mode posé : inconnu ou absent = normal", () => {
		expect(modeDe({ blendMode: "screen" })).toBe("screen");
		expect(modeDe({ blendMode: "n'importe" })).toBe("normal");
		expect(modeDe({})).toBe("normal");
		expect(modeDe(undefined)).toBe("normal");
	});
	test("options du panneau des propriétés dérivées de MODES_FUSION (forme value/label)", () => {
		// `params/registry.ts` fait exactement ce .map pour BLEND_MODE_OPTIONS : une seule source.
		const options = MODES_FUSION.map((m) => ({ value: m.valeur, label: m.libelle }));
		expect(options).toHaveLength(17);
		expect(options[0]).toEqual({ value: "normal", label: "Normal" });
		expect(options).toContainEqual({ value: "soft-light", label: "Lumière tamisée" });
		for (const o of options) {
			expect(typeof o.value).toBe("string");
			expect(o.label.length).toBeGreaterThan(0);
		}
	});
});
