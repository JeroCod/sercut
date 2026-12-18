import { describe, expect, test } from "bun:test";
import {
	type Minuteur,
	type ProjetServeur,
	Programmateur,
	empreinte,
	fusionnerProjets,
	generationLiee,
	lireSynchro,
	lireTable,
	mediasSansLien,
	relier,
	roleImport,
	tablePourProjet,
	ecrireSynchro,
	decisionRestauration,
	ecrireManquants,
	empreinteContenu,
	etatEnregistreDe,
	lireManquants,
	manquantsRestants,
	marquerRestauration,
	prendreMarqueRestauration,
	relanceHorsLigne,
	empreinteMontage,
	issueEnvoiSansChangement,
	peutRenvoyer,
	verificationAOuverture,
} from "../serveur/logique";

/** Minuteur manuel : `avancer(ms)` déclenche ce qui arrive à échéance. */
function minuteurManuel() {
	let maintenant = 0;
	let n = 0;
	const taches = new Map<number, { quand: number; f: () => void }>();
	const m: Minuteur & { avancer: (ms: number) => Promise<void> } = {
		poser: (f, ms) => {
			n += 1;
			taches.set(n, { quand: maintenant + ms, f });
			return n;
		},
		retirer: (id) => {
			taches.delete(id as number);
		},
		avancer: async (ms) => {
			maintenant += ms;
			for (const [id, t] of [...taches]) {
				if (t.quand <= maintenant) {
					taches.delete(id);
					t.f();
				}
			}
			for (let i = 0; i < 10; i++) await Promise.resolve();
		},
	};
	return m;
}

function stockageMemoire() {
	const d = new Map<string, string>();
	return {
		getItem: (k: string) => d.get(k) ?? null,
		setItem: (k: string, v: string) => {
			d.set(k, v);
		},
	};
}

describe("programmation des envois", () => {
	test("attend 2 s sans changement, la dernière valeur gagne", async () => {
		const m = minuteurManuel();
		const envoyes: number[] = [];
		const p = new Programmateur<number>(async (v) => {
			envoyes.push(v);
		}, 2000, m);
		p.programmer(1);
		await m.avancer(1500);
		p.programmer(2);
		await m.avancer(1500);
		expect(envoyes).toEqual([]);
		p.programmer(3);
		await m.avancer(2000);
		expect(envoyes).toEqual([3]);
	});

	test("une seule requête à la fois ; ce qui arrive pendant l'envoi part après", async () => {
		const m = minuteurManuel();
		const envoyes: number[] = [];
		let enVol = 0;
		let maxEnVol = 0;
		const finir: Array<() => void> = [];
		const p = new Programmateur<number>(
			(v) =>
				new Promise<void>((r) => {
					enVol += 1;
					maxEnVol = Math.max(maxEnVol, enVol);
					envoyes.push(v);
					finir.push(() => {
						enVol -= 1;
						r();
					});
				}),
			2000,
			m,
		);
		p.programmer(1);
		await m.avancer(2000);
		expect(envoyes).toEqual([1]);
		p.programmer(2);
		await m.avancer(2000);
		p.programmer(3);
		await m.avancer(2000);
		expect(envoyes).toEqual([1]); // 2 et 3 attendent la fin du premier
		finir.shift()?.();
		await m.avancer(0);
		expect(envoyes).toEqual([1, 3]); // 2 est oubliée : la dernière gagne
		finir.shift()?.();
		await m.avancer(0);
		expect(maxEnVol).toBe(1);
		expect(p.occupe()).toBe(false);
	});

	test("une erreur d'envoi n'arrête pas la suite", async () => {
		const m = minuteurManuel();
		const envoyes: number[] = [];
		const p = new Programmateur<number>(async (v) => {
			envoyes.push(v);
			if (v === 1) throw new Error("hors ligne");
		}, 2000, m);
		p.programmer(1);
		await m.avancer(2000);
		p.programmer(2);
		await m.avancer(2000);
		expect(envoyes).toEqual([1, 2]);
	});

});

