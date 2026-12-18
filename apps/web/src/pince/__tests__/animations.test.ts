import { describe, expect, test } from "bun:test";
import {
	ANIMATIONS_ES,
	ANIMATIONS_GENERALES,
	AUCUNE,
	BORNES,
	CLE_ENTREE,
	CLE_ENTREE_DUREE,
	CLE_GENERALE,
	CLE_GENERALE_DUREE,
	CLE_SORTIE,
	CLE_SORTIE_DUREE,
	composer,
	dureeMaxCurseur,
	effetAuTemps,
	effetEntree,
	effetGeneral,
	effetSortie,
	estNeutre,
	FLOU_MAX,
	lireAnimations,
	NEUTRE,
	patchAnimation,
	resumeAnimations,
	transformer,
} from "../animations/logique";

const proche = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

describe("lecture et bornes", () => {
	test("sans animation : null ; « aucune » et type inconnu ignorés", () => {
		expect(lireAnimations(undefined)).toBeNull();
		expect(lireAnimations({})).toBeNull();
		expect(lireAnimations({ [CLE_ENTREE]: AUCUNE, [CLE_SORTIE]: "inconnu", [CLE_GENERALE]: "fondu" })).toBeNull();
	});

	test("durées par défaut et bornées", () => {
		const a = lireAnimations({ [CLE_ENTREE]: "fondu", [CLE_SORTIE]: "zoom-avant", [CLE_SORTIE_DUREE]: 99, [CLE_GENERALE]: "pulsation", [CLE_GENERALE_DUREE]: 0.1 });
		expect(a?.entree).toEqual({ type: "fondu", duree: BORNES.entree.defaut });
		expect(a?.sortie).toEqual({ type: "zoom-avant", duree: 3 });
		expect(a?.generale).toEqual({ type: "pulsation", duree: 0.5 });
		const b = lireAnimations({ [CLE_GENERALE]: "pulsation" });
		expect(b?.generale?.duree).toBe(1.5);
		expect(lireAnimations({ [CLE_ENTREE]: "fondu", [CLE_ENTREE_DUREE]: 0.01 })?.entree?.duree).toBe(0.2);
	});

	test("entrée + sortie ≤ durée du clip (réduction proportionnelle)", () => {
		const a = lireAnimations({ [CLE_ENTREE]: "fondu", [CLE_ENTREE_DUREE]: 2, [CLE_SORTIE]: "fondu", [CLE_SORTIE_DUREE]: 1 }, 1.5);
		expect(proche(a!.entree!.duree, 1)).toBe(true);
		expect(proche(a!.sortie!.duree, 0.5)).toBe(true);
		const seule = lireAnimations({ [CLE_ENTREE]: "fondu", [CLE_ENTREE_DUREE]: 3 }, 1);
		expect(proche(seule!.entree!.duree, 1)).toBe(true);
		const large = lireAnimations({ [CLE_ENTREE]: "fondu", [CLE_ENTREE_DUREE]: 1 }, 10);
		expect(large!.entree!.duree).toBe(1);
	});

	test("maximum du curseur", () => {
		expect(dureeMaxCurseur("entree", 10, 0)).toBe(3);
		expect(dureeMaxCurseur("entree", 2, 0.5)).toBe(1.5);
		expect(dureeMaxCurseur("sortie", 0.3, 0.5)).toBe(0.2);
		expect(dureeMaxCurseur("generale", 1, 0)).toBe(4);
	});

	test("patch et résumé", () => {
		expect(patchAnimation("entree", "fondu", 0.73)).toEqual({ [CLE_ENTREE]: "fondu", [CLE_ENTREE_DUREE]: 0.73 });
		expect(patchAnimation("sortie", AUCUNE, 1)).toEqual({ [CLE_SORTIE]: AUCUNE });
		expect(patchAnimation("generale", "battement", 9)).toEqual({ [CLE_GENERALE]: "battement", [CLE_GENERALE_DUREE]: 4 });
		expect(resumeAnimations(null)).toBeNull();
		expect(resumeAnimations(lireAnimations({ [CLE_ENTREE]: "fondu", [CLE_SORTIE]: "fondu" }))).toBe("E·S");
		expect(resumeAnimations(lireAnimations({ [CLE_GENERALE]: "pulsation" }))).toBe("G");
	});
});

