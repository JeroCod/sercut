import { beforeEach, describe, expect, test } from "bun:test";
import {
	aimanter,
	dbVersPourcent,
	ECHELLE_OPACITE,
	ECHELLE_REGLAGE,
	ECHELLE_VITESSE,
	ECHELLE_VOLUME,
	formatEntier,
	formatVitesse,
	positionVersValeur,
	pourcentVersDb,
	remplissage,
	valeurApresTouche,
	valeurVersPosition,
} from "../barre/curseur";
import { _oublierOutilsDeBase, enregistrerOutilsDeBase } from "../barre/outils-de-base";
import {
	_viderRegistre,
	type ContexteBarre,
	enregistrerOutil,
	outilsPour,
	sorteDeSelection,
	teteDansElement,
} from "../barre/registre";

describe("curseur unipolaire (opacité 0…100, volume 0…200)", () => {
	test("valeur ↔ position, depuis la gauche", () => {
		expect(valeurVersPosition(ECHELLE_OPACITE, 0)).toBe(0);
		expect(valeurVersPosition(ECHELLE_OPACITE, 50)).toBe(0.5);
		expect(valeurVersPosition(ECHELLE_OPACITE, 100)).toBe(1);
		expect(positionVersValeur(ECHELLE_OPACITE, 0.5)).toBe(50);
		expect(positionVersValeur(ECHELLE_OPACITE, 0.333)).toBe(33);
		expect(valeurVersPosition(ECHELLE_VOLUME, 100)).toBe(0.5);
		expect(positionVersValeur(ECHELLE_VOLUME, 1)).toBe(200);
	});
	test("bornes respectées", () => {
		expect(valeurVersPosition(ECHELLE_OPACITE, 140)).toBe(1);
		expect(positionVersValeur(ECHELLE_OPACITE, -0.2)).toBe(0);
		expect(positionVersValeur(ECHELLE_OPACITE, 1.5)).toBe(100);
	});
	test("remplissage depuis la gauche", () => {
		expect(remplissage(ECHELLE_OPACITE, 0.3)).toEqual({ debut: 0, fin: 0.3 });
	});
	test("aimantation sur la valeur par défaut et les bouts", () => {
		expect(aimanter(ECHELLE_VOLUME, 0.52)).toBe(0.5); // 100 %
		expect(aimanter(ECHELLE_VOLUME, 0.6)).toBe(0.6);
		expect(aimanter(ECHELLE_OPACITE, 0.005)).toBe(0);
		expect(aimanter(ECHELLE_OPACITE, 0.985)).toBe(1); // défaut 100 à droite
	});
});

describe("curseur bipolaire", () => {
	test("vitesse : 1× au centre, 0,25× à gauche, 4× à droite, échelle log symétrique", () => {
		expect(valeurVersPosition(ECHELLE_VITESSE, 1)).toBe(0.5);
		expect(valeurVersPosition(ECHELLE_VITESSE, 0.25)).toBe(0);
		expect(valeurVersPosition(ECHELLE_VITESSE, 4)).toBe(1);
		expect(valeurVersPosition(ECHELLE_VITESSE, 2)).toBeCloseTo(0.75, 6);
		expect(valeurVersPosition(ECHELLE_VITESSE, 0.5)).toBeCloseTo(0.25, 6);
		expect(positionVersValeur(ECHELLE_VITESSE, 0.75)).toBe(2);
		expect(positionVersValeur(ECHELLE_VITESSE, 0.25)).toBe(0.5);
		expect(positionVersValeur(ECHELLE_VITESSE, 0.5)).toBe(1);
		expect(positionVersValeur(ECHELLE_VITESSE, 0)).toBe(0.25);
		expect(positionVersValeur(ECHELLE_VITESSE, 1)).toBe(4);
	});
	test("aller-retour stable", () => {
		for (const v of [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]) {
			expect(positionVersValeur(ECHELLE_VITESSE, valeurVersPosition(ECHELLE_VITESSE, v))).toBe(v);
		}
		for (const v of [-100, -40, 0, 25, 100]) {
			expect(positionVersValeur(ECHELLE_REGLAGE, valeurVersPosition(ECHELLE_REGLAGE, v))).toBe(v);
		}
	});
	test("réglage −100…100 linéaire, neutre 0 au centre", () => {
		expect(valeurVersPosition(ECHELLE_REGLAGE, 0)).toBe(0.5);
		expect(valeurVersPosition(ECHELLE_REGLAGE, -100)).toBe(0);
		expect(valeurVersPosition(ECHELLE_REGLAGE, 50)).toBe(0.75);
	});
	test("remplissage depuis le centre, des deux côtés", () => {
		expect(remplissage(ECHELLE_VITESSE, 0.8)).toEqual({ debut: 0.5, fin: 0.8 });
		expect(remplissage(ECHELLE_VITESSE, 0.2)).toEqual({ debut: 0.2, fin: 0.5 });
		expect(remplissage(ECHELLE_VITESSE, 0.5)).toEqual({ debut: 0.5, fin: 0.5 });
	});
	test("aimantation sur le centre (±3 %)", () => {
		expect(aimanter(ECHELLE_VITESSE, 0.52)).toBe(0.5);
		expect(aimanter(ECHELLE_VITESSE, 0.48)).toBe(0.5);
		expect(aimanter(ECHELLE_VITESSE, 0.56)).toBe(0.56);
	});
});

