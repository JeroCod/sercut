import { z } from "zod";
import { appMode } from "./mode";

const webEnvSchema = z
	.object({
		// Node
		NODE_ENV: z.enum(["development", "production", "test"]),
		ANALYZE: z.string().optional(),
		NEXT_RUNTIME: z.enum(["nodejs", "edge"]).optional(),

		// Public
		NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),

		// Server — optionnelles en mode local, exigées en mode server
		DATABASE_URL: z
			.string()
			.refine(
				(url) =>
					url.startsWith("postgres://") ||
					url.startsWith("postgresql://"),
				"DATABASE_URL doit commencer par postgres:// ou postgresql://",
			)
			.optional(),

		BETTER_AUTH_SECRET: z.string().optional(),
		UPSTASH_REDIS_REST_URL: z.url().optional(),
		UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
		FREESOUND_CLIENT_ID: z.string().optional(),
		FREESOUND_API_KEY: z.string().optional(),
	})
	.superRefine((data, ctx) => {
		if (appMode() !== "server") return;

		// En mode server, toutes les variables serveur sont exigées
		if (!data.DATABASE_URL) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message:
					"DATABASE_URL est requise en mode server (APP_MODE=server)",
				path: ["DATABASE_URL"],
			});
		}
		if (!data.BETTER_AUTH_SECRET) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message:
					"BETTER_AUTH_SECRET est requise en mode server (APP_MODE=server)",
				path: ["BETTER_AUTH_SECRET"],
			});
		}
		if (!data.UPSTASH_REDIS_REST_URL) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message:
					"UPSTASH_REDIS_REST_URL est requise en mode server (APP_MODE=server)",
				path: ["UPSTASH_REDIS_REST_URL"],
			});
		}
		if (!data.UPSTASH_REDIS_REST_TOKEN) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message:
					"UPSTASH_REDIS_REST_TOKEN est requise en mode server (APP_MODE=server)",
				path: ["UPSTASH_REDIS_REST_TOKEN"],
			});
		}
		if (!data.FREESOUND_CLIENT_ID) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message:
					"FREESOUND_CLIENT_ID est requise en mode server (APP_MODE=server)",
				path: ["FREESOUND_CLIENT_ID"],
			});
		}
		if (!data.FREESOUND_API_KEY) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message:
					"FREESOUND_API_KEY est requise en mode server (APP_MODE=server)",
				path: ["FREESOUND_API_KEY"],
			});
		}
	});

export type WebEnv = z.infer<typeof webEnvSchema>;

export const webEnv = webEnvSchema.parse(process.env);
