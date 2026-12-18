/**
 * Mode d'exécution de l'application.
 *
 * "local"  (défaut) : l'app tourne sans base de données ni services tiers.
 * "server"           : l'app exige DATABASE_URL, BETTER_AUTH_SECRET, etc.
 *
 * La variable APP_MODE est lue à chaque appel (pas au chargement du module)
 * pour permettre les tests unitaires sans redémarrage.
 */
export type AppMode = "local" | "server";

export function appMode(): AppMode {
	// NEXT_PUBLIC_APP_MODE est inliné au build par next.config.ts → accessible côté client.
	// APP_MODE reste la référence côté serveur Node.js (SSR, API routes).
	// Priorité : NEXT_PUBLIC_APP_MODE > APP_MODE > "local".
	const val =
		process.env["NEXT_PUBLIC_APP_MODE"] ??
		process.env["APP_MODE"] ??
		"local";
	return val === "server" ? "server" : "local";
}
