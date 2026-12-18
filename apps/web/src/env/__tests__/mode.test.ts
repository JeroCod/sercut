import { describe, expect, test, afterEach } from "bun:test";
import { appMode } from "../mode";

describe("appMode", () => {
	const originaleAppMode = process.env["APP_MODE"];
	const originalePublicAppMode = process.env["NEXT_PUBLIC_APP_MODE"];

	afterEach(() => {
		// Restaurer les deux variables après chaque test
		if (originaleAppMode === undefined) {
			delete process.env["APP_MODE"];
		} else {
			process.env["APP_MODE"] = originaleAppMode;
		}
		if (originalePublicAppMode === undefined) {
			delete process.env["NEXT_PUBLIC_APP_MODE"];
		} else {
			process.env["NEXT_PUBLIC_APP_MODE"] = originalePublicAppMode;
		}
	});

	// --- Cas hérités (APP_MODE seul) ---

	test("APP_MODE absent -> 'local' par défaut", () => {
		delete process.env["APP_MODE"];
		delete process.env["NEXT_PUBLIC_APP_MODE"];
		expect(appMode()).toBe("local");
	});

	test("APP_MODE=local -> 'local'", () => {
		delete process.env["NEXT_PUBLIC_APP_MODE"];
		process.env["APP_MODE"] = "local";
		expect(appMode()).toBe("local");
	});

	test("APP_MODE=server -> 'server'", () => {
		delete process.env["NEXT_PUBLIC_APP_MODE"];
		process.env["APP_MODE"] = "server";
		expect(appMode()).toBe("server");
	});

	test("APP_MODE=inconnu -> 'local' (valeur inconnue traitée comme local)", () => {
		delete process.env["NEXT_PUBLIC_APP_MODE"];
		process.env["APP_MODE"] = "inconnu";
		expect(appMode()).toBe("local");
	});

	// --- Cas NEXT_PUBLIC_APP_MODE (variable inlinée côté client par next.config.ts) ---

	test("NEXT_PUBLIC_APP_MODE=server -> 'server' (accès client)", () => {
		delete process.env["APP_MODE"];
		process.env["NEXT_PUBLIC_APP_MODE"] = "server";
		expect(appMode()).toBe("server");
	});

	test("NEXT_PUBLIC_APP_MODE=local -> 'local'", () => {
		delete process.env["APP_MODE"];
		process.env["NEXT_PUBLIC_APP_MODE"] = "local";
		expect(appMode()).toBe("local");
	});

	test("NEXT_PUBLIC_APP_MODE=inconnu -> 'local'", () => {
		delete process.env["APP_MODE"];
		process.env["NEXT_PUBLIC_APP_MODE"] = "inconnu";
		expect(appMode()).toBe("local");
	});

	// --- Priorité : NEXT_PUBLIC_APP_MODE > APP_MODE ---

	test("NEXT_PUBLIC_APP_MODE=server prend la priorité sur APP_MODE=local", () => {
		process.env["NEXT_PUBLIC_APP_MODE"] = "server";
		process.env["APP_MODE"] = "local";
		expect(appMode()).toBe("server");
	});

	test("NEXT_PUBLIC_APP_MODE=local prend la priorité sur APP_MODE=server", () => {
		process.env["NEXT_PUBLIC_APP_MODE"] = "local";
		process.env["APP_MODE"] = "server";
		expect(appMode()).toBe("local");
	});
});
