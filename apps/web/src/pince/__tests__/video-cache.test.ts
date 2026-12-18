import { describe, expect, test } from "bun:test";
import { VideoCache } from "@/services/video-cache/service";
import { revisionDe } from "../optimisation/revisions";
import { _reinitialiser, ecrireChoix } from "../optimisation/apercu";

type Image = { timestamp: number; duration: number; canvas: object };

/** Faux décodeur : `ips` images/s sur `duree` s, toiles recyclées par 3 comme CanvasSink.
 * `trou` : écart entre la fin d'une image et le début de la suivante (arrondis). */
function fauxDecodeur({ ips, duree, trou = 0 }: { ips: number; duree: number; trou?: number }) {
	const toiles = [{ n: 0 }, { n: 1 }, { n: 2 }];
	const compte = { recherches: 0, decodees: 0 };
	const images: Image[] = [];
	for (let i = 0; i < Math.round(ips * duree); i++) {
		images.push({ timestamp: i / ips, duration: 1 / ips - trou, canvas: toiles[i % 3] });
	}
	const sink = {
		canvases(t: number) {
			compte.recherches++;
			const debut = Math.max(0, images.findLastIndex((im) => im.timestamp <= t + 1e-9));
			return (async function* () {
				for (let i = debut; i < images.length; i++) {
					compte.decodees++;
					yield images[i];
				}
			})();
		},
	};
	return { sink, compte, images };
}

function cacheAvec(sink: unknown) {
	_reinitialiser();
	ecrireChoix("max"); // clé « m@max » : décodeur pleine taille
	const cache = new VideoCache();
	// biome-ignore lint/suspicious/noExplicitAny: injection du faux décodeur
	(cache as any).sinks.set("m@max", {
		input: { dispose() {} },
		sink,
		iterator: null,
		currentFrame: null,
		nextFrame: null,
		lastTime: -1,
		fini: false,
		prefetching: false,
		prefetchPromise: null,
	});
	return cache;
}

const image = (cache: VideoCache, time: number) =>
	cache.getFrameAt({ mediaId: "m", file: new File([], "v.mp4"), time }) as Promise<Image | null>;

describe("cache vidéo", () => {
	test("lecture de 10 s avec une image sur deux : une seule recherche, la bonne image", async () => {
		const { sink, compte } = fauxDecodeur({ ips: 30, duree: 12 });
		const cache = cacheAvec(sink);
		for (let k = 0; k < 150; k++) {
			const t = (2 * k) / 30 + 0.001;
			const im = await image(cache, t);
			expect(im?.timestamp).toBeCloseTo(Math.floor(t * 30) / 30, 6);
		}
		expect(compte.recherches).toBe(1);
	});

	test("3 s image par image puis un retard d'une image : pas de nouvelle recherche", async () => {
		const { sink, compte } = fauxDecodeur({ ips: 30, duree: 6 });
		const cache = cacheAvec(sink);
		for (let i = 0; i < 90; i++) await image(cache, i / 30 + 0.001);
		const im = await image(cache, 91 / 30 + 0.001); // l'image 90 est sautée
		expect(im?.timestamp).toBeCloseTo(91 / 30, 6);
		expect(compte.recherches).toBe(1);
	});

	test("instant tombant dans un trou entre deux images : image précédente, sans recherche", async () => {
		const { sink, compte } = fauxDecodeur({ ips: 30, duree: 4, trou: 0.002 });
		const cache = cacheAvec(sink);
		await image(cache, 0);
		const im = await image(cache, 1 / 30 - 0.0015); // dans le trou [1/30 - 0,002 ; 1/30[
		expect(im?.timestamp).toBe(0);
		expect(compte.recherches).toBe(1);
		expect(compte.decodees).toBeLessThan(5);
		expect((await image(cache, 2 / 30 + 0.001))?.timestamp).toBeCloseTo(2 / 30, 6);
		expect(compte.recherches).toBe(1);
	});

	test("instant à un arrondi près du début de l'image suivante : cette image, sans recherche", async () => {
		const { sink, compte } = fauxDecodeur({ ips: 30, duree: 4, trou: 0.002 });
		const cache = cacheAvec(sink);
		await image(cache, 0);
		expect((await image(cache, 1 / 30 - 0.0005))?.timestamp).toBeCloseTo(1 / 30, 6);
		expect(compte.recherches).toBe(1);
	});

	test("au-delà de la dernière image : elle reste affichée, sans recherche à chaque image", async () => {
		const { sink, compte } = fauxDecodeur({ ips: 30, duree: 2 });
		const cache = cacheAvec(sink);
		for (let i = 0; i < 60; i++) await image(cache, i / 30 + 0.001);
		for (let i = 60; i < 75; i++) {
			expect((await image(cache, i / 30 + 0.001))?.timestamp).toBeCloseTo(59 / 30, 6);
		}
		expect(compte.recherches).toBe(1);
		expect((await image(cache, 0.5))?.timestamp).toBeCloseTo(15 / 30, 6); // retour arrière
		expect(compte.recherches).toBe(2);
	});

	test("retour en arrière : nouvelle recherche", async () => {
		const { sink, compte } = fauxDecodeur({ ips: 30, duree: 6 });
		const cache = cacheAvec(sink);
		await image(cache, 4);
		expect((await image(cache, 1))?.timestamp).toBeCloseTo(1, 6);
		expect(compte.recherches).toBe(2);
	});

	test("toile recyclée : chaque image décodée a sa propre révision", async () => {
		const { sink } = fauxDecodeur({ ips: 30, duree: 2 });
		const cache = cacheAvec(sink);
		const a = await image(cache, 0);
		const ra = revisionDe(a!.canvas);
		expect(revisionDe((await image(cache, 0.001))!.canvas)).toBe(ra); // même image : même révision
		const b = await image(cache, 3 / 30 + 0.001); // même toile que l'image 0 (pool de 3)
		expect(b!.canvas).toBe(a!.canvas);
		expect(revisionDe(b!.canvas)).not.toBe(ra);
	});
});

