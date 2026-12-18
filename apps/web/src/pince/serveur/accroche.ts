/**
 * Accroches de la sauvegarde serveur dans le stockage d'OpenCut (`StorageService.saveProject`
 * et `deleteProject`). Module léger, sans dépendance : l'envoi se charge à la demande.
 *
 * En mode local, les envois et suppressions serveur sont ignores.
 */
import type { SerializedProject } from "@/services/storage/types";
import { appMode } from "@/env/mode";

const supprimes = new Set<string>();
const ecouteurs = new Set<() => void>();

const navigateur = () => typeof window !== "undefined" && typeof fetch === "function";

/** Après chaque sauvegarde locale réussie : programme l'envoi au serveur. */
export function apresSauvegardeProjet(projet: SerializedProject): void {
	// Mode local : pas de serveur pince, aucun envoi.
	if (!navigateur() || supprimes.has(projet.metadata.id) || appMode() !== "server") return;
	void import("./envoi")
		.then((m) => m.programmerEnvoi(projet))
		.catch((e) => console.warn("[pince] envoi du montage non programmé", e));
}

/** Après la suppression locale d'un montage : marqué supprimé sur le serveur aussi. */
export function apresSuppressionProjet(id: string): Promise<void> {
	if (!navigateur()) return Promise.resolve();
	supprimes.add(id);
	try {
		for (const cle of ["pince-serveur", "pince-medias", "pince-liens", "pince-manquants"]) localStorage.removeItem(`${cle}:${id}`);
	} catch {
		/* rien */
	}
	// Mode local : on garde juste les cles localStorage nettoyees, pas d'appel serveur.
	if (appMode() !== "server") {
		for (const f of ecouteurs) f();
		return Promise.resolve();
	}
	return fetch(`/api/montages/projets/${encodeURIComponent(id)}`, {
		method: "DELETE",
		credentials: "same-origin",
	})
		.then((r) => {
			if (!r.ok && r.status !== 404) console.warn(`[pince] suppression sur le serveur : ${r.status}`);
		})
		.catch((e) => console.warn("[pince] suppression sur le serveur impossible", e))
		.finally(() => {
			for (const f of ecouteurs) f();
		});
}

export function estSupprime(id: string): boolean {
	return supprimes.has(id);
}

export function supprimesDeLaSession(): ReadonlySet<string> {
	return supprimes;
}

/** Prévenu après chaque suppression envoyée au serveur ; rend la fonction de retrait. */
export function ecouterSuppressions(f: () => void): () => void {
	ecouteurs.add(f);
	return () => {
		ecouteurs.delete(f);
	};
}
