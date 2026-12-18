import { afterEach, describe, expect, mock, test } from "bun:test";
import { create } from "zustand";

// I2 (revue finale du lot son) : l'attente des sous-titres par pince vit hors du composant, ne
// paie jamais deux fois et ne pose rien dans un autre montage.
const TICKS_PER_SECOND = 120000;
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => TICKS_PER_SECOND,
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	roundToFrame: (v: number) => v,
	snappedSeekTime: (v: number) => v,
	mediaTimeFromSeconds: (a: number | { seconds: number }) =>
		Math.round((typeof a === "number" ? a : a.seconds) * TICKS_PER_SECOND),
	mediaTimeToSeconds: (a: number | { time: number }) => (typeof a === "number" ? a : a.time) / TICKS_PER_SECOND,
}));

const { creerControleurSousTitres, ETAT_SOUS_TITRES_VIDE } = await import("../son/sous-titres-controleur");
const { MESSAGE_RESEAU } = await import("../api/client");
type Etat = import("../son/sous-titres-controleur").EtatSousTitres;

const fetchOrigine = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = fetchOrigine;
});

const SRT = "1\n00:00:01,000 --> 00:00:02,500\nBonjour\n";
const json = (corps: unknown, statut = 200) =>
	new Response(JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });

interface Studio {
	appels: { url: string; method: string; body?: unknown }[];
	/** Réponse de la galerie pour la transcription. */
	etat: string;
	/** Panne du POST /api/generations : "reseau", un statut, ou rien. */
	panneDemande: "reseau" | number | null;
	/** Galerie injoignable. */
	galerieCoupee: boolean;
	/** Le POST attend ce verrou (pour tester un second clic pendant la demande). */
	retenir: Promise<void> | null;
}

function studio(): Studio {
	const s: Studio = { appels: [], etat: "faite", panneDemande: null, galerieCoupee: false, retenir: null };
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const method = init?.method ?? "GET";
		s.appels.push({ url, method, body: init?.body });
		if (url.startsWith("/api/medias")) return json({ id: 41 });
		if (url === "/api/generations" && method === "POST") {
			if (s.retenir) await s.retenir;
			if (s.panneDemande === "reseau") throw new TypeError("Failed to fetch");
			if (typeof s.panneDemande === "number") return json({ erreur: "crédit insuffisant" }, s.panneDemande);
			return json({ id: 7 }, 202);
		}
		if (url.startsWith("/api/generations?")) {
			if (s.galerieCoupee) throw new TypeError("Failed to fetch");
			return json({ generations: [{ id: 7, etat: s.etat, message: "", sorte: "transcription" }] });
		}
		if (url === "/api/generations/7/srt") return new Response(SRT);
		return json({ erreur: "inconnu" }, 404);
	}) as unknown as typeof fetch;
	return s;
}

function monter() {
	const magasin = create<Etat>()(() => ETAT_SOUS_TITRES_VIDE);
	let projet: string | null = "p1";
	const posees: unknown[] = [];
	const c = creerControleurSousTitres(
		{
			editeur: () => ({}) as never,
			projetCourant: () => projet,
			deps: {
				wav: async () => new ArrayBuffer(1000),
				inserer: (_e, captions) => {
					posees.push(captions);
					return "piste";
				},
				intervalle: 1,
			},
		},
		magasin,
	);
	return { c, magasin, posees, changerProjet: (p: string | null) => (projet = p) };
}

const REGLAGES = { modele: "m/whisper", langue: "fr", plafond: "0.50" };
const compter = (s: Studio, url: string, method: string) =>
	s.appels.filter((a) => a.url.startsWith(url) && a.method === method).length;
const intentionDe = (s: Studio, i: number) =>
	JSON.parse(String(s.appels.filter((a) => a.url === "/api/generations" && a.method === "POST")[i].body)).intention;
const attendre = async (m: ReturnType<typeof monter>) => {
	for (let i = 0; i < 400 && m.magasin.getState().etat !== null; i++) await new Promise((r) => setTimeout(r, 2));
};