describe("entrée : départ, milieu, fin", () => {
	test("chaque type finit au neutre et ne l'est pas au départ", () => {
		for (const { id } of ANIMATIONS_ES) {
			expect(estNeutre(effetEntree(id, 1))).toBe(true);
			expect(estNeutre(effetEntree(id, 0))).toBe(false);
			// Au-delà : toujours neutre.
			expect(estNeutre(effetEntree(id, 5))).toBe(true);
		}
	});

	test("valeurs au départ", () => {
		expect(effetEntree("fondu", 0).opacite).toBe(0);
		expect(effetEntree("zoom-avant", 0).echelle).toBeCloseTo(0.3);
		expect(effetEntree("zoom-arriere", 0)).toMatchObject({ echelle: 1.8, opacite: 0 });
		expect(effetEntree("glisser-gauche", 0).dx).toBe(1); // arrive par la droite
		expect(effetEntree("glisser-droite", 0).dx).toBe(-1);
		expect(effetEntree("glisser-haut", 0).dy).toBe(1); // arrive par le bas
		expect(effetEntree("glisser-bas", 0).dy).toBe(-1);
		expect(effetEntree("rotation", 0)).toMatchObject({ rotation: -180, echelle: 0.5, opacite: 0 });
		expect(effetEntree("rebond", 0).dy).toBeCloseTo(-0.6);
		expect(effetEntree("flou", 0)).toMatchObject({ flou: FLOU_MAX, opacite: 0 });
	});

	test("au milieu : entre le départ et le neutre, courbes douces", () => {
		expect(effetEntree("fondu", 0.5).opacite).toBeCloseTo(0.5);
		const z = effetEntree("zoom-avant", 0.5).echelle;
		expect(z).toBeGreaterThan(0.65); // arrivée qui ralentit (plus de la moitié du chemin)
		expect(z).toBeLessThan(1);
		expect(effetEntree("glisser-gauche", 0.5).dx).toBeCloseTo(0.125);
		expect(effetEntree("flou", 0.5).flou).toBeCloseTo(FLOU_MAX / 2);
		// Rebond : déjà retombé une fois (au-dessus du sol, plus haut qu'à la fin).
		const r = effetEntree("rebond", 0.5).dy;
		expect(r).toBeLessThan(0);
		expect(r).toBeGreaterThan(-0.6);
	});

	test("monotone pour le fondu et le zoom avant", () => {
		let op = -1;
		let ech = 0;
		for (let q = 0; q <= 1.0001; q += 0.05) {
			const e = effetEntree("fondu", q);
			expect(e.opacite).toBeGreaterThanOrEqual(op);
			op = e.opacite;
			const z = effetEntree("zoom-avant", q);
			expect(z.echelle).toBeGreaterThanOrEqual(ech);
			ech = z.echelle;
		}
	});
});