describe("table pinceMedias", () => {
	test("relie, relit, ignore les entrées mal formées", () => {
		const s = stockageMemoire();
		relier(s, "p1", "m1", { media: 12, nom: "a.mp4", type: "video" });
		relier(s, "p1", "m2", { media: 13, nom: "b.mp3", type: "audio" });
		expect(lireTable(s, "p1")).toEqual({
			m1: { media: 12, nom: "a.mp4", type: "video" },
			m2: { media: 13, nom: "b.mp3", type: "audio" },
		});
		expect(lireTable(s, "autre")).toEqual({});
		s.setItem("pince-medias:p2", JSON.stringify({ x: { media: "1", type: "video" }, y: { media: 2, type: "son" }, z: { media: 3, type: "image" } }));
		expect(lireTable(s, "p2")).toEqual({ z: { media: 3, nom: "", type: "image" } });
		s.setItem("pince-medias:p3", "{illisible");
		expect(lireTable(s, "p3")).toEqual({});
	});

	test("médias à envoyer, table réduite au projet, rôles", () => {
		const table = { m1: { media: 1, nom: "", type: "video" as const }, vieux: { media: 2, nom: "", type: "image" as const } };
		expect(mediasSansLien(["m1", "m2", "m3"], table)).toEqual(["m2", "m3"]);
		expect(tablePourProjet(["m1", "m2"], table)).toEqual({ m1: table.m1 });
		expect(roleImport("video")).toBe("original");
		expect(roleImport("image")).toBe("image");
		expect(roleImport("audio")).toBe("musique");
	});

	test("retrouve la création liée par la galerie", () => {
		expect(generationLiee({ "41": "m1", "42": "m2" }, "m2")).toBe(42);
		expect(generationLiee({ "41": "m1" }, "m9")).toBeNull();
	});

	test("synchro par défaut et relue", () => {
		const s = stockageMemoire();
		expect(lireSynchro(s, "p")).toEqual({ version: 0, empreinte: "" });
		ecrireSynchro(s, "p", { version: 4, empreinte: "ab-1" });
		expect(lireSynchro(s, "p")).toEqual({ version: 4, empreinte: "ab-1" });
	});

	test("empreinte indépendante de l'ordre des clés", () => {
		expect(empreinte({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(empreinte({ b: [1, { d: 3, c: 2 }], a: 1 }));
		expect(empreinte({ a: 1 })).not.toBe(empreinte({ a: 2 }));
		expect(empreinte({ a: 1, b: undefined })).toBe(empreinte({ a: 1 }));
	});
});

describe("fusion des listes", () => {
	const local = (id: string, name: string) => ({
		id,
		name,
		duration: 5,
		createdAt: new Date("2026-12-01T00:00:00Z"),
		updatedAt: new Date("2026-12-02T00:00:00Z"),
	});
	const serveur = (id: string, nom: string, maj: string): ProjetServeur => ({
		id,
		nom,
		duree: 9,
		version: 3,
		maj_le: maj,
		cree_le: "2026-12-01T00:00:00.000Z",
		miniature: null,
	});

	test("même id : un seul, le local ; les distants suivent, du plus récent au plus ancien", () => {
		const r = fusionnerProjets({
			locaux: [local("a", "Alpha")],
			tousLesLocaux: new Set(["a"]),
			serveur: [serveur("a", "Alpha serveur", "2026-12-10T00:00:00Z"), serveur("b", "Bravo", "2026-12-05T00:00:00Z"), serveur("c", "Charlie", "2026-12-08T00:00:00Z")],
			recherche: "",
		});
		expect(r.projets.map((p) => p.id)).toEqual(["a", "c", "b"]);
		expect(r.projets[0].name).toBe("Alpha");
		expect([...r.surServeur].sort()).toEqual(["b", "c"]);
		expect(r.projets[1].duration).toBe(9);
		expect(r.projets[1].updatedAt.toISOString()).toBe("2026-12-08T00:00:00.000Z");
	});

	test("recherche, local filtré par OpenCut, supprimés de la session", () => {
		const r = fusionnerProjets({
			locaux: [],
			tousLesLocaux: new Set(["a"]),
			serveur: [serveur("a", "Essai", "2026-12-10T00:00:00Z"), serveur("b", "Essai serveur", "2026-12-05T00:00:00Z"), serveur("c", "Autre", "2026-12-08T00:00:00Z"), serveur("d", "essai bis", "2026-12-01T00:00:00Z")],
			recherche: "ESSAI",
			retires: new Set(["d"]),
		});
		expect(r.projets.map((p) => p.id)).toEqual(["b"]);
	});
});

// ── Vague de corrections : I1, I2, I5, I6, M2 ──

import {
	RegistreRefus,
	decisionOuverture,
	issueEnvoiMedia,
	mediasReferences,
} from "../serveur/logique";

describe("médias référencés par le projet (I6)", () => {
	const projet = {
		metadata: { id: "p" },
		scenes: [
			{
				tracks: {
					main: { elements: [{ type: "video", mediaId: "m1" }, { type: "text" }] },
					overlay: [{ elements: [{ type: "image", mediaId: "m2" }] }],
					audio: [{ elements: [{ type: "audio", sourceType: "upload", mediaId: "m3" }] }],
				},
			},
		],
	};

	test("tous les mediaId des clips, à toute profondeur", () => {
		expect([...mediasReferences(projet)].sort()).toEqual(["m1", "m2", "m3"]);
	});

	test("un média lié mais absent du stockage local reste dans la table s'il sert encore", () => {
		const table = {
			m1: { media: 1, nom: "a", type: "video" as const },
			m2: { media: 2, nom: "b", type: "image" as const },
			vieux: { media: 9, nom: "c", type: "video" as const },
		};
		expect(tablePourProjet(["m1"], table, mediasReferences(projet))).toEqual({ m1: table.m1, m2: table.m2 });
	});
});

describe("envoi d'un média : issue selon la réponse (I5)", () => {
	test("réseau coupé et 502, 503, 504 : hors ligne", () => {
		expect(issueEnvoiMedia(null)).toBe("hors-ligne");
		for (const s of [502, 503, 504]) expect(issueEnvoiMedia(s)).toBe("hors-ligne");
	});
	test("201 : reçu", () => {
		expect(issueEnvoiMedia(201)).toBe("ok");
	});
	test("autre 5xx (disque plein, sonde en échec) : refus pour un temps", () => {
		for (const s of [500, 507]) expect(issueEnvoiMedia(s)).toBe("refus-temporaire");
	});
	test("4xx : refus", () => {
		for (const s of [400, 413, 415, 422]) expect(issueEnvoiMedia(s)).toBe("refus");
	});
});

describe("registre des médias refusés (I5)", () => {
	test("refus temporaire : écarté 10 min, puis réessayé", () => {
		const r = new RegistreRefus();
		r.refuser("p", "m", { nom: "iPhone.mov", message: "disque plein", temporaire: true }, 0);
		expect(r.estRefuse("p", "m", 60_000)).toBe(true);
		expect(r.estRefuse("p", "m", 10 * 60_000 + 1)).toBe(false);
		expect(r.duProjet("p", 10 * 60_000 + 1)).toEqual([]);
	});
	test("refus définitif : écarté pour la session ; nommé dans le message du projet", () => {
		const r = new RegistreRefus();
		r.refuser("p", "m", { nom: "film.mkv", message: "format refusé", temporaire: false }, 0);
		expect(r.estRefuse("p", "m", 1e12)).toBe(true);
		expect(r.estRefuse("autre", "m", 0)).toBe(false);
		expect(r.duProjet("p", 0)).toEqual([{ nom: "film.mkv", message: "format refusé" }]);
	});
});

describe("ouverture d'un montage : que faire (I1, I2, M2)", () => {
	const synchro = { version: 8, empreinte: "abc" };
	test("même version, copie locale inchangée : enregistré", () => {
		expect(decisionOuverture({ versionServeur: 8, synchro, empreinteLocale: "abc" })).toBe("enregistre");
	});
	test("même version, changement local jamais parti (onglet fermé, hors ligne) : envoyer (I1)", () => {
		expect(decisionOuverture({ versionServeur: 8, synchro, empreinteLocale: "xyz" })).toBe("envoyer");
	});
	test("serveur plus récent, aucun changement local : prendre la version du serveur sans demander (I2)", () => {
		expect(decisionOuverture({ versionServeur: 12, synchro, empreinteLocale: "abc" })).toBe("restaurer");
	});
	test("serveur plus récent et changement local : conflit", () => {
		expect(decisionOuverture({ versionServeur: 12, synchro, empreinteLocale: "xyz" })).toBe("conflit");
	});
	test("serveur plus récent, copie locale illisible : conflit (jamais d'écrasement silencieux)", () => {
		expect(decisionOuverture({ versionServeur: 12, synchro, empreinteLocale: null })).toBe("conflit");
	});
	test("serveur plus ancien : envoyer", () => {
		expect(decisionOuverture({ versionServeur: 5, synchro, empreinteLocale: "abc" })).toBe("envoyer");
	});
	test("absent du serveur, jamais envoyé : envoyer", () => {
		expect(decisionOuverture({ versionServeur: null, synchro: { version: 0, empreinte: "" }, empreinteLocale: "abc" })).toBe("envoyer");
	});
	test("absent du serveur alors qu'il y était (supprimé ailleurs) : remis, et on le dit (M2)", () => {
		expect(decisionOuverture({ versionServeur: null, synchro, empreinteLocale: "abc" })).toBe("remettre");
	});
});

describe("restauration automatique : jamais de retouche perdue (N2)", () => {
	const projet = {
		metadata: { id: "p", name: "Film", updatedAt: "2026-12-12T10:00:00.000Z" },
		scenes: [{ id: "s", tracks: [{ id: "t", elements: [{ id: "e", startTime: 0, duration: 5 }] }] }],
		settings: { fps: 30 },
		timelineViewState: { zoomLevel: 1 },
	};
	const avant = empreinteContenu(projet);
	test("rien n'a bougé : restaurer", () => {
		expect(decisionRestauration({ envoiOccupe: false, contenuDecision: avant, contenuMemoire: avant })).toBe("restaurer");
	});
	test("un envoi attend ou part : ne pas restaurer (le serveur tranchera par un conflit)", () => {
		expect(decisionRestauration({ envoiOccupe: true, contenuDecision: avant, contenuMemoire: avant })).toBe("ignorer");
	});
	test("retouche en mémoire, pas encore enregistrée : conflit", () => {
		const retouche = structuredClone(projet);
		retouche.scenes[0].tracks[0].elements[0].duration = 3;
		const apres = empreinteContenu(retouche);
		expect(apres).not.toBe(avant);
		expect(decisionRestauration({ envoiOccupe: false, contenuDecision: avant, contenuMemoire: apres })).toBe("conflit");
	});
	test("nom changé : conflit", () => {
		const renomme = { ...projet, metadata: { ...projet.metadata, name: "Autre" } };
		expect(decisionRestauration({ envoiOccupe: false, contenuDecision: avant, contenuMemoire: empreinteContenu(renomme) })).toBe("conflit");
	});
	test("vue de la frise ou date seules : pas un changement de contenu", () => {
		const vue = { ...projet, timelineViewState: { zoomLevel: 3 }, metadata: { ...projet.metadata, updatedAt: "x" } };
		expect(empreinteContenu(vue)).toBe(avant);
	});
	test("aucun projet en mémoire : restaurer", () => {
		expect(decisionRestauration({ envoiOccupe: false, contenuDecision: avant, contenuMemoire: null })).toBe("restaurer");
	});
});

describe("médias non récupérés à la restauration (N4)", () => {
	test("registre par projet, gardé dans le stockage", () => {
		const s = stockageMemoire();
		ecrireManquants(s, "p", { m1: "plage.mp4" });
		expect(lireManquants(s, "p")).toEqual({ m1: "plage.mp4" });
		expect(lireManquants(s, "autre")).toEqual({});
	});
	test("registre illisible : vide", () => {
		const s = stockageMemoire();
		s.setItem("pince-manquants:p", "{oups");
		expect(lireManquants(s, "p")).toEqual({});
	});
	test("un média récupéré depuis sort du registre", () => {
		expect(manquantsRestants({ m1: "a.mp4", m2: "b.png" }, ["m2", "m9"])).toEqual({ m1: "a.mp4" });
	});
	test("état après un envoi : « incomplet » tant qu'un média manque", () => {
		const e = etatEnregistreDe([], { m1: "plage.mp4" });
		expect(e.etat).toBe("incomplet");
		expect(e.message).toContain("plage.mp4");
		expect(etatEnregistreDe([], {})).toEqual({ etat: "enregistre" });
	});
	test("refus et manques se cumulent dans le message", () => {
		const e = etatEnregistreDe([{ nom: "son.wav", message: "disque plein" }], { m1: "plage.mp4" });
		expect(e.etat).toBe("incomplet");
		expect(e.message).toContain("son.wav");
		expect(e.message).toContain("plage.mp4");
	});
});

describe("toast après le rechargement de la restauration (N6)", () => {
	function session() {
		const d = new Map<string, string>();
		return {
			getItem: (k: string) => d.get(k) ?? null,
			setItem: (k: string, v: string) => {
				d.set(k, v);
			},
			removeItem: (k: string) => {
				d.delete(k);
			},
		};
	}
	test("marque posée avant de recharger, lue une seule fois après", () => {
		const s = session();
		marquerRestauration(s, "p");
		expect(prendreMarqueRestauration(s, "autre")).toBe(false);
		expect(prendreMarqueRestauration(s, "p")).toBe(true);
		expect(prendreMarqueRestauration(s, "p")).toBe(false);
	});
});

describe("hors ligne : la relance (vérifier à l'ouverture)", () => {
	test("une retouche attend : elle repart", () => {
		expect(relanceHorsLigne({ etat: "hors-ligne", retouche: true, verification: false })).toBe("envoyer");
	});
	test("montage seulement ouvert, vérification en échec : la vérification repart", () => {
		expect(relanceHorsLigne({ etat: "hors-ligne", retouche: false, verification: true })).toBe("verifier");
	});
	test("revenu en ligne entre-temps : rien", () => {
		expect(relanceHorsLigne({ etat: "enregistre", retouche: true, verification: true })).toBe(null);
	});
	test("ni retouche ni vérification à refaire : rien", () => {
		expect(relanceHorsLigne({ etat: "hors-ligne", retouche: false, verification: false })).toBe(null);
	});
});

describe("empreinte d'un montage pour la synchro (I1, I2)", () => {
	const envoye = {
		metadata: { id: "p", name: "Film", duration: 4, createdAt: "a", updatedAt: "2026-12-13T07:30:48.031Z", thumbnail: "data:1" },
		scenes: [{ id: "s", tracks: { main: { elements: [{ id: "e" }] } } }],
		settings: { fps: 30 },
		pinceMedias: {},
	};
	test("copie rangée par OpenCut après fermeture de l'onglet : même empreinte que l'envoi", () => {
		// IndexedDB ajoute `id` ; la vue de la frise et la date sont sauvegardées sans retouche.
		const rangee = {
			...envoye,
			id: "p",
			timelineViewState: { zoomLevel: 7.31, scrollLeft: 0, playheadTime: 0 },
			metadata: { ...envoye.metadata, updatedAt: "2026-12-13T07:31:02.136Z", thumbnail: "data:2" },
		};
		expect(empreinteMontage(rangee)).toBe(empreinteMontage(envoye));
	});
	test("une retouche change l'empreinte", () => {
		const retouche = { ...envoye, scenes: [{ id: "s", tracks: { main: { elements: [] } } }] };
		expect(empreinteMontage(retouche)).not.toBe(empreinteMontage(envoye));
		expect(empreinteMontage({ ...envoye, metadata: { ...envoye.metadata, name: "Autre" } })).not.toBe(empreinteMontage(envoye));
	});
});

describe("envoi sans changement alors que le serveur est plus récent (M-b)", () => {
	test("vérification d'ouverture en attente : la refaire, pas « Enregistré »", () => {
		expect(issueEnvoiSansChangement({ verificationEnAttente: true })).toBe("reverifier");
	});
	test("sinon : « Enregistré »", () => {
		expect(issueEnvoiSansChangement({ verificationEnAttente: false })).toBe("enregistre");
	});
});

describe("vérification à l'ouverture de l'éditeur (M-1)", () => {
	test("état inconnu : vérifier ; resté « Hors ligne » (montage rouvert) : relancer", () => {
		expect(verificationAOuverture("inconnu")).toBe("verifier");
		expect(verificationAOuverture("hors-ligne")).toBe("relancer");
	});
	test("autres états : rien", () => {
		for (const e of ["envoi", "enregistre", "incomplet", "conflit", "erreur"]) expect(verificationAOuverture(e)).toBe(null);
	});
});

describe("renvoi récupérable depuis « erreur » (4xx hors 409)", () => {
	test("« erreur » et « hors-ligne » : renvoi permis ; « conflit » : bloqué", () => {
		expect(peutRenvoyer("erreur")).toBe(true);
		expect(peutRenvoyer("hors-ligne")).toBe(true);
		expect(peutRenvoyer("enregistre")).toBe(true);
		expect(peutRenvoyer("conflit")).toBe(false);
	});
});
