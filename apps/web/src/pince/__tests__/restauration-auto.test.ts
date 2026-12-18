import { describe, expect, test } from "bun:test";
import {
	type DependancesRestauration,
	VerrousRestauration,
	restaurerPuisRecharger,
} from "../serveur/restauration-auto";

/** Faux éditeur bloqué : journal des appels ; mémoire, synchro et état modifiables à tout moment. */
function faux(options: Partial<DependancesRestauration<string>> = {}) {
	const j: string[] = [];
	const etat = {
		memoire: "c1",
		actif: "p" as string | null,
		vivant: true,
		version: 7,
		conflit: false,
		annule: false,
	};
	const d: DependancesRestauration<string> = {
		id: "p",
		automatique: true,
		contenuDecision: "c1",
		verrous: new VerrousRestauration(),
		projetActif: () => etat.actif,
		contenuMemoire: () => etat.memoire,
		vivant: () => etat.vivant,
		envoiOccupe: () => false,
		sauvegardeEnAttente: () => false,
		exportGarde: () => false,
		versionSynchro: () => etat.version,
		enConflit: () => etat.conflit,
		bloquer: () => {
			j.push("bloquer");
			return {
				signal: new AbortController().signal,
				annule: () => etat.annule,
				progres: () => {},
				rechargement: () => j.push("bloc:rechargement"),
				retirer: () => j.push("retirer"),
			};
		},
		preparer: async () => {
			j.push("preparer");
			return "montage";
		},
		oublier: () => j.push("oublier"),
		ecrire: async () => {
			j.push("ecrire");
			return async () => {
				j.push("defaire");
			};
		},
		marquerSale: () => j.push("sale"),
		arreterSauvegarde: () => j.push("arret-sauvegarde"),
		reprendreSauvegarde: () => j.push("reprise-sauvegarde"),
		recharger: () => j.push("recharger"),
		conflit: () => j.push("conflit"),
		...options,
	};
	return { d, j, etat };
}

const rienEcrit = (j: string[]) => !j.includes("ecrire") && !j.includes("recharger");