describe("sortie : départ, milieu, fin", () => {
	test("chaque type commence au neutre et finit loin", () => {
		for (const { id } of ANIMATIONS_ES) {
			expect(estNeutre(effetSortie(id, 0))).toBe(true);
			expect(estNeutre(effetSortie(id, -3))).toBe(true);
			expect(estNeutre(effetSortie(id, 1))).toBe(false);
		}
	});

	test("valeurs à la fin (sens du mouvement)", () => {
		expect(effetSortie("fondu", 1).opacite).toBe(0);
		expect(effetSortie("zoom-avant", 1)).toMatchObject({ echelle: 1.8, opacite: 0 });
		expect(effetSortie("zoom-arriere", 1).echelle).toBeCloseTo(0.3);
		expect(effetSortie("glisser-gauche", 1).dx).toBe(-1); // part vers la gauche
		expect(effetSortie("glisser-droite", 1).dx).toBe(1);
		expect(effetSortie("glisser-haut", 1).dy).toBe(-1);
		expect(effetSortie("glisser-bas", 1).dy).toBe(1);
		expect(effetSortie("rotation", 1)).toMatchObject({ rotation: 180, opacite: 0 });
		expect(effetSortie("rebond", 1).dy).toBeCloseTo(1);
		expect(effetSortie("flou", 1).flou).toBeCloseTo(FLOU_MAX);
	});

	test("au milieu", () => {
		expect(effetSortie("fondu", 0.5).opacite).toBeCloseTo(0.5);
		expect(effetSortie("glisser-gauche", 0.5).dx).toBeCloseTo(-0.125);
		// Rebond : petit élan vers le haut avant de tomber.
		expect(effetSortie("rebond", 0.3).dy).toBeLessThan(0);
	});

	test("sortie = entrée du sens opposé jouée à rebours", () => {
		for (let q = 0; q <= 1; q += 0.25) {
			expect(effetSortie("zoom-arriere", q).echelle).toBeCloseTo(effetEntree("zoom-avant", 1 - q).echelle, 1);
			expect(effetSortie("glisser-droite", q).dx).toBeCloseTo(effetEntree("glisser-gauche", 1 - q).dx, 1);
		}
	});
});

describe("générale", () => {
	test("neutre à t = 0 et à chaque période (sauf rotation lente)", () => {
		for (const { id } of ANIMATIONS_GENERALES) {
			expect(estNeutre(effetGeneral(id, 0, 1.5))).toBe(true);
			if (id !== "rotation-lente") expect(estNeutre({ ...effetGeneral(id, 3, 1.5), dx: 0 })).toBe(true);
		}
	});

	test("valeurs à mi-période et au quart", () => {
		expect(effetGeneral("pulsation", 0.75, 1.5).echelle).toBeCloseTo(1.08);
		expect(effetGeneral("balancement", 0.375, 1.5).rotation).toBeCloseTo(5);
		expect(effetGeneral("balancement", 1.125, 1.5).rotation).toBeCloseTo(-5);
		expect(effetGeneral("flottement", 0.375, 1.5).dy).toBeCloseTo(-0.025);
		expect(effetGeneral("rotation-lente", 1.5, 1.5).rotation).toBeCloseTo(45);
		expect(effetGeneral("rotation-lente", 12, 1.5).rotation).toBeCloseTo(360);
		const b = effetGeneral("battement", 0.07 * 1.5, 1.5).echelle;
		expect(b).toBeCloseTo(1.07);
		expect(effetGeneral("battement", 0.8 * 1.5, 1.5).echelle).toBe(1); // repos
	});

	test("deux phases différentes donnent deux effets différents", () => {
		for (const { id } of ANIMATIONS_GENERALES) {
			const a = effetGeneral(id, 0.1, 1.5);
			const b = effetGeneral(id, 0.6, 1.5);
			expect(JSON.stringify(a) === JSON.stringify(b)).toBe(false);
		}
	});
});

