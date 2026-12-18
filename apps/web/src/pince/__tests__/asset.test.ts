import { describe, expect, test } from "bun:test";

describe("asset", () => {
	test("préfixe un chemin public par le basePath", async () => {
		process.env.NEXT_PUBLIC_BASE_PATH = "/montage";
		const { asset } = await import(`../asset?prefixe=${Date.now()}`);
		expect(asset("/fonts/a.json")).toBe("/montage/fonts/a.json");
	});

	test("refuse un chemin relatif", async () => {
		const { asset } = await import("../asset");
		expect(() => asset("fonts/a.json")).toThrow();
	});
});