// ── C1 : deux demandes en même temps sur le même média ──

function decodeurInjecte() {
	return {
		input: { dispose() {} },
		iterator: null,
		currentFrame: null,
		nextFrame: null,
		lastTime: -1,
		fini: false,
		prefetching: false,
		prefetchPromise: null,
	};
}

const imageVoie = (cache: VideoCache, time: number, voie?: string) =>
	cache.getFrameAt({ mediaId: "m", file: new File([], "v.mp4"), time, voie }) as Promise<Image | null>;

describe("cache vidéo : demandes simultanées (transition dans une même vidéo)", () => {
	test("deux clips de la même vidéo, chacun sa voie : chacun reçoit son image", async () => {
		const principal = fauxDecodeur({ ips: 30, duree: 20 });
		const voieA = fauxDecodeur({ ips: 30, duree: 20 });
		const cache = cacheAvec(principal.sink);
		// biome-ignore lint/suspicious/noExplicitAny: injection du faux décodeur
		(cache as any).sinks.set("m#A@max", { ...decodeurInjecte(), sink: voieA.sink });
		for (let i = 0; i < 15; i++) {
			const ta = 4.5 + i / 30 + 0.001;
			const tb = 9.5 + i / 30 + 0.001;
			const [a, b] = await Promise.all([imageVoie(cache, ta, "A"), imageVoie(cache, tb)]);
			expect(a?.timestamp).toBeCloseTo(Math.floor(ta * 30) / 30, 6);
			expect(b?.timestamp).toBeCloseTo(Math.floor(tb * 30) / 30, 6);
		}
		// Chaque voie décode en continu : une seule recherche chacune.
		expect(principal.compte.recherches).toBe(1);
		expect(voieA.compte.recherches).toBe(1);
	});

	test("deux demandes simultanées sur le même décodeur, à deux temps : jamais l'image de l'autre", async () => {
		const { sink } = fauxDecodeur({ ips: 30, duree: 20 });
		const cache = cacheAvec(sink);
		await imageVoie(cache, 1);
		const [a, b] = await Promise.all([imageVoie(cache, 5.201), imageVoie(cache, 10.201)]);
		expect(a?.timestamp).toBeCloseTo(Math.floor(5.201 * 30) / 30, 6);
		expect(b?.timestamp).toBeCloseTo(Math.floor(10.201 * 30) / 30, 6);
	});

	test("deux demandes simultanées au même temps : la même image, une seule recherche", async () => {
		const { sink, compte } = fauxDecodeur({ ips: 30, duree: 20 });
		const cache = cacheAvec(sink);
		const [a, b] = await Promise.all([imageVoie(cache, 3.001), imageVoie(cache, 3.001)]);
		expect(a?.timestamp).toBeCloseTo(3, 6);
		expect(b).toBe(a);
		expect(compte.recherches).toBe(1);
	});

	test("vider une vidéo ferme aussi ses voies", () => {
		const cache = cacheAvec(fauxDecodeur({ ips: 30, duree: 2 }).sink);
		// biome-ignore lint/suspicious/noExplicitAny: injection
		const sinks = (cache as any).sinks as Map<string, unknown>;
		sinks.set("m#A@max", { ...decodeurInjecte(), sink: {} });
		sinks.set("m#A@360", { ...decodeurInjecte(), sink: {} });
		sinks.set("mx@max", { ...decodeurInjecte(), sink: {} });
		cache.clearVideo({ mediaId: "m" });
		expect([...sinks.keys()]).toEqual(["mx@max"]);
	});
});

