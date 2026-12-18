/**
 * Compteur des images réellement composées (appelé à chaque rendu du compositeur). Une
 * horloge unique relève le total chaque seconde et le donne à ses abonnés : le badge
 * « Rendu » et l'aperçu allégé, qui s'en sert pour descendre d'un palier si ça rame.
 */
export const CLE_COMPTEUR = "pince.compteurImages";
let images = 0;
/** Total depuis le chargement, jamais remis à zéro (mesures du parcours `filtres.cjs`). */
let total = 0;
let horloge: ReturnType<typeof setInterval> | null = null;
const abonnes = new Set<(imagesParSeconde: number) => void>();

export function compterImage(): void {
	images++;
	total++;
}

/** Nombre d'images composées depuis le chargement de la page. */
export function imagesComposees(): number {
	return total;
}

/** `f` reçoit chaque seconde le nombre d'images composées. Rend la fonction de désabonnement. */
export function abonnerCompteur(f: (imagesParSeconde: number) => void): () => void {
	abonnes.add(f);
	if (!horloge) {
		images = 0;
		horloge = setInterval(() => {
			const n = images;
			images = 0;
			for (const g of abonnes) g(n);
		}, 1000);
	}
	return () => {
		abonnes.delete(f);
		if (abonnes.size === 0 && horloge) {
			clearInterval(horloge);
			horloge = null;
		}
	};
}
