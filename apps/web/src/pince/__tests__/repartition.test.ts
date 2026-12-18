/**
 * TDD : verifie la fonction pure repartirOutils.
 * Etape 1 : tests ecrits avant l'implementation (echouent si le fichier n'existe pas).
 */
import { describe, expect, test } from "bun:test";
import { repartirOutils, type EntreeOutil } from "../barre/repartition";

// --- Helpers ---

/** Cree un outil avec une largeur et une priorite donnees ; l'id est genere automatiquement. */
function outil(id: string, largeur: number, priorite: number): EntreeOutil {
	return { id, largeur, priorite };
}

// --- Tests ---

describe("repartirOutils", () => {

	// Cas 1 : tout tient, rien dans Plus.
	test("tout tient : supplementaires vide", () => {
		const outils: EntreeOutil[] = [
			outil("a", 64, 100),
			outil("b", 64, 90),
			outil("c", 64, 80),
		];
		const r = repartirOutils({ outils, largeurDisponible: 300, largeurPlus: 50 });
		expect(r.supplementaires).toEqual([]);
		expect(r.visibles).toEqual(["a", "b", "c"]);
	});

	// Cas 2 : exactement egal a la largeur disponible.
	test("exactement a la limite : tout visible", () => {
		const outils: EntreeOutil[] = [
			outil("x", 100, 50),
			outil("y", 100, 60),
		];
		// 200 <= 200 : tout tient
		const r = repartirOutils({ outils, largeurDisponible: 200, largeurPlus: 50 });
		expect(r.supplementaires).toEqual([]);
		expect(r.visibles).toEqual(["x", "y"]);
	});

	// Cas 3 : deborde, retire les moins prioritaires, garde l'ordre des visibles.
	test("deborde : retire les moins prioritaires, preserve l'ordre d'entree dans visibles", () => {
		// 4 outils de 64 px chacun = 256 px total.
		// largeurDisponible=200, largeurPlus=50 -> 200-50=150 disponibles pour les visibles.
		// Il faut retirer des outils jusqu'a ce que somme_visibles + 50 <= 200,
		// soit somme_visibles <= 150 -> 2 outils de 64 (128 <= 150) suffisent.
		// On retire les 2 moins prioritaires : priorites 70 et 80.
		const outils: EntreeOutil[] = [
			outil("alpha", 64, 100), // priorite la plus haute -> reste
			outil("beta",  64, 90),  // 2e -> reste
			outil("gamma", 64, 80),  // 3e -> retire
			outil("delta", 64, 70),  // 4e -> retire
		];
		const r = repartirOutils({ outils, largeurDisponible: 200, largeurPlus: 50 });
		// Visibles dans l'ordre d'entree (alpha avant beta)
		expect(r.visibles).toEqual(["alpha", "beta"]);
		// Supplementaires dans l'ordre d'entree (gamma avant delta)
		expect(r.supplementaires).toEqual(["gamma", "delta"]);
	});

	// Cas 4 : priorite egale, retire d'abord le plus a droite (index d'entree le plus grand).
	test("priorite egale : retire d'abord le plus a droite", () => {
		// 3 outils de 80 px = 240 px. largeurDisponible=200, largeurPlus=50.
		// Besoin de retirer au moins 1 : somme restante 160 + 50 = 210 > 200 -> retirer encore 1.
		// 2 outils de 80 = 160, 160+50=210 > 200 -> retirer encore 1.
		// 1 outil de 80 = 80, 80+50=130 <= 200 -> ok avec 1 visible.
		// Priorites : p1=50, p2=50, p3=50 (toutes egales) -> retirer dans l'ordre inverse d'entree.
		// D'abord "c" (index 2), puis "b" (index 1), reste "a" (index 0).
		const outils: EntreeOutil[] = [
			outil("p1", 80, 50),
			outil("p2", 80, 50),
			outil("p3", 80, 50),
		];
		const r = repartirOutils({ outils, largeurDisponible: 200, largeurPlus: 50 });
		expect(r.visibles).toEqual(["p1"]);
		// p2 et p3 dans l'ordre d'entree
		expect(r.supplementaires).toEqual(["p2", "p3"]);
	});

	// Variante priorite egale avec 2 outils qui depassent ensemble la largeur disponible.
	test("priorite egale : deux outils qui depassent, retire le dernier en premier", () => {
		const outils: EntreeOutil[] = [
			outil("first",  90, 50),
			outil("second", 90, 50),
		];
		// 180 > 160 (largeurDisponible=160). Avec largeurPlus=50 : 90+50=140 <= 160 -> ok avec 1.
		// "second" (index 1 > index 0) est retire en premier car priorite egale.
		const r = repartirOutils({ outils, largeurDisponible: 160, largeurPlus: 50 });
		expect(r.visibles).toEqual(["first"]);
		expect(r.supplementaires).toEqual(["second"]);
	});

	// Cas 5 : valeur qui change ne reflow pas si les largeurs restent identiques.
	// Memes largeurs => meme repartition, peu importe les valeurs externes.
	test("largeurs stables : meme repartition quelle que soit la valeur transportee", () => {
		const base: EntreeOutil[] = [
			outil("tool-a", 64, 100),
			outil("tool-b", 64, 90),
			outil("tool-c", 64, 80),
			outil("tool-d", 64, 70),
		];
		const opts = { outils: base, largeurDisponible: 200, largeurPlus: 50 };
		const r1 = repartirOutils(opts);

		// Meme structure, largeurs inchangees (simule un re-rendu avec une valeur different)
		const copie: EntreeOutil[] = base.map((o) => ({ ...o }));
		const r2 = repartirOutils({ outils: copie, largeurDisponible: 200, largeurPlus: 50 });

		expect(r1.visibles).toEqual(r2.visibles);
		expect(r1.supplementaires).toEqual(r2.supplementaires);
	});

	// Cas 6 : outil unique qui depasse la largeur disponible -> place dans visibles quand meme
	// (coherence : on ne cache jamais l'unique outil disponible).
	test("outil unique qui depasse la largeur : reste visible", () => {
		const outils: EntreeOutil[] = [outil("gros", 500, 100)];
		const r = repartirOutils({ outils, largeurDisponible: 200, largeurPlus: 50 });
		expect(r.visibles).toEqual(["gros"]);
		expect(r.supplementaires).toEqual([]);
	});

	// Cas 7 : entree vide.
	test("entree vide : listes vides", () => {
		const r = repartirOutils({ outils: [], largeurDisponible: 300, largeurPlus: 50 });
		expect(r.visibles).toEqual([]);
		expect(r.supplementaires).toEqual([]);
	});

	// Cas 8 : largeur nulle ou negative (defensive).
	test("largeur nulle traitee comme zero", () => {
		const outils: EntreeOutil[] = [
			outil("z1", 0, 100),
			outil("z2", 0, 90),
		];
		const r = repartirOutils({ outils, largeurDisponible: 0, largeurPlus: 0 });
		// 0 + 0 = 0 <= 0 : tout est visible
		expect(r.supplementaires).toEqual([]);
		expect(r.visibles).toEqual(["z1", "z2"]);
	});

	// Cas 9 : un seul outil qui tient exactement.
	test("outil unique qui tient exactement : visible", () => {
		const outils: EntreeOutil[] = [outil("exact", 200, 100)];
		const r = repartirOutils({ outils, largeurDisponible: 200, largeurPlus: 50 });
		expect(r.visibles).toEqual(["exact"]);
		expect(r.supplementaires).toEqual([]);
	});

	// Cas 10 : melange de priorites differentes, le moins prioritaire va dans Plus meme s'il est en tete.
	test("moins prioritaire en tete d'entree : pousse dans supplementaires, ordre d'entree conserve", () => {
		// outil "low" (priorite 10) est en position 0 mais moins prioritaire que "high" (priorite 90).
		// 2 outils de 120 = 240. largeurDisponible=180, largeurPlus=60.
		// 240 > 180 -> on doit retirer au moins 1.
		// Retirer "low" (priorite 10) : reste 120 + 60 = 180 <= 180 -> ok.
		const outils: EntreeOutil[] = [
			outil("low",  120, 10),
			outil("high", 120, 90),
		];
		const r = repartirOutils({ outils, largeurDisponible: 180, largeurPlus: 60 });
		expect(r.visibles).toEqual(["high"]);
		expect(r.supplementaires).toEqual(["low"]);
	});
});
