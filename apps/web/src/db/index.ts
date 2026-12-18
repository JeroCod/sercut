import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { webEnv } from "@/env/web";

let _db: ReturnType<typeof drizzle> | null = null;

function getDb() {
	if (!webEnv.DATABASE_URL) throw new Error("DATABASE_URL manquante -- demarrez en APP_MODE=server");
	if (!_db) {
		const client = postgres(webEnv.DATABASE_URL);
		_db = drizzle(client, { schema });
	}

	return _db;
}

// Proxy paresseux : getDb() n'est appelé qu'au premier accès à une propriete.
// En mode local, le module peut etre charge sans que la DB soit initialisee.
export const db = new Proxy({} as ReturnType<typeof drizzle>, {
	get(_target, prop) {
		return Reflect.get(getDb(), prop);
	},
});

export * from "./schema";
