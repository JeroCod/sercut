import { describe, expect, test } from "bun:test";
import {
	adoucir,
	AUCUNE,
	type ClipPiste,
	dansFenetre,
	DUREE_DEFAUT,
	dureeEffective,
	dureeMaxJonction,
	fenetre,
	FLOU_MAX,
	jonctionApres,
	jonctions,
	lireTransition,
	melange,
	NEUTRE,
	oublierTransitionsOrphelines,
	progression,
	roleActif,
	sansTransition,
	tempsDansClip,
	tempsSource,
	TRANSITIONS,
	transitionsDePiste,
	voile,
} from "../transitions/logique";

/** Ticks par seconde de test (la vraie valeur vient du wasm d'OpenCut). */
const T = 1000;
const s = (secondes: number) => secondes * T;
const IMAGE = T / 30;

function clip(id: string, debut: number, duree: number, extra: Partial<ClipPiste> = {}): ClipPiste {
	return { id, type: "video", startTime: s(debut), duration: s(duree), trimStart: 0, trimEnd: 0, params: {}, ...extra };
}

describe("catalogue", () => {
	test("au moins 16 transitions, identifiants uniques, noms français", () => {
		expect(TRANSITIONS.length).toBeGreaterThanOrEqual(16);
		expect(new Set(TRANSITIONS.map((t) => t.id)).size).toBe(TRANSITIONS.length);
		for (const id of [
			"fondu-enchaine", "fondu-noir", "fondu-blanc", "glisser-gauche", "glisser-droite", "glisser-haut", "glisser-bas",
			"pousser-gauche", "pousser-droite", "balayage-gauche", "balayage-droite", "balayage-haut", "balayage-bas",
			"zoom-avant", "zoom-arriere", "rotation", "flou", "iris",
		]) {
			expect(TRANSITIONS.some((t) => t.id === id)).toBe(true);
		}
		expect(TRANSITIONS.find((t) => t.id === "fondu-enchaine")?.nom).toBe("Fondu enchaîné");
	});
});

describe("lecture des params et bornes", () => {
	test("absente, « aucune » ou inconnue : coupe franche", () => {
		expect(lireTransition({})).toBeNull();
		expect(lireTransition({ pinceTransition: AUCUNE })).toBeNull();
		expect(lireTransition({ pinceTransition: "inconnue" })).toBeNull();
	});
	test("durée par défaut 0,5 s, bornée à 0,2 … 2", () => {
		expect(lireTransition({ pinceTransition: "iris" })).toEqual({ type: "iris", duree: DUREE_DEFAUT });
		expect(lireTransition({ pinceTransition: "iris", pinceTransitionDuree: 0.05 })?.duree).toBe(0.2);
		expect(lireTransition({ pinceTransition: "iris", pinceTransitionDuree: 9 })?.duree).toBe(2);
		expect(lireTransition({ pinceTransition: "iris", pinceTransitionDuree: 1.3 })?.duree).toBe(1.3);
	});
	test("jamais plus de la moitié du plus court des deux clips", () => {
		expect(dureeMaxJonction(10, 1.2)).toBeCloseTo(0.6);
		expect(dureeMaxJonction(10, 10)).toBe(2);
		expect(dureeEffective(1, 10, 1.2)).toBeCloseTo(0.6);
		expect(dureeEffective(0.5, 10, 10)).toBe(0.5);
		expect(dureeEffective(5, 10, 10)).toBe(2);
	});
	test("sansTransition retire les deux clés et garde le reste", () => {
		expect(sansTransition<Record<string, unknown>>({ opacity: 1, pinceTransition: "iris", pinceTransitionDuree: 1 })).toEqual({ opacity: 1 });
		const p = { opacity: 1 };
		expect(sansTransition(p)).toBe(p);
	});
});

describe("jonctions", () => {
	test("clips jointifs seulement, dans l'ordre, masqués ignorés", () => {
		const els = [clip("c", 6, 2), clip("a", 0, 3), clip("b", 3, 3), clip("d", 8.5, 1), clip("x", 9.5, 1, { hidden: true })];
		const js = jonctions(els, T);
		expect(js.map((j) => `${j.sortant.id}>${j.entrant.id}`)).toEqual(["a>b", "b>c"]);
		expect(js[0].temps).toBe(s(3));
		expect(jonctionApres(els, "c", T)).toBeNull(); // écart de 0,5 s avant d
		expect(jonctionApres(els, "a", T)?.entrant.id).toBe("b");
	});
	test("un texte n'est pas une jonction", () => {
		expect(jonctions([clip("a", 0, 2), clip("t", 2, 2, { type: "text" })], T)).toEqual([]);
	});
});