describe("clavier", () => {
	test("flèches : un pas ; Pg : dix pas ; Début/Fin : bornes", () => {
		expect(valeurApresTouche(ECHELLE_OPACITE, 50, "ArrowRight")).toBe(51);
		expect(valeurApresTouche(ECHELLE_OPACITE, 50, "ArrowDown")).toBe(49);
		expect(valeurApresTouche(ECHELLE_OPACITE, 50, "PageUp")).toBe(60);
		expect(valeurApresTouche(ECHELLE_OPACITE, 100, "ArrowRight")).toBe(100);
		expect(valeurApresTouche(ECHELLE_OPACITE, 50, "Home")).toBe(0);
		expect(valeurApresTouche(ECHELLE_OPACITE, 50, "End")).toBe(100);
		expect(valeurApresTouche(ECHELLE_OPACITE, 50, "a")).toBeNull();
	});
	test("vitesse : la flèche avance toujours, sans sortir des bornes", () => {
		const v = valeurApresTouche(ECHELLE_VITESSE, 1, "ArrowRight");
		expect(v).not.toBeNull();
		expect(v as number).toBeGreaterThan(1);
		expect(valeurApresTouche(ECHELLE_VITESSE, 1, "ArrowLeft") as number).toBeLessThan(1);
		expect(valeurApresTouche(ECHELLE_VITESSE, 4, "ArrowRight")).toBe(4);
		expect(valeurApresTouche(ECHELLE_VITESSE, 0.25, "ArrowLeft")).toBe(0.25);
	});
});

describe("affichage et volume", () => {
	test("formats français", () => {
		expect(formatVitesse(1)).toBe("1×");
		expect(formatVitesse(0.25)).toBe("0,25×");
		expect(formatVitesse(2.5)).toBe("2,5×");
		expect(formatEntier(50)).toBe("50");
	});
	test("volume : 100 % = 0 dB, 200 % ≈ +6 dB, 0 % = plancher", () => {
		expect(pourcentVersDb(100)).toBe(0);
		expect(pourcentVersDb(200)).toBeCloseTo(6.0206, 3);
		expect(pourcentVersDb(0)).toBe(-60);
		expect(dbVersPourcent(0)).toBe(100);
		expect(dbVersPourcent(-60)).toBe(0);
		for (const p of [1, 25, 50, 100, 150, 200]) expect(dbVersPourcent(pourcentVersDb(p))).toBe(p);
	});
});

// ── Registre ──

const el = (type: string, startTime = 0, duration = 100) =>
	({ id: `${type}-1`, type, startTime, duration, params: {} }) as never;

function ctx(types: string[], temps = 50): ContexteBarre {
	const elements = types.map((t, i) => ({ trackId: `p${i}`, element: el(t) }));
	return {
		sorte: sorteDeSelection(elements.map((c) => c.element)),
		elements,
		element: elements.length === 1 ? elements[0] : null,
		tempsLecture: temps,
	};
}
const ids = (c: ContexteBarre) => outilsPour(c).map((o) => o.id);

