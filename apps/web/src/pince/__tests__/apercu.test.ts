import { beforeEach, describe, expect, test } from "bun:test";
import {
	_reinitialiser,
	coteDecodage,
	debutExport,
	ecrireChoix,
	finExport,
	libelleEffectif,
	regleEcran,
	signalerSeconde,
} from "../optimisation/apercu";

beforeEach(() => _reinitialiser());

describe("aperçu allégé", () => {
	test("auto : le plus petit palier qui couvre l'aperçu à l'écran", () => {
		regleEcran(700);
		expect(coteDecodage()).toBe(960);
		regleEcran(1300);
		expect(coteDecodage()).toBe(1920);
		regleEcran(4000);
		expect(coteDecodage()).toBe(1920);
		regleEcran(500);
		expect(coteDecodage()).toBe(640);
		expect(libelleEffectif()).toBe("Auto · 360p");
	});

	test("auto : descend d'un palier après 2 s de lecture trop lente, pas au premier raté", () => {
		regleEcran(1300); // 1920
		signalerSeconde(10, 30);
		expect(coteDecodage()).toBe(1920);
		signalerSeconde(10, 30);
		expect(coteDecodage()).toBe(1280);
		signalerSeconde(29, 30); // remise à zéro
		signalerSeconde(10, 30);
		expect(coteDecodage()).toBe(1280);
		signalerSeconde(10, 30);
		expect(coteDecodage()).toBe(960);
		for (let i = 0; i < 10; i++) signalerSeconde(1, 30);
		expect(coteDecodage()).toBe(640); // jamais sous le plus petit palier
	});

	test("l'export décode toujours en pleine taille", () => {
		ecrireChoix("540");
		expect(coteDecodage()).toBe(960);
		debutExport();
		expect(coteDecodage()).toBeNull();
		finExport();
		expect(coteDecodage()).toBe(960);
	});

	test("un choix manuel ne bouge pas avec la lenteur, et remet l'auto à neuf", () => {
		ecrireChoix("720");
		for (let i = 0; i < 6; i++) signalerSeconde(1, 30);
		expect(coteDecodage()).toBe(1280);
		ecrireChoix("max");
		expect(coteDecodage()).toBeNull();
		ecrireChoix("auto");
		regleEcran(1300);
		expect(coteDecodage()).toBe(1920);
	});
});