describe("fenêtre et progression", () => {
	test("centrée sur la jonction", () => {
		const f = fenetre(s(5), 1, T);
		expect(f).toEqual({ debut: s(4.5), fin: s(5.5) });
		expect(progression(s(4.5), f)).toBe(0);
		expect(progression(s(5), f)).toBe(0.5);
		expect(progression(s(5.5), f)).toBe(1);
		expect(progression(s(3), f)).toBe(0);
		expect(progression(s(7), f)).toBe(1);
		expect(dansFenetre(s(4.5), f)).toBe(true);
		expect(dansFenetre(s(5.5), f)).toBe(false);
	});
	test("courbe douce : 0, ½, 1 fixes, lente aux bouts", () => {
		expect(adoucir(0)).toBe(0);
		expect(adoucir(0.5)).toBe(0.5);
		expect(adoucir(1)).toBe(1);
		expect(adoucir(0.1)).toBeLessThan(0.1);
		expect(adoucir(0.9)).toBeGreaterThan(0.9);
	});
	test("transitionsDePiste : rôles sortant et entrant, durée bornée", () => {
		const els = [
			clip("a", 0, 4, { params: { pinceTransition: "fondu-enchaine", pinceTransitionDuree: 1 } }),
			clip("b", 4, 1, { params: { pinceTransition: "iris" } }),
			clip("c", 5, 4),
		];
		const { transitions, roles } = transitionsDePiste(els, T);
		expect(transitions.length).toBe(2);
		// a > b : 1 s demandée, b ne dure qu'1 s → 0,5 s.
		expect(transitions[0]).toMatchObject({ type: "fondu-enchaine", duree: 0.5, debut: s(3.75), fin: s(4.25) });
		expect(transitions[1]).toMatchObject({ type: "iris", duree: 0.5, debut: s(4.75), fin: s(5.25) });
		expect(roles.get("a")?.map((r) => r.role)).toEqual(["sortant"]);
		expect(roles.get("b")?.map((r) => r.role)).toEqual(["entrant", "sortant"]);
		expect(roleActif(roles.get("b"), s(4.1))?.role).toBe("entrant");
		expect(roleActif(roles.get("b"), s(4.5))).toBeNull();
		expect(roleActif(roles.get("b"), s(5.1))?.role).toBe("sortant");
	});
	test("pas de transition sans clip entrant jointif", () => {
		const els = [clip("a", 0, 4, { params: { pinceTransition: "iris" } }), clip("b", 5, 4)];
		expect(transitionsDePiste(els, T).transitions).toEqual([]);
	});
});

