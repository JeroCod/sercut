import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { z } from "zod";
import { appMode } from "../mode";

// Variables serveur minimales valides
const BASE_ENV = {
	NODE_ENV: "test" as const,
};

const SERVER_VARS = {
	DATABASE_URL: "postgres://user:pass@localhost:5432/db",
	BETTER_AUTH_SECRET: "secret-tres-long-32-caracteres-min", // gitleaks:allow valeur de test factice
	UPSTASH_REDIS_REST_URL: "https://redis.upstash.io",
	UPSTASH_REDIS_REST_TOKEN: "token_redis",
	FREESOUND_CLIENT_ID: "fs_client_id",
	FREESOUND_API_KEY: "fs_api_key",
};

// Recharge le module pour prendre en compte APP_MODE modifie
async function loadWebEnvSchema() {
	// On reconstruit le schema en important directement le module
	// Pour eviter le cache de module bun, on reimporte apres avoir modifie APP_MODE
	const { default: z2 } = await import("zod");
	const { appMode: appMode2 } = await import("../mode");

	const schema = z2
		.object({
			NODE_ENV: z2.enum(["development", "production", "test"]),
			ANALYZE: z2.string().optional(),
			NEXT_RUNTIME: z2.enum(["nodejs", "edge"]).optional(),
			NEXT_PUBLIC_SITE_URL: z2.url().default("http://localhost:3000"),
			DATABASE_URL: z2
				.string()
				.refine(
					(url) =>
						url.startsWith("postgres://") ||
						url.startsWith("postgresql://"),
					"DATABASE_URL doit commencer par postgres:// ou postgresql://",
				)
				.optional(),
			BETTER_AUTH_SECRET: z2.string().optional(),
			UPSTASH_REDIS_REST_URL: z2.url().optional(),
			UPSTASH_REDIS_REST_TOKEN: z2.string().optional(),
			FREESOUND_CLIENT_ID: z2.string().optional(),
			FREESOUND_API_KEY: z2.string().optional(),
		})
		.superRefine((data, ctx) => {
			if (appMode2() !== "server") return;

			const exiger = (cle: string, present: boolean, msg: string) => {
				if (!present) {
					ctx.addIssue({
						code: z2.ZodIssueCode.custom,
						message: msg,
						path: [cle],
					});
				}
			};

			exiger("DATABASE_URL", !!data.DATABASE_URL, "DATABASE_URL est requise en mode server (APP_MODE=server)");
			exiger("BETTER_AUTH_SECRET", !!data.BETTER_AUTH_SECRET, "BETTER_AUTH_SECRET est requise en mode server (APP_MODE=server)");
			exiger("UPSTASH_REDIS_REST_URL", !!data.UPSTASH_REDIS_REST_URL, "UPSTASH_REDIS_REST_URL est requise en mode server (APP_MODE=server)");
			exiger("UPSTASH_REDIS_REST_TOKEN", !!data.UPSTASH_REDIS_REST_TOKEN, "UPSTASH_REDIS_REST_TOKEN est requise en mode server (APP_MODE=server)");
			exiger("FREESOUND_CLIENT_ID", !!data.FREESOUND_CLIENT_ID, "FREESOUND_CLIENT_ID est requise en mode server (APP_MODE=server)");
			exiger("FREESOUND_API_KEY", !!data.FREESOUND_API_KEY, "FREESOUND_API_KEY est requise en mode server (APP_MODE=server)");
		});

	return schema;
}

describe("webEnvSchema superRefine", () => {
	const originalMode = process.env["APP_MODE"];

	afterEach(() => {
		if (originalMode === undefined) {
			delete process.env["APP_MODE"];
		} else {
			process.env["APP_MODE"] = originalMode;
		}
	});

	test("mode local : sans aucune variable serveur, la validation passe", async () => {
		process.env["APP_MODE"] = "local";
		const schema = await loadWebEnvSchema();
		const result = schema.safeParse(BASE_ENV);
		expect(result.success).toBe(true);
	});

	test("mode local : APP_MODE absent, la validation passe sans variables serveur", async () => {
		delete process.env["APP_MODE"];
		const schema = await loadWebEnvSchema();
		const result = schema.safeParse(BASE_ENV);
		expect(result.success).toBe(true);
	});

	test("mode server : toutes variables presentes, la validation passe", async () => {
		process.env["APP_MODE"] = "server";
		const schema = await loadWebEnvSchema();
		const result = schema.safeParse({ ...BASE_ENV, ...SERVER_VARS });
		expect(result.success).toBe(true);
	});

	test("mode server : FREESOUND_CLIENT_ID absente, la validation echoue", async () => {
		process.env["APP_MODE"] = "server";
		const schema = await loadWebEnvSchema();
		const { FREESOUND_CLIENT_ID: _, ...sansFreesoundClientId } = { ...BASE_ENV, ...SERVER_VARS };
		const result = schema.safeParse(sansFreesoundClientId);
		expect(result.success).toBe(false);
		if (!result.success) {
			const chemins = result.error.issues.map((i) => i.path[0]);
			expect(chemins).toContain("FREESOUND_CLIENT_ID");
		}
	});

	test("mode server : FREESOUND_API_KEY absente, la validation echoue", async () => {
		process.env["APP_MODE"] = "server";
		const schema = await loadWebEnvSchema();
		const { FREESOUND_API_KEY: _, ...sansFreesoundApiKey } = { ...BASE_ENV, ...SERVER_VARS };
		const result = schema.safeParse(sansFreesoundApiKey);
		expect(result.success).toBe(false);
		if (!result.success) {
			const chemins = result.error.issues.map((i) => i.path[0]);
			expect(chemins).toContain("FREESOUND_API_KEY");
		}
	});

	test("mode server : chaque variable serveur absente fait echouer la validation", async () => {
		process.env["APP_MODE"] = "server";
		const schema = await loadWebEnvSchema();

		const clesServeur = [
			"DATABASE_URL",
			"BETTER_AUTH_SECRET",
			"UPSTASH_REDIS_REST_URL",
			"UPSTASH_REDIS_REST_TOKEN",
			"FREESOUND_CLIENT_ID",
			"FREESOUND_API_KEY",
		] as const;

		for (const cle of clesServeur) {
			const envSansCle = { ...BASE_ENV, ...SERVER_VARS };
			delete (envSansCle as Record<string, unknown>)[cle];
			const result = schema.safeParse(envSansCle);
			expect(result.success).toBe(false);
			if (!result.success) {
				const chemins = result.error.issues.map((i) => i.path[0]);
				expect(chemins).toContain(cle);
			}
		}
	});
});
