import { beforeEach, describe, expect, test } from "bun:test";
import { _reinitialiser, apercuAJour, apercuPret, noterApercu, noterRendu } from "../optimisation/compositeur";

const apercu = {};
const exporteur = {};
const scene = {};
const etat = (exportEnCours = false) => ({
	moteur: apercu,
	image: 60,
	derniereImage: 60,
	scene,
	derniereScene: scene,
	exportEnCours,
});

describe("aperçu après un export (P1)", () => {
	beforeEach(() => _reinitialiser());

	test("l'aperçu a dessiné en dernier, même image, même scène : rien à refaire", () => {
		noterRendu(apercu);
		expect(apercuAJour(etat())).toBe(true);
	});

	test("un export a dessiné dans le compositeur depuis : l'aperçu redessine sa tête", () => {
		noterRendu(apercu);
		noterRendu(exporteur);
		expect(apercuAJour(etat())).toBe(false);
	});

	test("pendant l'export, l'aperçu ne reprend pas la toile", () => {
		noterRendu(exporteur);
		expect(apercuAJour(etat(true))).toBe(true);
	});

	test("tête déplacée : l'aperçu redessine", () => {
		noterRendu(apercu);
		expect(apercuAJour({ ...etat(), image: 61 })).toBe(false);
	});
});

describe("aperçu prêt (parcours : attendre l'image au lieu d'un délai fixe)", () => {
	beforeEach(() => _reinitialiser());

	test("rien de dessiné : pas prêt", () => {
		expect(apercuPret(0)).toBe(false);
	});

	test("rendu en cours puis fini pour l'image demandée", () => {
		noterApercu(42, true);
		expect(apercuPret(42)).toBe(false);
		noterApercu(42, false);
		expect(apercuPret(42)).toBe(true);
	});

	test("fini pour une autre image : pas prêt", () => {
		noterApercu(41, true);
		noterApercu(41, false);
		expect(apercuPret(42)).toBe(false);
	});

	test("un rendu plus ancien qui finit après le début d'un nouveau ne compte pas", () => {
		noterApercu(10, true);
		noterApercu(42, true);
		noterApercu(10, false);
		expect(apercuPret(42)).toBe(false);
		noterApercu(42, false);
		expect(apercuPret(42)).toBe(true);
	});
});
