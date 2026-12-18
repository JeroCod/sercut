import { afterEach, describe, expect, mock, test } from "bun:test";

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

const { LIMITE_WAV, MESSAGE_SANS_SON, modeleParDefaut, sonDuFilmEnWav, sousTitresParPince } = await import("../son/sous-titres");

const fetchOrigine = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = fetchOrigine;
});

const SRT = "1\n00:00:01,000 --> 00:00:02,500\nBonjour\n\n2\n00:00:03,200 --> 00:00:04,800\nLe monde\n";

function json(corps: unknown, statut = 200) {
	return new Response(JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });
}

function faux(opts: { etat?: string; message?: string } = {}) {
	const appels: { url: string; method: string; body?: unknown }[] = [];
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const method = init?.method ?? "GET";
		appels.push({ url, method, body: init?.body });
		if (url.startsWith("/api/medias")) return json({ id: 41 });
		if (url === "/api/generations" && method === "POST") return json({ id: 7 }, 202);
		if (url.startsWith("/api/generations?")) {
			return json({ generations: [{ id: 7, etat: opts.etat ?? "faite", message: opts.message ?? "", sorte: "transcription" }] });
		}
		if (url === "/api/generations/7/srt") return new Response(SRT);
		return json({ erreur: "inconnu" }, 404);
	}) as unknown as typeof fetch;
	return appels;
}

const WAV = new ArrayBuffer(1000);
const editor = {} as never;
const d = (extra = {}) => ({
	modele: "m/whisper",
	langue: "fr",
	plafond: "0.50",
	signal: new AbortController().signal,
	surEtat: () => {},
	...extra,
});

describe("sousTitresParPince", () => {
	test("envoie le WAV, crée la transcription, lit le SRT et le passe à l'insertion", async () => {
		const appels = faux();
		const posees: unknown[] = [];
		const etats: string[] = [];
		const n = await sousTitresParPince(editor, d({ surEtat: (t: string) => etats.push(t) }), {
			wav: async () => WAV,
			inserer: (_e, captions) => {
				posees.push(captions);
				return "piste";
			},
			intervalle: 1,
		});
		expect(n).toBe(2);
		const put = appels.find((a) => a.url.startsWith("/api/medias"));
		expect(put?.method).toBe("PUT");
		expect(put?.url).toContain("role=voix");
		const post = appels.find((a) => a.url === "/api/generations" && a.method === "POST");
		const corps = JSON.parse(String(post?.body));
		expect(corps.sorte).toBe("transcription");
		expect(corps.modele).toBe("m/whisper");
		expect(corps.entrees).toEqual({ source: 41 });
		expect(corps.reglages).toEqual({ langue: "fr", plafond: "0.50" });
		expect(corps.prix_max).toBe("0.50");
		const caps = posees[0] as { text: string; startTime: number; duration: number }[];
		expect(caps.length).toBe(2);
		expect(caps[0].text).toBe("Bonjour");
		expect(caps[0].startTime).toBeCloseTo(1, 3);
		expect(caps[0].duration).toBeCloseTo(1.5, 3);
		expect(caps[1].text).toBe("Le monde");
		expect(caps[1].startTime).toBeCloseTo(3.2, 3);
		expect(etats.length).toBeGreaterThan(2);
	});

	test("film sans son : sonDuFilmEnWav rend null, message clair, rien n'est envoyé", async () => {
		const appels = faux();
		expect(await sonDuFilmEnWav(editor, { mixer: async () => null })).toBeNull();
		await expect(sousTitresParPince(editor, d(), { wav: async () => null, inserer: () => null })).rejects.toThrow(
			"Le film n'a pas de son à sous-titrer.",
		);
		expect(MESSAGE_SANS_SON).toBe("Le film n'a pas de son à sous-titrer.");
		expect(appels.length).toBe(0);
	});

	test("au-delà de 24 Mo : message clair, rien n'est envoyé", async () => {
		const appels = faux();
		await expect(
			sousTitresParPince(editor, d(), { wav: async () => new ArrayBuffer(LIMITE_WAV + 1), inserer: () => null }),
		).rejects.toThrow(/trop long/);
		expect(appels.length).toBe(0);
	});

	test("génération échouée : message, rien n'est inséré", async () => {
		faux({ etat: "echec", message: "crédit épuisé" });
		let inseree = false;
		await expect(
			sousTitresParPince(editor, d(), {
				wav: async () => WAV,
				inserer: () => {
					inseree = true;
					return "p";
				},
				intervalle: 1,
			}),
		).rejects.toThrow("crédit épuisé");
		expect(inseree).toBe(false);
	});

	test("annuler arrête l'attente (AbortError), rien n'est inséré", async () => {
		faux({ etat: "en_cours" });
		const c = new AbortController();
		let inseree = false;
		const p = sousTitresParPince(editor, d({ signal: c.signal }), {
			wav: async () => WAV,
			inserer: () => {
				inseree = true;
				return "p";
			},
			intervalle: 5,
		});
		setTimeout(() => c.abort(), 30);
		await expect(p).rejects.toMatchObject({ name: "AbortError" });
		expect(inseree).toBe(false);
	});

	test("SRT sans sous-titre : erreur, rien n'est inséré", async () => {
		faux();
		globalThis.fetch = ((orig) => (async (u: string, i?: RequestInit) =>
			u.endsWith("/srt") ? new Response("") : orig(u, i)) as unknown as typeof fetch)(globalThis.fetch);
		await expect(
			sousTitresParPince(editor, d(), { wav: async () => WAV, inserer: () => "p", intervalle: 1 }),
		).rejects.toThrow(/Aucun sous-titre/);
	});
});

describe("modeleParDefaut", () => {
	const liste = [{ id: "a" }, { id: "b" }, { id: "c" }];
	const prefs = (modele: string) => () => JSON.stringify({ transcription: { modele } });
	test("choix du studio présent dans la liste : utilisé", () => {
		expect(modeleParDefaut(liste, prefs("b"))?.id).toBe("b");
	});
	test("choix absent de la liste : premier", () => {
		expect(modeleParDefaut(liste, prefs("zzz"))?.id).toBe("a");
	});
	test("aucune préférence ou illisible : premier", () => {
		expect(modeleParDefaut(liste, () => null)?.id).toBe("a");
		expect(modeleParDefaut(liste, () => "{pas du json")?.id).toBe("a");
		expect(modeleParDefaut(liste, () => JSON.stringify({ image: { modele: "b" } }))?.id).toBe("a");
	});
	test("liste vide : undefined", () => {
		expect(modeleParDefaut([], prefs("b"))).toBeUndefined();
	});
});