describe("temps source pendant la fenêtre", () => {
	test("A au-delà de sa fin : matière suivante si elle existe", () => {
		const a = { startTime: s(0), duration: s(4), trimStart: s(1), trimEnd: s(3) };
		expect(tempsSource(a, s(2), IMAGE)).toBe(s(3)); // dans le clip
		expect(tempsSource(a, s(4.25), IMAGE)).toBe(s(5.25)); // matière suivante
	});
	test("A sans matière : figé sur sa dernière image", () => {
		const a = { startTime: s(0), duration: s(4), trimStart: 0, trimEnd: 0 };
		expect(tempsSource(a, s(4.25), IMAGE)).toBeCloseTo(s(4) - IMAGE);
		expect(tempsSource(a, s(4.4), IMAGE)).toBeCloseTo(s(4) - IMAGE);
	});
	test("A avec peu de matière : elle suit puis se fige", () => {
		const a = { startTime: 0, duration: s(4), trimStart: 0, trimEnd: s(0.1) };
		expect(tempsSource(a, s(4.05), IMAGE)).toBeCloseTo(s(4.05));
		expect(tempsSource(a, s(4.4), IMAGE)).toBeCloseTo(s(4.1) - IMAGE);
	});
	test("B avant son début : matière précédente si elle existe, sinon première image", () => {
		const b = { startTime: s(4), duration: s(3), trimStart: s(2), trimEnd: 0 };
		expect(tempsSource(b, s(3.75), IMAGE)).toBe(s(1.75));
		const b0 = { ...b, trimStart: 0 };
		expect(tempsSource(b0, s(3.75), IMAGE)).toBe(0);
		const bPeu = { ...b, trimStart: s(0.1) };
		expect(tempsSource(bPeu, s(3.75), IMAGE)).toBe(0);
		expect(tempsSource(bPeu, s(3.95), IMAGE)).toBeCloseTo(s(0.05));
	});
	test("vitesse 2× : la matière défile deux fois plus vite, des deux côtés", () => {
		const a = { startTime: 0, duration: s(2), trimStart: 0, trimEnd: s(6), vitesse: 2 };
		expect(tempsSource(a, s(1), IMAGE)).toBe(s(2));
		expect(tempsSource(a, s(2.25), IMAGE)).toBe(s(4.5));
		const aFige = { ...a, trimEnd: 0 };
		expect(tempsSource(aFige, s(2.25), IMAGE)).toBeCloseTo(s(4) - 2 * IMAGE);
		const b = { startTime: s(2), duration: s(2), trimStart: s(3), trimEnd: 0, vitesse: 2 };
		expect(tempsSource(b, s(1.75), IMAGE)).toBe(s(2.5));
	});
	test("animations lues à l'intérieur du clip", () => {
		expect(tempsDansClip({ startTime: s(4), duration: s(2) }, s(3.8))).toBe(s(4));
		expect(tempsDansClip({ startTime: s(4), duration: s(2) }, s(6.3))).toBe(s(6) - 1);
		expect(tempsDansClip({ startTime: s(4), duration: s(2) }, s(5))).toBe(s(5));
	});
});

