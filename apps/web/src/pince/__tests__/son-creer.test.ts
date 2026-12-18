import { afterEach, describe, expect, mock, test } from "bun:test";

const TICKS_PER_SECOND = 120000;
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => TICKS_PER_SECOND,
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	roundToFrame: (v: number) => v,
	snappedSeekTime: (v: number) => v,
	// Le pont wasm passe un objet ({ seconds }, { time }) ; d'autres fichiers de test un nombre.
	mediaTimeFromSeconds: (a: number | { seconds: number }) =>
		Math.round((typeof a === "number" ? a : a.seconds) * TICKS_PER_SECOND),
	mediaTimeToSeconds: (a: number | { time: number }) => (typeof a === "number" ? a : a.time) / TICKS_PER_SECOND,
}));

const {
	AttentePerdue,
	attendreGeneration,
	creerGeneration,
	delaiReprise,
	dureeMusique,
	EchecGeneration,
	issueApresDemande,
	libellePrix,
	RATES_MAX,
	rapportCalage,
} = await import("../son/creer");
const { ErreurPince, lireJson, MESSAGE_RESEAU, reponseIncertaine } = await import("../api/client");
const { nomFichier, passeFiltre, typeOpenCut } = await import("../api/generations");
const { elementSon, finDuFilm, poserSon } = await import("../son/poser");

const fetchOrigine = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = fetchOrigine;
});

function repondre(corps: unknown, statut = 200): Response {
	return new Response(JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });
}

describe("rapportCalage", () => {
	test("10 s vers 8 s : 1,25", () => expect(rapportCalage(10, 8)).toBe(1.25));
	test("10 s vers 30 s : hors bornes", () => expect(rapportCalage(10, 30)).toBeNull());
	test("10 s vers 4 s : hors bornes", () => expect(rapportCalage(10, 4)).toBeNull());
	test("bornes incluses", () => {
		expect(rapportCalage(10, 20)).toBe(0.5);
		expect(rapportCalage(10, 5)).toBe(2);
	});
	test("durées illisibles : null", () => {
		expect(rapportCalage(10, 0)).toBeNull();
		expect(rapportCalage(0, 5)).toBeNull();
		expect(rapportCalage(Number.NaN, 5)).toBeNull();
	});
});

describe("dureeMusique", () => {
	test("film qui finit 30 s après la tête : coupée à 30 s", () => expect(dureeMusique(5, 35, 120)).toBe(30));
	test("moins d'une seconde après la tête : entière", () => expect(dureeMusique(5, 5.5, 120)).toBe(120));
	test("musique plus courte que la fin du film : entière", () => expect(dureeMusique(0, 300, 120)).toBe(120));
});

describe("libellePrix", () => {
	test("prix annoncé (musique) : ≈ dans le bouton, plafond dessous", () => {
		expect(libellePrix("0.50", "0.04")).toEqual({ bouton: "Générer · ≈ 0,04 $", sous: "au plus 0,50 $" });
	});
	test("sans prix annoncé (voix, bruitage) : le plafond dans le bouton, rien dessous", () => {
		expect(libellePrix("0.25")).toEqual({ bouton: "Générer · 0,25 $", sous: null });
		expect(libellePrix("0.251")).toEqual({ bouton: "Générer · 0,26 $", sous: null });
	});
});

describe("finDuFilm", () => {
	const s = (x: number) => Math.round(x * TICKS_PER_SECOND);
	const el = (type: string, debut: number, fin: number) => ({ id: `${type}${debut}`, type, startTime: s(debut), duration: s(fin - debut), params: {} });
	test("fin du dernier élément visuel ; une musique plus longue que la vidéo est ignorée", () => {
		const pistes = {
			overlay: [{ id: "t", type: "text", elements: [el("text", 2, 12)] }],
			main: { id: "m", type: "video", elements: [el("video", 0, 8), el("image", 8, 10)] },
			audio: [{ id: "a", type: "audio", elements: [el("audio", 0, 120)] }],
		};
		expect(finDuFilm(pistes as never)).toBe(12);
	});
	test("autocollant compté ; montage sans visuel : 0", () => {
		const pistes = {
			overlay: [{ id: "st", type: "sticker", elements: [el("sticker", 20, 25)] }],
			main: { id: "m", type: "video", elements: [el("video", 0, 8)] },
			audio: [],
		};
		expect(finDuFilm(pistes as never)).toBe(25);
		expect(finDuFilm({ overlay: [], main: { id: "m", type: "video", elements: [] }, audio: [{ id: "a", type: "audio", elements: [el("audio", 0, 9)] }] } as never)).toBe(0);
	});
});

