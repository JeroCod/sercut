/**
 * Propriétaire de l'image du compositeur.
 *
 * L'aperçu affiche directement la toile du compositeur wasm, qui est unique. L'export (et les
 * rendus d'essai) dessinent dans cette même toile avec leur propre moteur. L'aperçu, qui ne
 * redessine que si la tête ou la scène bougent, gardait alors la dernière image de l'export.
 * Chaque moteur note ici qu'il vient de dessiner ; l'aperçu redessine si ce n'est pas lui.
 */
let dernier: object | null = null;

export function noterRendu(moteur: object): void {
	dernier = moteur;
}

/** Vrai si l'image affichée par l'aperçu est encore la bonne (rien à redessiner). */
export function apercuAJour({
	moteur,
	image,
	derniereImage,
	scene,
	derniereScene,
	exportEnCours,
}: {
	moteur: object;
	image: number;
	derniereImage: number;
	scene: unknown;
	derniereScene: unknown;
	exportEnCours: boolean;
}): boolean {
	if (image !== derniereImage || scene !== derniereScene) return false;
	// Pendant un export, l'aperçu ne reprend pas la toile à chaque image : il attend la fin.
	return dernier === moteur || exportEnCours;
}

// Dernier rendu lancé par l'aperçu : son image et s'il est fini. Sert aux parcours
// (`__pinceEssaiApercuPret`) : attendre que l'image demandée soit vraiment dessinée, au lieu
// d'un délai fixe (une vidéo à une seule image clé met plusieurs secondes à se positionner).
let apercu: { image: number; enCours: boolean } | null = null;

/** Appelé par l'aperçu au début (`enCours`) et à la fin d'un rendu de l'image `image`. */
export function noterApercu(image: number, enCours: boolean): void {
	if (enCours) apercu = { image, enCours: true };
	else if (apercu && apercu.image === image) apercu.enCours = false;
}

/** Vrai si le dernier rendu lancé par l'aperçu est celui de l'image `image`, et fini. */
export function apercuPret(image: number): boolean {
	return apercu !== null && apercu.image === image && !apercu.enCours;
}

export function _reinitialiser(): void {
	dernier = null;
	apercu = null;
}