describe("mélange par type à p = 0, ½, 1", () => {
	const ps = [0, 0.5, 1] as const;
	const m = (type: string, role: "sortant" | "entrant") => ps.map((p) => melange(type, role, p));

	test("fondu enchaîné", () => {
		expect(m("fondu-enchaine", "entrant").map((x) => x.opacite)).toEqual([0, 0.5, 1]);
		expect(m("fondu-enchaine", "sortant").map((x) => x.opacite)).toEqual([1, 1, 0]);
	});
	test("fondus au noir et au blanc : A puis B sous un voile", () => {
		expect(m("fondu-noir", "sortant").map((x) => x.visible)).toEqual([true, false, false]);
		expect(m("fondu-noir", "entrant").map((x) => x.visible)).toEqual([false, true, true]);
		expect(ps.map((p) => voile("fondu-noir", p)?.opacite)).toEqual([0, 1, 0]);
		expect(voile("fondu-noir", 0.5)?.couleur).toBe("#000000");
		expect(voile("fondu-blanc", 0.5)?.couleur).toBe("#ffffff");
		expect(voile("iris", 0.5)).toBeNull();
	});
	test("glisser : B arrive par-dessus, A ne bouge pas", () => {
		expect(m("glisser-gauche", "entrant").map((x) => x.dx)).toEqual([1, 0.5, 0]);
		expect(m("glisser-droite", "entrant").map((x) => x.dx)).toEqual([-1, -0.5, -0]);
		expect(m("glisser-haut", "entrant").map((x) => x.dy)).toEqual([1, 0.5, 0]);
		expect(m("glisser-bas", "entrant").map((x) => x.dy)).toEqual([-1, -0.5, -0]);
		for (const t of ["glisser-gauche", "glisser-droite", "glisser-haut", "glisser-bas"]) {
			expect(m(t, "sortant")).toEqual([NEUTRE, NEUTRE, NEUTRE]);
		}
	});
	test("pousser : A sort, B entre", () => {
		expect(m("pousser-gauche", "sortant").map((x) => x.dx)).toEqual([-0, -0.5, -1]);
		expect(m("pousser-gauche", "entrant").map((x) => x.dx)).toEqual([1, 0.5, 0]);
		expect(m("pousser-droite", "sortant").map((x) => x.dx)).toEqual([0, 0.5, 1]);
		expect(m("pousser-droite", "entrant").map((x) => x.dx)).toEqual([-1, -0.5, -0]);
	});
	test("balayage : rectangle qui découvre B", () => {
		expect(m("balayage-droite", "entrant").map((x) => x.masque)).toEqual([
			{ forme: "rect", x0: 0, y0: 0, x1: 0, y1: 1 },
			{ forme: "rect", x0: 0, y0: 0, x1: 0.5, y1: 1 },
			{ forme: "rect", x0: 0, y0: 0, x1: 1, y1: 1 },
		]);
		expect(melange("balayage-gauche", "entrant", 0.5).masque).toEqual({ forme: "rect", x0: 0.5, y0: 0, x1: 1, y1: 1 });
		expect(melange("balayage-haut", "entrant", 0.5).masque).toEqual({ forme: "rect", x0: 0, y0: 0.5, x1: 1, y1: 1 });
		expect(melange("balayage-bas", "entrant", 0.5).masque).toEqual({ forme: "rect", x0: 0, y0: 0, x1: 1, y1: 0.5 });
		expect(melange("balayage-bas", "sortant", 0.5)).toEqual(NEUTRE);
	});
	test("zooms", () => {
		expect(m("zoom-avant", "sortant").map((x) => x.echelle)).toEqual([1, 1.5, 2]);
		expect(m("zoom-avant", "entrant").map((x) => x.echelle)).toEqual([0.5, 0.75, 1]);
		expect(m("zoom-arriere", "sortant").map((x) => x.echelle)).toEqual([1, 0.75, 0.5]);
		expect(m("zoom-arriere", "entrant").map((x) => x.echelle)).toEqual([2, 1.5, 1]);
		expect(m("zoom-avant", "entrant").map((x) => x.opacite)).toEqual([0, 0.5, 1]);
	});
	test("rotation", () => {
		expect(m("rotation", "sortant").map((x) => x.rotation)).toEqual([0, 90, 180]);
		expect(m("rotation", "entrant").map((x) => x.rotation)).toEqual([-180, -90, -0]);
		expect(m("rotation", "entrant").map((x) => x.echelle)).toEqual([0.4, 0.7, 1]);
	});
	test("flou", () => {
		expect(m("flou", "sortant").map((x) => x.flou)).toEqual([0, FLOU_MAX / 2, FLOU_MAX]);
		expect(m("flou", "entrant").map((x) => x.flou)).toEqual([FLOU_MAX, FLOU_MAX / 2, 0]);
	});
	test("iris : disque qui grandit depuis le centre", () => {
		expect(m("iris", "entrant").map((x) => x.masque)).toEqual([
			{ forme: "cercle", cx: 0.5, cy: 0.5, r: 0 },
			{ forme: "cercle", cx: 0.5, cy: 0.5, r: 0.5 },
			{ forme: "cercle", cx: 0.5, cy: 0.5, r: 1 },
		]);
	});
	test("chaque type change quelque chose au milieu", () => {
		for (const t of TRANSITIONS) {
			const a = melange(t.id, "sortant", 0.5);
			const b = melange(t.id, "entrant", 0.5);
			const change = (x: typeof a) => JSON.stringify(x) !== JSON.stringify(NEUTRE);
			expect(change(a) || change(b) || voile(t.id, 0.5) !== null).toBe(true);
		}
	});

	// ── Transitions caméra ──

	test("camera-file-gauche : entrant dx de >0 vers 0, sortant file gauche + flou au milieu", () => {
		// entrant : dx décroît de > 0 à 0
		expect(m("camera-file-gauche", "entrant").map((x) => x.dx)[0]).toBeGreaterThan(0);
		expect(m("camera-file-gauche", "entrant").map((x) => x.dx)[2]).toBe(0);
		// sortant : dx négatif au milieu (file vers la gauche)
		expect(m("camera-file-gauche", "sortant").map((x) => x.dx)[1]).toBeLessThan(0);
		// flou au milieu (pic sinusoïdal)
		expect(m("camera-file-gauche", "entrant").map((x) => x.flou)[1]).toBeGreaterThan(0);
		expect(m("camera-file-gauche", "sortant").map((x) => x.flou)[1]).toBeGreaterThan(0);
		// bornes : entrant en place à p=1
		const fin = melange("camera-file-gauche", "entrant", 1);
		expect(fin.dx).toBe(0);
		expect(fin.dy).toBe(0);
		expect(fin.echelle).toBe(1);
		expect(fin.rotation).toBe(0);
		expect(fin.opacite).toBe(1);
	});

	test("camera-file-droite : symétrique (entrant dx de <0 vers 0)", () => {
		expect(m("camera-file-droite", "entrant").map((x) => x.dx)[0]).toBeLessThan(0);
		// à p=1 dx doit être ~0 (peut être -0, ce qui est identique à 0)
		expect(m("camera-file-droite", "entrant").map((x) => x.dx)[2]).toBeCloseTo(0);
		// sortant : dx positif au milieu (file vers la droite)
		expect(m("camera-file-droite", "sortant").map((x) => x.dx)[1]).toBeGreaterThan(0);
		expect(m("camera-file-droite", "entrant").map((x) => x.flou)[1]).toBeGreaterThan(0);
		const fin = melange("camera-file-droite", "entrant", 1);
		expect(fin.dx).toBeCloseTo(0);
		expect(fin.opacite).toBe(1);
	});

	test("camera-zoom-punch : echelle != 1 et flou > 0 au milieu, retour neutre à p=1", () => {
		const demiEntrant = melange("camera-zoom-punch", "entrant", 0.5);
		expect(demiEntrant.echelle).not.toBe(1);
		expect(demiEntrant.flou).toBeGreaterThan(0);
		const demiSortant = melange("camera-zoom-punch", "sortant", 0.5);
		expect(demiSortant.echelle).toBeGreaterThan(1);
		// entrant en place à p=1
		const fin = melange("camera-zoom-punch", "entrant", 1);
		expect(fin.echelle).toBe(1);
		expect(fin.opacite).toBe(1);
	});

	test("camera-dezoom : sortant rétrécit, entrant arrive de grand", () => {
		expect(m("camera-dezoom", "sortant").map((x) => x.echelle)[0]).toBe(1);
		expect(m("camera-dezoom", "sortant").map((x) => x.echelle)[2]).toBeLessThan(1);
		expect(m("camera-dezoom", "entrant").map((x) => x.echelle)[0]).toBeGreaterThan(1);
		expect(m("camera-dezoom", "entrant").map((x) => x.echelle)[2]).toBe(1);
		const fin = melange("camera-dezoom", "entrant", 1);
		expect(fin.echelle).toBe(1);
		expect(fin.opacite).toBe(1);
	});

	test("camera-roulis : rotation != 0 au milieu, retour neutre à p=1", () => {
		const demi = melange("camera-roulis", "entrant", 0.5);
		expect(demi.rotation).not.toBe(0);
		// rotation sinusoïdale : à p=0 et p=1 elle est 0
		expect(melange("camera-roulis", "entrant", 0).rotation).toBeCloseTo(0);
		expect(melange("camera-roulis", "entrant", 1).rotation).toBeCloseTo(0);
		const fin = melange("camera-roulis", "entrant", 1);
		expect(fin.opacite).toBe(1);
	});

	test("camera-impact : dx ou dy != 0 au milieu, retour neutre à p=1", () => {
		const demi = melange("camera-impact", "entrant", 0.5);
		expect(demi.dx !== 0 || demi.dy !== 0).toBe(true);
		const fin = melange("camera-impact", "entrant", 1);
		expect(fin.dx).toBeCloseTo(0, 5);
		expect(fin.dy).toBeCloseTo(0, 5);
		expect(fin.opacite).toBe(1);
		// p=0 sortant : intact (dx~0, dy~0)
		const debut = melange("camera-impact", "sortant", 0);
		expect(debut.dx).toBeCloseTo(0, 5);
		expect(debut.dy).toBeCloseTo(0, 5);
	});

	test("6 transitions caméra présentes dans le catalogue", () => {
		const ids = ["camera-file-gauche", "camera-file-droite", "camera-zoom-punch", "camera-dezoom", "camera-roulis", "camera-impact"];
		for (const id of ids) {
			expect(TRANSITIONS.some((t) => t.id === id)).toBe(true);
			expect(TRANSITIONS.find((t) => t.id === id)?.famille).toBe("camera");
		}
	});
});

describe("suppression du clip entrant", () => {
	test("le sortant perd sa transition, les autres non", () => {
		const avant = [
			clip("a", 0, 2, { params: { pinceTransition: "iris", opacity: 1 } }),
			clip("b", 2, 2, { params: { pinceTransition: "flou" } }),
			clip("c", 4, 2),
		];
		const apres = oublierTransitionsOrphelines(avant, [avant[0], avant[2]], T);
		expect(apres[0].params).toEqual({ opacity: 1 });
		expect(apres[1]).toBe(avant[2]);
		// Suppression du sortant seul : rien à changer.
		const sansA = [avant[1], avant[2]];
		expect(oublierTransitionsOrphelines(avant, sansA, T)).toBe(sansA);
	});
});