describe("bruitage", () => {
	test("se monte comme un son", () => expect(typeOpenCut("bruitage")).toBe("audio"));
	test("filtre « Sons » de la galerie et nom de fichier", () => {
		const g = { id: 4, sorte: "bruitage" as const, modele: "m", prompt: "porte qui grince", reglages: {}, media_id: 40, etat: "faite", message: null };
		expect(passeFiltre(g, "son")).toBe(true);
		expect(nomFichier(g)).toBe("n4 porte qui grince.mp3");
	});
});

describe("creerGeneration", () => {
	test("envoie sorte, modèle, prompt, réglages et intention ; rend l'id", async () => {
		const appels: { url: string; init?: RequestInit }[] = [];
		globalThis.fetch = (async (url: string, init?: RequestInit) => {
			appels.push({ url, init });
			return repondre({ id: 42 }, 202);
		}) as unknown as typeof fetch;
		const r = await creerGeneration({
			sorte: "bruitage",
			modele: "bytedance-seed/seed-audio-1",
			prompt: "pluie sur un toit de tôle",
			reglages: { plafond: "0.25" },
			intention: "intention-0001",
		});
		expect(r).toEqual({ id: 42 });
		expect(appels).toHaveLength(1);
		expect(appels[0].url).toBe("/api/generations");
		expect(appels[0].init?.method).toBe("POST");
		expect(JSON.parse(String(appels[0].init?.body))).toEqual({
			sorte: "bruitage",
			modele: "bytedance-seed/seed-audio-1",
			prompt: "pluie sur un toit de tôle",
			reglages: { plafond: "0.25" },
			intention: "intention-0001",
		});
	});
	test("prix affiché : envoyé en prix_max", async () => {
		let corps: Record<string, unknown> = {};
		globalThis.fetch = (async (_url: string, init?: RequestInit) => {
			corps = JSON.parse(String(init?.body));
			return repondre({ id: 3 }, 202);
		}) as unknown as typeof fetch;
		await creerGeneration({
			sorte: "voix",
			modele: "m",
			prompt: "bonjour",
			reglages: {},
			intention: "intention-0002",
			prixMax: "0.25",
		});
		expect(corps.prix_max).toBe("0.25");
	});
	test("refus du studio : message du studio", async () => {
		globalThis.fetch = (async () => repondre({ erreur: "crédit insuffisant" }, 400)) as unknown as typeof fetch;
		await expect(
			creerGeneration({ sorte: "musique", modele: "m", prompt: "x", reglages: {}, intention: "intention-0003" }),
		).rejects.toThrow("crédit insuffisant");
	});
});

const gen = (etat: string, o: Record<string, unknown> = {}) => ({
	id: 9,
	sorte: "voix",
	modele: "m",
	prompt: "p",
	reglages: {},
	media_id: etat === "faite" ? 90 : null,
	etat,
	message: null,
	...o,
});

