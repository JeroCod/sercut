/**
 * Appels au studio pince. Le montage est servi à la même adresse que le studio (sous
 * /montage) : les chemins /api/... et /media/... sont absolus, à la racine, de même origine.
 */
export class ErreurPince extends Error {
	constructor(
		message: string,
		readonly statut: number,
	) {
		super(message);
		this.name = "ErreurPince";
	}
}

/** Message d'erreur du studio (`{"erreur": "..."}`), sinon un message générique. */
export async function messageErreur(reponse: Response): Promise<string> {
	try {
		const d = await reponse.json();
		if (d && typeof d.erreur === "string") return d.erreur;
	} catch {
		/* corps non JSON */
	}
	return `le studio a répondu ${reponse.status}`;
}

/** Message d'une coupure réseau (WireGuard, studio redémarré) : jamais « Failed to fetch ». */
export const MESSAGE_RESEAU = "studio injoignable, connexion réseau perdue";

/**
 * `fetch` vers le studio : une erreur réseau (TypeError de `fetch`) devient
 * `ErreurPince(MESSAGE_RESEAU, 0)`. Un abandon (AbortError) passe tel quel.
 */
export async function appelStudio(chemin: string, init?: RequestInit): Promise<Response> {
	try {
		return await fetch(chemin, { ...init, credentials: "same-origin" });
	} catch (e) {
		if (e instanceof DOMException && e.name === "AbortError") throw e;
		throw new ErreurPince(MESSAGE_RESEAU, 0);
	}
}

/**
 * Vrai si l'on ne sait pas ce que le studio a fait de la demande (réseau coupé, erreur 5xx ou
 * inattendue) : la même intention doit être gardée pour une nouvelle tentative.
 */
export function reponseIncertaine(e: unknown): boolean {
	return !(e instanceof ErreurPince) || e.statut === 0 || e.statut >= 500;
}

export async function lireJson<T>(chemin: string, init?: RequestInit): Promise<T> {
	const r = await appelStudio(chemin, init);
	if (!r.ok) throw new ErreurPince(await messageErreur(r), r.status);
	return (await r.json()) as T;
}