describe("effet total et combinaison", () => {
	const params = {
		[CLE_ENTREE]: "zoom-avant",
		[CLE_ENTREE_DUREE]: 1,
		[CLE_SORTIE]: "fondu",
		[CLE_SORTIE_DUREE]: 1,
		[CLE_GENERALE]: "balancement",
		[CLE_GENERALE_DUREE]: 2,
	};
	const D = 5;
	const anims = lireAnimations(params, D);

	test("début, milieu, fin du clip", () => {
		const debut = effetAuTemps(anims, 0, D);
		expect(debut.echelle).toBeCloseTo(0.3);
		expect(debut.opacite).toBe(1);
		const milieu = effetAuTemps(anims, 2.5, D);
		expect(milieu.echelle).toBe(1);
		expect(milieu.opacite).toBe(1);
		expect(milieu.rotation).toBeCloseTo(5 * Math.sin(2 * Math.PI * 0.25));
		const fin = effetAuTemps(anims, D, D);
		expect(fin.opacite).toBe(0);
		expect(effetAuTemps(anims, 4.5, D).opacite).toBeCloseTo(0.5);
	});

	test("sans animation : neutre", () => {
		expect(estNeutre(effetAuTemps(null, 1, 2))).toBe(true);
	});

	test("composition : décalages et rotations ajoutés, échelles et opacités multipliées", () => {
		const c = composer({ ...NEUTRE, dx: 0.1, echelle: 2, opacite: 0.5, rotation: 10, flou: 5 }, { ...NEUTRE, dx: 0.2, echelle: 1.5, opacite: 0.5, rotation: -3, flou: 9 });
		expect(c.dx).toBeCloseTo(0.3);
		expect(c.echelle).toBe(3);
		expect(c.opacite).toBe(0.25);
		expect(c.rotation).toBe(7);
		expect(c.flou).toBe(9);
	});

	test("appliqué après les images clés (transformation et opacité déjà animées)", () => {
		// État résolu par les images clés d'OpenCut à cet instant.
		const cle = { position: { x: 100, y: -50 }, scaleX: 1.2, scaleY: 0.8, rotate: 15 };
		const opaciteCle = 0.6;
		const e = { ...NEUTRE, dx: 0.5, dy: -0.25, echelle: 0.5, rotation: 30, opacite: 0.5 };
		const t = transformer(cle, e, { width: 1920, height: 1080 });
		expect(t.position).toEqual({ x: 100 + 960, y: -50 - 270 });
		expect(t.scaleX).toBeCloseTo(0.6);
		expect(t.scaleY).toBeCloseTo(0.4);
		expect(t.rotate).toBe(45);
		expect(opaciteCle * e.opacite).toBeCloseTo(0.3);
		// Effet neutre : la transformation des images clés est intacte.
		expect(transformer(cle, { ...NEUTRE }, { width: 1920, height: 1080 })).toEqual(cle);
	});
});

describe("scission : animations des bords (I3)", () => {
	test("partie gauche sans sortie ni transition, partie droite sans entrée", async () => {
		const { paramsScission } = await import("../scission");
		const p = {
			opacity: 1,
			pinceAnimEntree: "fondu",
			pinceAnimEntreeDuree: 0.5,
			pinceAnimSortie: "zoom-arriere",
			pinceAnimSortieDuree: 1,
			pinceAnimGenerale: "balancier",
			pinceTransition: "fondu-enchaine",
			pinceTransitionDuree: 1,
		};
		expect(paramsScission<Record<string, unknown>>(p, "gauche")).toEqual({
			opacity: 1,
			pinceAnimEntree: "fondu",
			pinceAnimEntreeDuree: 0.5,
			pinceAnimGenerale: "balancier",
		});
		expect(paramsScission<Record<string, unknown>>(p, "droite")).toEqual({
			opacity: 1,
			pinceAnimSortie: "zoom-arriere",
			pinceAnimSortieDuree: 1,
			pinceAnimGenerale: "balancier",
			pinceTransition: "fondu-enchaine",
			pinceTransitionDuree: 1,
		});
		expect(p.pinceAnimSortie).toBe("zoom-arriere"); // l'original n'est pas touché
	});

	test("garder seulement une partie : c'est un trim, transition et animations des bords restent", async () => {
		const { paramsScission } = await import("../scission");
		const p = {
			opacity: 1,
			pinceAnimEntree: "fondu",
			pinceAnimSortie: "zoom-arriere",
			pinceTransition: "fondu-enchaine",
			pinceTransitionDuree: 1,
		};
		// Garder la gauche = rogner la fin : la transition sortante reste.
		expect(paramsScission<Record<string, unknown>>(p, "gauche-seule")).toEqual(p);
		// Garder la droite = rogner le début : l'entrée reste.
		expect(paramsScission<Record<string, unknown>>(p, "droite-seule")).toEqual(p);
	});

	test("sansAnimationBord : rien à retirer, même objet", async () => {
		const { sansAnimationBord } = await import("../animations/logique");
		const p = { opacity: 1 };
		expect(sansAnimationBord(p, "entree")).toBe(p);
	});
});