describe("contrôleur des sous-titres par pince", () => {
	test("l'attente vit hors du composant : état dans le magasin, pose à la fin", async () => {
		const s = studio();
		s.etat = "en_cours";
		const m = monter();
		const p = m.c.lancer(REGLAGES);
		await new Promise((r) => setTimeout(r, 20));
		expect(m.magasin.getState().etat).toBe("Transcription en cours…");
		s.etat = "faite";
		await p;
		expect(m.magasin.getState().etat).toBeNull();
		expect(m.magasin.getState().info).toBe("1 sous-titre posé sur une nouvelle piste.");
		expect(m.posees.length).toBe(1);
	});

	test("second clic pendant une transcription : ignoré, un seul envoi, une seule demande payante", async () => {
		const s = studio();
		let lacher = () => {};
		s.retenir = new Promise<void>((r) => (lacher = r));
		const m = monter();
		const p1 = m.c.lancer(REGLAGES);
		await new Promise((r) => setTimeout(r, 5));
		const p2 = m.c.lancer(REGLAGES);
		lacher();
		await Promise.all([p1, p2]);
		expect(compter(s, "/api/medias", "PUT")).toBe(1);
		expect(compter(s, "/api/generations", "POST")).toBe(1);
		expect(m.posees.length).toBe(1);
	});

	test("montage changé pendant l'attente : rien n'est posé, message en français", async () => {
		const s = studio();
		s.etat = "en_cours";
		const m = monter();
		const p = m.c.lancer(REGLAGES);
		await new Promise((r) => setTimeout(r, 10));
		m.changerProjet("p2");
		s.etat = "faite";
		await p;
		expect(m.posees.length).toBe(0);
		const e = m.magasin.getState();
		const texte = `${e.erreur ?? ""}${e.info ?? ""}`;
		expect(texte).toContain("le montage a changé");
		expect(texte).toContain("Galerie pince");
		expect(texte).not.toContain("—");
	});

	test("demande incertaine (réseau) : message en français ; nouvel essai sans nouvel envoi, même intention", async () => {
		const s = studio();
		s.panneDemande = "reseau";
		const m = monter();
		await m.c.lancer(REGLAGES);
		const erreur = m.magasin.getState().erreur ?? "";
		expect(erreur).toContain("incertaine");
		expect(erreur).toContain(MESSAGE_RESEAU);
		expect(erreur).not.toMatch(/fetch/i);
		expect(m.posees.length).toBe(0);
		s.panneDemande = null;
		await m.c.lancer(REGLAGES);
		expect(compter(s, "/api/medias", "PUT")).toBe(1);
		expect(compter(s, "/api/generations", "POST")).toBe(2);
		expect(intentionDe(s, 1)).toBe(intentionDe(s, 0));
		expect(m.posees.length).toBe(1);
	});

	test("refus net du studio (400) : intention oubliée, un nouveau clic est une nouvelle demande", async () => {
		const s = studio();
		s.panneDemande = 400;
		const m = monter();
		await m.c.lancer(REGLAGES);
		expect(m.magasin.getState().erreur).toBe("Refusé par le studio : crédit insuffisant");
		s.panneDemande = null;
		await m.c.lancer(REGLAGES);
		expect(intentionDe(s, 1)).not.toBe(intentionDe(s, 0));
	});

	test("studio injoignable pendant l'attente : message sans nouveau paiement ; un nouveau clic reprend la même transcription", async () => {
		const s = studio();
		s.galerieCoupee = true;
		const m = monter();
		await m.c.lancer(REGLAGES);
		const erreur = m.magasin.getState().erreur ?? "";
		expect(erreur).toContain("la transcription n° 7 continue");
		expect(erreur).toContain("Galerie pince");
		expect(erreur).not.toMatch(/fetch/i);
		expect(m.magasin.getState().reprise).toBe(7);
		expect(m.c.reprisePour(REGLAGES)).toBe(7);
		s.galerieCoupee = false;
		await m.c.lancer(REGLAGES);
		expect(compter(s, "/api/medias", "PUT")).toBe(1);
		expect(compter(s, "/api/generations", "POST")).toBe(1);
		expect(m.posees.length).toBe(1);
		expect(m.magasin.getState().reprise).toBeNull();
	});

	test("transcription échouée au studio : « Rien n'est posé », pas de reprise, bouton libre", async () => {
		const s = studio();
		s.etat = "echec";
		const m = monter();
		await m.c.lancer(REGLAGES);
		expect(m.magasin.getState().erreur).toBe("Rien n'est posé : la création n° 7 a échoué");
		expect(m.magasin.getState().reprise).toBeNull();
		expect(m.magasin.getState().etat).toBeNull();
		expect(m.posees.length).toBe(0);
	});

	test("envoi du son coupé : message en français, rien n'est demandé", async () => {
		studio();
		globalThis.fetch = (async () => {
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		const m = monter();
		await m.c.lancer(REGLAGES);
		expect(m.magasin.getState().erreur).toBe(`Rien n'est posé : ${MESSAGE_RESEAU}`);
	});

	test("Annuler : l'attente s'arrête, la transcription continue au studio", async () => {
		const s = studio();
		s.etat = "en_cours";
		const m = monter();
		const p = m.c.lancer(REGLAGES);
		await new Promise((r) => setTimeout(r, 10));
		m.c.annuler();
		await p;
		await attendre(m);
		expect(m.magasin.getState().info).toBe(
			"Attente arrêtée. La transcription continue au studio : elle arrivera dans la Galerie pince.",
		);
		expect(m.posees.length).toBe(0);
	});
});
