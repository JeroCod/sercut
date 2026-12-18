import { appMode } from "@/env/mode";

// En mode local, le rate-limit est desactive : toutes les requetes sont acceptees.
// Redis n'est initialise qu'en mode server.
let _baseRateLimit: import("@upstash/ratelimit").Ratelimit | null = null;

function getRateLimit() {
	if (appMode() !== "server") return null;

	if (!_baseRateLimit) {
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const { Ratelimit } = require("@upstash/ratelimit") as typeof import("@upstash/ratelimit");
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const { Redis } = require("@upstash/redis") as typeof import("@upstash/redis");
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const { webEnv } = require("@/env/web") as typeof import("@/env/web");

		const redis = new Redis({
			url: webEnv.UPSTASH_REDIS_REST_URL,
			token: webEnv.UPSTASH_REDIS_REST_TOKEN,
		});

		_baseRateLimit = new Ratelimit({
			redis,
			limiter: Ratelimit.slidingWindow(100, "1 m"),
			analytics: true,
			prefix: "rate-limit",
		});
	}

	return _baseRateLimit;
}

export async function checkRateLimit({ request }: { request: Request }) {
	const rl = getRateLimit();
	if (!rl) {
		// Mode local : pas de limite
		return { success: true, limited: false };
	}
	const ip = request.headers.get("x-forwarded-for") ?? "anonymous";
	const { success } = await rl.limit(ip);
	return { success, limited: !success };
}
