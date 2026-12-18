/**
 * Aides de vérification des parcours Playwright (`__e2e__/*.cjs`), sur `window.__pinceEssai*` :
 * - `transitions/essai-export.ts` : rendu d'une image par le chemin de l'export, jonctions,
 *   tête de lecture ;
 * - `animations/essai.ts` : éléments et animations, temps de la tête ;
 * - `filtres/essai.ts` : réglages, lecture, chronos de rendu ;
 * - `son/essai.ts` : tous les clips (pistes audio comprises) avec leurs paramètres, sélection.
 * Jamais exposées en temps normal : chargées à la demande seulement si le parcours a posé le
 * drapeau `localStorage["pince-essais"] = "1"` avant le chargement de la page.
 */
export const DRAPEAU_ESSAIS = "pince-essais";

export function essaisDemandes(stockage: Pick<Storage, "getItem"> | undefined): boolean {
	try {
		return stockage?.getItem(DRAPEAU_ESSAIS) === "1";
	} catch {
		return false;
	}
}

export function chargerEssaisSiDemandes(): void {
	if (typeof window === "undefined" || !essaisDemandes(window.localStorage)) return;
	void Promise.all([import("./transitions/essai-export"), import("./animations/essai"), import("./filtres/essai"), import("./son/essai")]).catch(
		(e) => console.warn("[pince] aides d'essai non chargées", e),
	);
}