describe("attendreGeneration", () => {
	test("lit la galerie à partir de la création (avant = id + 1)", async () => {
		const urls: string[] = [];
		globalThis.fetch = (async (url: string) => {
			urls.push(url);
			return repondre({ generations: [gen("faite")], suite: false });
		}) as unknown as typeof fetch;
		await attendreGeneration(9, new AbortController().signal, () => {}, 1);
		expect(urls).toEqual(["/api/generations?avant=10"]);
	});
	test("absente 5 fois de suite : introuvable", async () => {
		let lectures = 0;
		globalThis.fetch = (async () => {
			lectures += 1;
			return repondre({ generations: [gen("faite", { id: 8 })], suite: false });
		}) as unknown as typeof fetch;
		await expect(attendreGeneration(9, new AbortController().signal, () => {}, 1)).rejects.toThrow(
			"Création introuvable dans la galerie (retirée ?).",
		);
		expect(lectures).toBe(5);
	});
	test("rejette avec le message du studio quand l'état passe à echec", async () => {
		const etats = ["attente", "echec"];
		const vus: string[] = [];
		globalThis.fetch = (async () => {
			const etat = etats.shift() ?? "echec";
			return repondre({
				generations: [gen(etat, etat === "echec" ? { message: "modèle retiré du catalogue" } : {})],
				suite: false,
			});
		}) as unknown as typeof fetch;
		await expect(
			attendreGeneration(9, new AbortController().signal, (g) => void vus.push(g.etat), 1),
		).rejects.toThrow("modèle retiré du catalogue");
		expect(vus).toEqual(["attente", "echec"]);
	});
	test("rend la création faite", async () => {
		const etats = ["attente", "attente", "faite"];
		globalThis.fetch = (async () =>
			repondre({ generations: [gen("x", { id: 1 }), gen(etats.shift() ?? "faite")], suite: false })) as unknown as typeof fetch;
		const g = await attendreGeneration(9, new AbortController().signal, () => {}, 1);
		expect(g.etat).toBe("faite");
		expect(g.media_id).toBe(90);
	});
	test("Annuler arrête l'attente", async () => {
		globalThis.fetch = (async () => repondre({ generations: [gen("attente")], suite: false })) as unknown as typeof fetch;
		const c = new AbortController();
		const p = attendreGeneration(9, c.signal, () => {}, 5);
		c.abort();
		await expect(p).rejects.toThrow();
		await expect(p.catch((e: Error) => e.name)).resolves.toBe("AbortError");
	});
});

describe("poserSon", () => {
	const media = { id: "med1", name: "n9 voix.mp3", type: "audio" as const, duration: 10 };
	const s = (x: number) => Math.round(x * TICKS_PER_SECOND) as never;

	test("voix calée : vitesse 1,25 avec hauteur gardée, durée 8 s, marquée voix", () => {
		const el = elementSon(media, { tete: s(3) as never, sorte: "voix", rapport: 1.25 });
		expect(el.startTime).toBe(s(3));
		expect(el.duration).toBe(s(8));
		expect(el.sourceDuration).toBe(s(10));
		expect(Number(el.trimEnd)).toBe(0);
		expect((el as { retime?: unknown }).retime).toEqual({ rate: 1.25, maintainPitch: true });
		expect(el.params.pinceSorte).toBe("voix");
	});
	test("musique coupée à 30 s avec fondu de sortie 2 s", () => {
		const el = elementSon({ ...media, duration: 120 }, { tete: 0 as never, sorte: "musique", duree: 30, fonduSortie: 2 });
		expect(el.duration).toBe(s(30));
		expect(el.trimEnd).toBe(s(90));
		expect(el.params.pinceFonduSortie).toBe(2);
		expect(el.params.pinceSorte).toBe("musique");
		expect((el as { retime?: unknown }).retime).toBeUndefined();
	});
	test("une seule commande : insertElement, placement auto", () => {
		const appels: unknown[] = [];
		const editor = { timeline: { insertElement: (a: unknown) => void appels.push(a) } };
		poserSon(editor as never, media as never, { tete: 0 as never, sorte: "bruitage" });
		expect(appels).toHaveLength(1);
		expect((appels[0] as { placement: unknown }).placement).toEqual({ mode: "auto" });
	});
});

// I3 (revue finale du lot son) : une coupure réseau ne s'affiche jamais en anglais et n'invite
// jamais à payer deux fois.
const coupure = (async () => {
	throw new TypeError("Failed to fetch");
}) as unknown as typeof fetch;

