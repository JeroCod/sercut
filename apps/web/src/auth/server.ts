import { appMode } from "@/env/mode";

// En mode local, ce module ne s'initialise pas : aucune connexion DB ni Redis.
// auth est null en local et ne doit etre utilise que depuis les routes API
// qui verifient le mode avant tout acces.
function creerAuth() {
	if (appMode() !== "server") return null;

	// Imports dynamiques synchrones : charge betterAuth, Redis et db uniquement
	// quand on est reellement en mode server (pas au demarrage local).
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { betterAuth } = require("better-auth") as typeof import("better-auth");
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { drizzleAdapter } = require("better-auth/adapters/drizzle") as typeof import("better-auth/adapters/drizzle");
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { Redis } = require("@upstash/redis") as typeof import("@upstash/redis");
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { db } = require("@/db") as typeof import("@/db");
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { webEnv } = require("@/env/web") as typeof import("@/env/web");

	const redis = new Redis({
		url: webEnv.UPSTASH_REDIS_REST_URL,
		token: webEnv.UPSTASH_REDIS_REST_TOKEN,
	});

	return betterAuth({
		database: drizzleAdapter(db, {
			provider: "pg",
			usePlural: true,
		}),
		secret: webEnv.BETTER_AUTH_SECRET,
		user: {
			deleteUser: {
				enabled: true,
			},
		},
		emailAndPassword: {
			enabled: true,
		},
		rateLimit: {
			storage: "secondary-storage",
			customStorage: {
				get: async (key: string) => {
					// eslint-disable-next-line @typescript-eslint/no-explicit-any
					const value = await redis.get(key) as any;
					return value;
				},
				set: async (key: string, value: unknown) => {
					await redis.set(key, value);
				},
			},
		},
		baseURL: webEnv.NEXT_PUBLIC_SITE_URL,
		appName: "OpenCut",
		trustedOrigins: [webEnv.NEXT_PUBLIC_SITE_URL],
	});
}

export const auth = creerAuth();

export type Auth = NonNullable<typeof auth>;