describe("registre d'outils selon la sélection", () => {
	beforeEach(() => {
		_viderRegistre();
		_oublierOutilsDeBase();
		enregistrerOutilsDeBase();
	});

	test("sorte de sélection", () => {
		expect(sorteDeSelection([])).toBe("rien");
		expect(sorteDeSelection([{ type: "video" }])).toBe("video");
		expect(sorteDeSelection([{ type: "text" }])).toBe("texte");
		expect(sorteDeSelection([{ type: "audio" }])).toBe("son");
		expect(sorteDeSelection([{ type: "sticker" }])).toBe("autre");
		expect(sorteDeSelection([{ type: "video" }, { type: "audio" }])).toBe("plusieurs");
	});

	test("rien : Média, Texte, Son", () => {
		expect(ids(ctx([]))).toEqual(["ajouter-media", "ajouter-texte", "ajouter-son"]);
	});
	test("Son ouvre l'onglet Audio", () => {
		const appels: string[] = [];
		const o = outilsPour(ctx([])).find((t) => t.id === "ajouter-son");
		if (o?.sorte !== "action") throw new Error("ajouter-son n'est pas une action");
		o.executer(ctx([]), {
			ouvrirAudio: () => void appels.push("audio"),
			ouvrirGalerie: (f: string) => void appels.push(`galerie:${f}`),
		} as never);
		expect(appels).toEqual(["audio"]);
	});
	test("clip vidéo : Scinder, Vitesse, Volume, Opacité | Dupliquer, Supprimer", () => {
		expect(ids(ctx(["video"]))).toEqual(["scinder", "vitesse", "volume", "opacite", "dupliquer", "supprimer"]);
	});
	test("image : ni Vitesse ni Volume", () => {
		expect(ids(ctx(["image"]))).toEqual(["scinder", "opacite", "dupliquer", "supprimer"]);
	});
	test("texte : Modifier, Opacité, Dupliquer, Supprimer", () => {
		expect(ids(ctx(["text"]))).toEqual(["modifier-texte", "opacite", "dupliquer", "supprimer"]);
	});
	test("son : Scinder, Vitesse, Volume, Dupliquer, Supprimer", () => {
		expect(ids(ctx(["audio"]))).toEqual(["scinder", "vitesse", "volume", "dupliquer", "supprimer"]);
	});
	test("plusieurs : Scinder, Dupliquer, Supprimer", () => {
		expect(ids(ctx(["video", "audio"]))).toEqual(["scinder", "dupliquer", "supprimer"]);
	});

	test("Scinder grisé si la tête de lecture est hors du clip", () => {
		const dedans = outilsPour(ctx(["video"], 50)).find((o) => o.id === "scinder");
		const dehors = outilsPour(ctx(["video"], 100)).find((o) => o.id === "scinder");
		expect(dedans?.empechement?.(ctx(["video"], 50))).toBeNull();
		expect(dehors?.empechement?.(ctx(["video"], 100))).toBe("Placez la tête de lecture dans le clip");
		expect(teteDansElement({ startTime: 0, duration: 100 }, 0)).toBe(false);
	});

	test("un outil ajouté par une tâche suivante prend sa place sans toucher à la barre", () => {
		const retirer = enregistrerOutil({
			sorte: "action",
			id: "figer",
			libelle: "Figer",
			pour: ["video"],
			ordre: 90,
			executer: () => {},
		});
		expect(ids(ctx(["video"]))).toEqual([
			"scinder",
			"vitesse",
			"volume",
			"opacite",
			"figer",
			"dupliquer",
			"supprimer",
		]);
		expect(ids(ctx(["image"]))).not.toContain("figer");
		retirer();
		expect(ids(ctx(["video"]))).not.toContain("figer");
	});

	test("outils à valeur : lecture et écriture de la cible", () => {
		const outils = outilsPour(ctx(["video"]));
		const vitesse = outils.find((o) => o.id === "vitesse");
		const opacite = outils.find((o) => o.id === "opacite");
		if (vitesse?.sorte !== "valeur" || opacite?.sorte !== "valeur") throw new Error("outils à valeur attendus");
		if (vitesse.cible.sorte !== "patch" || opacite.cible.sorte !== "param") throw new Error("cibles attendues");
		expect(vitesse.cible.lire(el("video"))).toBe(1);
		expect(vitesse.cible.patch(el("video"), 2)).toEqual({ retime: { rate: 2, maintainPitch: false } });
		expect(vitesse.cible.patch(el("video"), 1)).toEqual({ retime: undefined });
		expect(opacite.cible.versAffichage(0.5)).toBe(50);
		expect(opacite.cible.depuisAffichage(50)).toBe(0.5);
	});
});

describe("aperçu de survol abandonné à la fermeture du panneau (I8)", () => {
	test("survol puis Échap : l'aperçu est abandonné une fois", async () => {
		const { SuiviApercu } = await import("../barre/suivi-apercu");
		let n = 0;
		const s = new SuiviApercu(() => n++);
		s.montrer();
		s.fin();
		s.fin();
		expect(n).toBe(1);
	});
	test("survol, sortie de la tuile, puis fermeture : une seule fois", async () => {
		const { SuiviApercu } = await import("../barre/suivi-apercu");
		let n = 0;
		const s = new SuiviApercu(() => n++);
		s.montrer();
		s.retirer();
		s.fin();
		expect(n).toBe(1);
	});
	test("clic (valeur posée) puis fermeture : rien à abandonner", async () => {
		const { SuiviApercu } = await import("../barre/suivi-apercu");
		let n = 0;
		const s = new SuiviApercu(() => n++);
		s.montrer();
		s.valide();
		s.fin();
		expect(n).toBe(0);
	});
	test("jamais survolé : rien", async () => {
		const { SuiviApercu } = await import("../barre/suivi-apercu");
		let n = 0;
		const s = new SuiviApercu(() => n++);
		s.retirer();
		s.fin();
		expect(n).toBe(0);
	});
});

describe("aides d'essai derrière un drapeau", () => {
	test("exposées seulement si le parcours a posé pince-essais = 1", async () => {
		const { essaisDemandes } = await import("../essais");
		const s = (v: string | null) => ({ getItem: () => v });
		expect(essaisDemandes(s("1"))).toBe(true);
		expect(essaisDemandes(s(null))).toBe(false);
		expect(essaisDemandes(s("0"))).toBe(false);
		expect(essaisDemandes(undefined)).toBe(false);
		expect(essaisDemandes({ getItem: () => { throw new Error("privé"); } })).toBe(false);
	});

	test("aucun outil n'importe plus les aides d'essai", async () => {
		const fs = await import("node:fs");
		for (const f of ["transitions/outil.tsx", "animations/outil.tsx", "filtres/outil.tsx"]) {
			const texte = fs.readFileSync(`${import.meta.dir}/../${f}`, "utf8");
			expect(texte).not.toMatch(/import "\.\/essai/);
		}
	});
});