describe("restauration automatique, éditeur bloqué (round 5)", () => {
	test("tout téléchargé sous le blocage, écrit d'un bloc, sauvegarde arrêtée, rechargé ; le blocage reste", async () => {
		const { d, j } = faux();
		expect(await restaurerPuisRecharger(d)).toBe("recharge");
		// Sauvegarde arrêtée AVANT l'écriture : une sauvegarde de vue d'OpenCut ne peut pas réécrire
		// la copie locale juste après la version du serveur (N-3).
		expect(j).toEqual(["bloquer", "preparer", "arret-sauvegarde", "ecrire", "bloc:rechargement", "recharger"]);
	});

	test("« Annuler » pendant les téléchargements : rien d'écrit, blocage retiré", async () => {
		const f = faux();
		f.d.preparer = async () => {
			f.j.push("preparer");
			f.etat.annule = true;
			return "montage";
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("annule");
		expect(rienEcrit(f.j)).toBe(true);
		expect(f.j).toContain("retirer");
		expect(f.j).toContain("oublier");
	});

	test("« Annuler » qui coupe un téléchargement (erreur d'abandon) : rien d'écrit, blocage retiré", async () => {
		const f = faux();
		f.d.preparer = async () => {
			f.etat.annule = true;
			throw new DOMException("coupé", "AbortError");
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("annule");
		expect(rienEcrit(f.j)).toBe(true);
		expect(f.j).toContain("retirer");
	});

	test("VPN coupé pendant les téléchargements : échec, rien d'écrit, blocage retiré", async () => {
		const f = faux({
			preparer: async () => {
				throw new Error("réseau");
			},
		});
		expect(await restaurerPuisRecharger(f.d)).toBe("echec");
		expect(rienEcrit(f.j)).toBe(true);
		expect(f.j).toContain("retirer");
	});

	test("éditeur quitté pendant les téléchargements : abandon, rien d'écrit", async () => {
		const f = faux();
		f.d.preparer = async () => {
			f.etat.vivant = false;
			return "montage";
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("abandon");
		expect(rienEcrit(f.j)).toBe(true);
		expect(f.j).not.toContain("conflit");
	});

	test("synchro changée pendant les téléchargements (envoi accepté ailleurs) : abandon sans conflit", async () => {
		const f = faux();
		f.d.preparer = async () => {
			f.etat.version = 8;
			return "montage";
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("abandon");
		expect(rienEcrit(f.j)).toBe(true);
		expect(f.j).not.toContain("conflit");
	});

	test("projet changé en mémoire sans geste (fin d'une inversion) : conflit, rien d'écrit", async () => {
		const f = faux();
		f.d.preparer = async () => {
			f.etat.memoire = "c2";
			return "montage";
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("conflit");
		expect(rienEcrit(f.j)).toBe(true);
		expect(f.j).toContain("conflit");
		expect(f.j).toContain("retirer");
	});

	test("projet changé en mémoire pendant l'écriture : tout remis, mémoire enregistrée, conflit, pas de rechargement", async () => {
		const f = faux();
		f.d.ecrire = async () => {
			f.j.push("ecrire");
			f.etat.memoire = "c3";
			return async () => {
				f.j.push("defaire");
			};
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("conflit");
		expect(f.j).toEqual([
			"bloquer",
			"preparer",
			"arret-sauvegarde",
			"ecrire",
			"defaire",
			"reprise-sauvegarde",
			"sale",
			"conflit",
			"retirer",
		]);
	});

	test("écriture en échec : échec, blocage retiré, pas de rechargement", async () => {
		const f = faux({
			ecrire: async () => {
				throw new Error("IndexedDB pleine");
			},
		});
		expect(await restaurerPuisRecharger(f.d)).toBe("echec");
		expect(f.j).not.toContain("recharger");
		expect(f.j).toContain("retirer");
		expect(f.j.indexOf("reprise-sauvegarde")).toBeGreaterThan(f.j.indexOf("arret-sauvegarde"));
	});

	test("« Annuler » pendant l'écriture : tout remis, sauvegarde relancée, pas de rechargement", async () => {
		const f = faux();
		f.d.ecrire = async () => {
			f.j.push("ecrire");
			f.etat.annule = true;
			return async () => {
				f.j.push("defaire");
			};
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("annule");
		expect(f.j).not.toContain("recharger");
		expect(f.j.indexOf("reprise-sauvegarde")).toBeGreaterThan(f.j.indexOf("defaire"));
	});

	test("un export part : rien (pas de blocage, pas de rechargement qui le couperait)", async () => {
		const f = faux({ exportGarde: () => true });
		expect(await restaurerPuisRecharger(f.d)).toBe("ignore");
		expect(f.j).toEqual([]);
	});

	test("un envoi ou une sauvegarde attend : rien remplacé", async () => {
		expect(await restaurerPuisRecharger(faux({ envoiOccupe: () => true }).d)).toBe("ignore");
		expect(await restaurerPuisRecharger(faux({ sauvegardeEnAttente: () => true }).d)).toBe("ignore");
	});

	test("un autre montage est ouvert : rien du tout", async () => {
		const f = faux();
		f.etat.actif = "autre";
		expect(await restaurerPuisRecharger(f.d)).toBe("abandon");
		expect(f.j).toEqual([]);
	});
});

describe("une restauration à la fois par montage", () => {
	test("deux automatiques du même montage : la seconde abandonne", async () => {
		const verrous = new VerrousRestauration();
		let lacher: (v: string) => void = () => {};
		const a = faux({ verrous });
		a.d.preparer = () =>
			new Promise((r) => {
				lacher = r;
			});
		const b = faux({ verrous });
		const pa = restaurerPuisRecharger(a.d);
		expect(await restaurerPuisRecharger(b.d)).toBe("abandon");
		expect(b.j).toEqual([]);
		lacher("montage");
		expect(await pa).toBe("recharge");
	});

	test("« Garder la version du serveur » reprend le droit : l'automatique abandonne sans rien écrire", async () => {
		const verrous = new VerrousRestauration();
		let lacher: (v: string) => void = () => {};
		const auto = faux({ verrous });
		auto.d.preparer = () =>
			new Promise((r) => {
				lacher = r;
			});
		const choix = faux({ verrous, automatique: false });
		const pa = restaurerPuisRecharger(auto.d);
		expect(await restaurerPuisRecharger(choix.d)).toBe("recharge");
		lacher("montage");
		expect(await pa).toBe("abandon");
		expect(rienEcrit(auto.j)).toBe(true);
	});

	test("verrou rendu après une sortie sans rechargement", async () => {
		const verrous = new VerrousRestauration();
		expect(await restaurerPuisRecharger(faux({ verrous, preparer: async () => null }).d)).toBe("echec");
		expect(await restaurerPuisRecharger(faux({ verrous }).d)).toBe("recharge");
	});

	test("« Garder » choisi alors que l'état est déjà « Conflit » : va au bout", async () => {
		const f = faux({ automatique: false });
		f.etat.conflit = true;
		expect(await restaurerPuisRecharger(f.d)).toBe("recharge");
	});

	test("automatique : conflit ouvert pendant les téléchargements (409) : abandon, conflit gardé", async () => {
		const f = faux();
		f.d.preparer = async () => {
			f.etat.conflit = true;
			return "montage";
		};
		expect(await restaurerPuisRecharger(f.d)).toBe("abandon");
		expect(rienEcrit(f.j)).toBe(true);
		expect(f.j).not.toContain("conflit");
	});
});
