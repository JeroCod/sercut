import { describe, expect, test } from "bun:test";
import { largeurMaxPx } from "../barre/cadre-panneau";

describe("largeurMaxPx", () => {
	test("petit = 420 px", () => {
		expect(largeurMaxPx("petit")).toBe(420);
	});

	test("moyen = 560 px", () => {
		expect(largeurMaxPx("moyen")).toBe(560);
	});

	test("grand = 720 px", () => {
		expect(largeurMaxPx("grand")).toBe(720);
	});

	test("valeur inconnue/undefined retombe sur 560 (moyen)", () => {
		// La fonction est totale : toute valeur hors union retombe sur moyen.
		expect(largeurMaxPx(undefined as never)).toBe(560);
		expect(largeurMaxPx("" as never)).toBe(560);
	});
});