describe("réseau coupé (I3)", () => {
	test("lireJson : « Failed to fetch » devient une ErreurPince en français, statut 0", async () => {
		globalThis.fetch = coupure;
		const e = await lireJson("/api/prix").catch((x: unknown) => x);
		expect(e).toBeInstanceOf(ErreurPince);
		expect((e as InstanceType<typeof ErreurPince>).statut).toBe(0);
		expect((e as Error).message).toBe(MESSAGE_RESEAU);
		expect(MESSAGE_RESEAU).not.toMatch(/fetch/i);
	});
	test("demande coupée : réponse incertaine (l'intention est gardée)", async () => {
		globalThis.fetch = coupure;
		const e = await creerGeneration({ sorte: "voix", modele: "m", prompt: "x", reglages: {}, intention: "intention-0009" }).catch(
			(x: unknown) => x,
		);
		expect(reponseIncertaine(e)).toBe(true);
		expect(reponseIncertaine(new ErreurPince("crédit insuffisant", 400))).toBe(false);
		expect(reponseIncertaine(new ErreurPince("panne", 502))).toBe(true);
	});
	test("reprise bornée : le délai double puis plafonne à 15 intervalles", () => {
		expect(delaiReprise(1, 2000)).toBe(2000);
		expect(delaiReprise(2, 2000)).toBe(4000);
		expect(delaiReprise(3, 2000)).toBe(8000);
		expect(delaiReprise(10, 2000)).toBe(30000);
		expect(delaiReprise(100, 2000)).toBe(30000);
	});
	test("attente : coupure longue (12 lectures ratées) puis retour, la création est rendue", async () => {
		let lectures = 0;
		const etats: boolean[] = [];
		globalThis.fetch = (async () => {
			lectures += 1;
			if (lectures <= 12) throw new TypeError("Failed to fetch");
			return repondre({ generations: [gen("faite")], suite: false });
		}) as unknown as typeof fetch;
		const g = await attendreGeneration(9, new AbortController().signal, () => {}, 1, (perdu) => etats.push(perdu));
		expect(g.etat).toBe("faite");
		expect(etats[0]).toBe(true);
		expect(etats[etats.length - 1]).toBe(false);
	});
	test("attente abandonnée après RATES_MAX lectures ratées : message français, sans nouveau paiement", async () => {
		let lectures = 0;
		globalThis.fetch = (async () => {
			lectures += 1;
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		const e = await attendreGeneration(9, new AbortController().signal, () => {}, 1).catch((x: unknown) => x);
		expect(lectures).toBe(RATES_MAX);
		expect(e).toBeInstanceOf(AttentePerdue);
		expect((e as Error).message).toBe("Studio injoignable : la création n° 9 continue et arrivera dans la Galerie pince.");
		const issue = issueApresDemande(e, 9);
		const texte = "erreur" in issue ? issue.erreur : issue.info;
		expect(texte).not.toMatch(/fetch|Réessaie|relance/i);
		expect(texte).toContain("Galerie pince");
	});
	test("état echec : EchecGeneration, « Rien n'est posé »", async () => {
		globalThis.fetch = (async () =>
			repondre({ generations: [gen("echec", { message: "crédit épuisé" })], suite: false })) as unknown as typeof fetch;
		const e = await attendreGeneration(9, new AbortController().signal, () => {}, 1).catch((x: unknown) => x);
		expect(e).toBeInstanceOf(EchecGeneration);
		expect(issueApresDemande(e, 9)).toEqual({ erreur: "Rien n'est posé : crédit épuisé" });
	});
	test("erreur après la création faite (import) : payée, dans la Galerie pince", () => {
		const issue = issueApresDemande(new ErreurPince(MESSAGE_RESEAU, 0), 12);
		expect("erreur" in issue ? issue.erreur : "").toBe(
			`Création n° 12 faite mais non posée (${MESSAGE_RESEAU}) : elle est dans la Galerie pince.`,
		);
	});
	test("Annuler : l'attente s'arrête, la création continue", () => {
		expect(issueApresDemande(new DOMException("x", "AbortError"), 4)).toEqual({
			info: "Attente arrêtée. La création n° 4 continue au studio : elle arrivera dans la Galerie pince.",
		});
	});
});