describe("clés des décodeurs", () => {
	test("clé, média et taille", async () => {
		const { cleDecodeur, mediaDeCle, coteDeCle } = await import("../optimisation/voies");
		expect(cleDecodeur("m", null)).toBe("m@max");
		expect(cleDecodeur("m", 540, "A")).toBe("m#A@540");
		expect(mediaDeCle("m#A@540")).toBe("m");
		expect(mediaDeCle("m@max")).toBe("m");
		expect(coteDeCle("m#A@540")).toBe("540");
	});

	test("au-delà du plafond, la voie la moins récemment servie est fermée (jamais la voie principale)", async () => {
		const { voiesAFermer } = await import("../optimisation/voies");
		const usages = new Map<string, { image: number; ordre: number }>([
			["m@max", { image: 1, ordre: 1 }],
			["m#A@max", { image: 1, ordre: 2 }],
			["m#B@max", { image: 1, ordre: 5 }],
			["n#C@max", { image: 1, ordre: 3 }],
		]);
		expect(voiesAFermer(usages, 10, 2)).toEqual(["m#A@max"]);
		expect(voiesAFermer(usages, 10, 3)).toEqual([]);
	});

	test("plafond souple (N3) : une voie servie pour l'image en cours ou la précédente n'est jamais fermée", async () => {
		const { voiesAFermer } = await import("../optimisation/voies");
		const usages = new Map<string, { image: number; ordre: number }>([
			["m#A@max", { image: 7, ordre: 1 }],
			["m#B@max", { image: 8, ordre: 2 }],
			["m#C@max", { image: 8, ordre: 3 }],
			["m#D@max", { image: 5, ordre: 4 }],
		]);
		// Image 8 : A (image 7) et B, C servent encore ; seule D, plus servie, part.
		expect(voiesAFermer(usages, 8, 1)).toEqual(["m#D@max"]);
		// Image 9 : A n'a plus servi depuis deux images, elle part aussi.
		expect(voiesAFermer(usages, 9, 1)).toEqual(["m#A@max", "m#D@max"]);
	});
});

describe("voie d'un clip", () => {
	test("transition : sa voie ; superposition : celle de la piste ; sinon la principale", async () => {
		const { voieDuClip } = await import("../optimisation/voies");
		expect(voieDuClip({ elementId: "a", trackId: "p", aUneTransition: true, pistePrincipale: true })).toBe("a");
		expect(voieDuClip({ elementId: "a", trackId: "p", aUneTransition: false, pistePrincipale: true })).toBeUndefined();
		expect(voieDuClip({ elementId: "a", trackId: "s", aUneTransition: false, pistePrincipale: false })).toBe("piste-s");
	});
});

