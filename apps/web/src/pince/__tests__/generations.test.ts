import { describe, expect, test } from "bun:test";
import {
	type Generation,
	nomFichier,
	nomModeleCourt,
	nomOfficielCourt,
	messageGalerieVide,
	passeFiltre,
	typeOpenCut,
	utilisable,
} from "../api/generations";
import { lier, mediaLie } from "../bridge/links";

const gen = (o: Partial<Generation> = {}): Generation => ({
	id: 7,
	sorte: "video",
	modele: "google/veo-3.1-lite",
	prompt: "une gare sous la pluie, la nuit",
	reglages: {},
	media_id: 70,
	etat: "faite",
	message: null,
	...o,
});

describe("utilisable", () => {
	test("terminée avec fichier : oui", () => expect(utilisable(gen())).toBe(true));
	test("échec : non", () => expect(utilisable(gen({ etat: "echec", media_id: null }))).toBe(false));
	test("en attente : non", () => expect(utilisable(gen({ etat: "attente", media_id: null }))).toBe(false));
	test("faite sans fichier : non", () => expect(utilisable(gen({ media_id: null }))).toBe(false));
	test("sous-titres : non", () => expect(utilisable(gen({ sorte: "transcription" }))).toBe(false));
});

describe("types et filtres", () => {
	test("voix et musique sont des sons", () => {
		expect(typeOpenCut("voix")).toBe("audio");
		expect(typeOpenCut("musique")).toBe("audio");
		expect(typeOpenCut("image")).toBe("image");
		expect(typeOpenCut("transcription")).toBeNull();
	});
	test("filtres", () => {
		expect(passeFiltre(gen({ sorte: "musique" }), "son")).toBe(true);
		expect(passeFiltre(gen({ sorte: "image" }), "video")).toBe(false);
		expect(passeFiltre(gen({ sorte: "transcription" }), "tout")).toBe(false);
	});
	test("noms", () => {
		expect(nomFichier(gen())).toBe("n7 une gare sous la pluie, la.mp4");
		expect(nomFichier(gen({ prompt: "a/b:c", sorte: "image" }))).toBe("n7 a b c.png");
		expect(nomModeleCourt("x-ai/grok-imagine-video-1.5-lite")).toBe("Grok Imagine Video 1.5 Lite");
		expect(nomOfficielCourt("SpaceXSI: Grok Imagine Video 1.5 Lite")).toBe("Grok Imagine Video 1.5 Lite");
		expect(nomOfficielCourt("Google: Nano Banana 2 Lite (Gemini 3.1 Flash Lite Image)")).toBe("Nano Banana 2 Lite");
	});
});

describe("message de galerie vide", () => {
	test("liste visible non vide : rien", () => {
		expect(messageGalerieVide({ total: 3, suite: true, visibles: 2 })).toBeNull();
		expect(messageGalerieVide({ total: 0, suite: false, visibles: 1 })).toBeNull();
	});
	test("vraiment aucune création et plus de page : « vide »", () => {
		expect(messageGalerieVide({ total: 0, suite: false, visibles: 0 })).toBe("vide");
	});
	test("filtre vide mais des créations existent : « filtre »", () => {
		expect(messageGalerieVide({ total: 5, suite: false, visibles: 0 })).toBe("filtre");
	});
	test("filtre vide mais d'autres pages à charger : « filtre » (pas « vide »)", () => {
		// Cas « Sons » sur une première page sans son : ne pas mentir avec « Aucune création ».
		expect(messageGalerieVide({ total: 0, suite: true, visibles: 0 })).toBe("filtre");
		expect(messageGalerieVide({ total: 4, suite: true, visibles: 0 })).toBe("filtre");
	});
});

describe("liens création -> média", () => {
	const memoire = () => {
		const d = new Map<string, string>();
		return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v) };
	};
	test("pose puis relit", () => {
		const s = memoire();
		lier({ stockage: s, projetId: "p", generationId: 7, mediaId: "m1" });
		expect(mediaLie({ stockage: s, projetId: "p", generationId: 7, mediasExistants: new Set(["m1"]) })).toBe("m1");
	});
	test("média disparu du projet : ignoré", () => {
		const s = memoire();
		lier({ stockage: s, projetId: "p", generationId: 7, mediaId: "m1" });
		expect(mediaLie({ stockage: s, projetId: "p", generationId: 7, mediasExistants: new Set() })).toBeNull();
	});
	test("autre projet : rien", () => {
		const s = memoire();
		lier({ stockage: s, projetId: "p", generationId: 7, mediaId: "m1" });
		expect(mediaLie({ stockage: s, projetId: "q", generationId: 7, mediasExistants: new Set(["m1"]) })).toBeNull();
	});
	test("stockage illisible : rien, sans erreur", () => {
		const s = { getItem: () => "{pas du json", setItem: () => {} };
		expect(mediaLie({ stockage: s, projetId: "p", generationId: 7, mediasExistants: new Set(["m1"]) })).toBeNull();
	});
});

import { lireErreur, urlExport } from "../bridge/export";

describe("export vers pince", () => {
	test("URL encodée", () => {
		expect(urlExport({ projet: "Voyage à Tokyo", nom: "V1 & fin" })).toBe(
			"/api/montages/exports?projet=Voyage+%C3%A0+Tokyo&nom=V1+%26+fin",
		);
	});
	test("erreur du studio remontée telle quelle", () => {
		expect(lireErreur(400, '{"erreur": "un export de montage est une vidéo"}')).toBe("un export de montage est une vidéo");
		expect(lireErreur(502, "<html>")).toBe("le studio a répondu 502");
		expect(lireErreur(0, "")).toBe("studio injoignable (réseau ou VPN coupé)");
	});
});