describe("cache vidéo : plafond des voies (N3)", () => {
	const voies = ["A", "B", "C", "D", "E", "F", "G"];
	function cacheAVoies() {
		const cache = cacheAvec(fauxDecodeur({ ips: 30, duree: 20 }).sink);
		// biome-ignore lint/suspicious/noExplicitAny: injection des faux décodeurs
		const sinks = (cache as any).sinks as Map<string, unknown>;
		for (const v of voies) sinks.set(`m#${v}@max`, { ...decodeurInjecte(), sink: fauxDecodeur({ ips: 30, duree: 20 }).sink });
		return { cache, sinks };
	}
	test("7 voies servies à chaque image (plafond 6) : aucune fermée, chacune reçoit son image", async () => {
		const { cache, sinks } = cacheAVoies();
		for (let i = 0; i < 4; i++) {
			cache.debutImage();
			const t = 2 + i / 30 + 0.001;
			const images = await Promise.all(voies.map((v) => imageVoie(cache, t, v)));
			for (const im of images) expect(im?.timestamp).toBeCloseTo(Math.floor(t * 30) / 30, 6);
		}
		expect(voies.every((v) => sinks.has(`m#${v}@max`))).toBe(true);
	});
	test("une voie qui ne sert plus depuis deux images est fermée au-delà du plafond", async () => {
		const { cache, sinks } = cacheAVoies();
		cache.debutImage();
		await Promise.all(voies.map((v) => imageVoie(cache, 2.001, v)));
		for (let i = 1; i <= 2; i++) {
			cache.debutImage();
			await Promise.all(voies.slice(0, 6).map((v) => imageVoie(cache, 2.001 + i / 30, v)));
		}
		expect(sinks.has("m#G@max")).toBe(false);
		expect(voies.slice(0, 6).every((v) => sinks.has(`m#${v}@max`))).toBe(true);
	});
	test("voie fermée puis redemandée pendant son ouverture : un seul décodeur gardé, l'autre jeté (M-c)", async () => {
		_reinitialiser();
		ecrireChoix("max");
		const cache = new VideoCache();
		const ouvertures: ((v: unknown) => void)[] = [];
		const jetes: number[] = [];
		// biome-ignore lint/suspicious/noExplicitAny: injection de l'ouverture du décodeur
		(cache as any).ouvrirDecodeur = () =>
			new Promise((r) => {
				ouvertures.push(r);
			});
		const premiere = imageVoie(cache, 1, "A");
		await Promise.resolve();
		cache.clearVideo({ mediaId: "m" });
		const seconde = imageVoie(cache, 1, "A");
		await Promise.resolve();
		expect(ouvertures.length).toBe(2);
		const sinkA = fauxDecodeur({ ips: 30, duree: 2 }).sink;
		ouvertures[0]({ input: { dispose: () => jetes.push(1) }, sink: sinkA });
		await new Promise((r) => setTimeout(r, 0));
		ouvertures[1]({ input: { dispose: () => jetes.push(2) }, sink: fauxDecodeur({ ips: 30, duree: 2 }).sink });
		await Promise.all([premiere, seconde]);
		// biome-ignore lint/suspicious/noExplicitAny: lecture de l'état interne
		expect((cache as any).sinks.get("m#A@max")?.sink).toBe(sinkA);
		expect(jetes).toEqual([2]);
	});

	test("une voie fermée pendant l'ouverture de son décodeur n'est pas rangée (N3)", async () => {
		_reinitialiser();
		ecrireChoix("max");
		const cache = new VideoCache();
		let ouvrir: (v: unknown) => void = () => {};
		let jetes = 0;
		// biome-ignore lint/suspicious/noExplicitAny: injection de l'ouverture du décodeur
		(cache as any).ouvrirDecodeur = () =>
			new Promise((r) => {
				ouvrir = r;
			});
		const demande = imageVoie(cache, 1, "A");
		await Promise.resolve();
		cache.clearVideo({ mediaId: "m" });
		ouvrir({ input: { dispose: () => jetes++ }, sink: fauxDecodeur({ ips: 30, duree: 2 }).sink });
		expect(await demande).toBeNull();
		// biome-ignore lint/suspicious/noExplicitAny: lecture de l'état interne
		expect((cache as any).sinks.has("m#A@max")).toBe(false);
		expect(jetes).toBe(1);
	});
});
