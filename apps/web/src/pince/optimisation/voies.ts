/**
 * Voies du cache vidéo.
 *
 * Un décodeur ne suit qu'un seul fil de lecture. Deux clips de la même vidéo lus au même
 * instant à deux temps différents (transition entre deux morceaux d'une même vidéo, même
 * vidéo sur deux pistes) se volaient le décodeur : l'un recevait l'image de l'autre, et les
 * toiles recyclées par 3 pouvaient changer d'image avant d'être dessinées. Chaque fil a donc
 * sa voie, donc son décodeur :
 * - un clip qui porte une transition : sa propre voie (l'identifiant du clip) ;
 * - un clip d'une piste de superposition : la voie de sa piste ;
 * - sinon la voie principale (sans nom) : les morceaux d'une même vidéo mis bout à bout se
 *   décodent d'un seul fil, sans recherche à la coupe.
 *
 * Clé : `<média>@<taille>` ou `<média>#<voie>@<taille>`, taille = grand côté ou `max`.
 */

/**
 * Nombre de décodeurs de voie gardés ouverts (la voie principale ne compte pas). Plafond
 * souple : une voie servie pour l'image en cours ou la précédente n'est jamais fermée.
 */
export const PLAFOND_VOIES = 6;

/** Dernier service d'un décodeur : image du rendu (`VideoCache.debutImage`) et ordre global. */
export interface Usage {
	image: number;
	ordre: number;
}

export function cleDecodeur(mediaId: string, cote: number | null, voie?: string): string {
	return `${mediaId}${voie ? `#${voie}` : ""}@${cote ?? "max"}`;
}

export function mediaDeCle(cle: string): string {
	const fin = cle.lastIndexOf("@");
	const base = fin >= 0 ? cle.slice(0, fin) : cle;
	const diese = base.indexOf("#");
	return diese >= 0 ? base.slice(0, diese) : base;
}

export function coteDeCle(cle: string): string {
	return cle.slice(cle.lastIndexOf("@") + 1);
}

export function estVoie(cle: string): boolean {
	return cle.slice(0, cle.lastIndexOf("@")).includes("#");
}

/**
 * Voies à fermer pour revenir sous le plafond : les moins récemment servies, parmi celles qui
 * n'ont servi ni pour l'image en cours ni pour la précédente (une voie de l'image précédente
 * sert sans doute encore, plus loin dans ce rendu : la fermer la ferait rouvrir aussitôt).
 * Au besoin le plafond est dépassé.
 */
export function voiesAFermer(
	usages: ReadonlyMap<string, Usage>,
	imageCourante: number,
	plafond = PLAFOND_VOIES,
): string[] {
	const voies = [...usages].filter(([cle]) => estVoie(cle)).sort((a, b) => a[1].ordre - b[1].ordre);
	const enTrop = Math.max(0, voies.length - plafond);
	return voies
		.filter(([, u]) => u.image < imageCourante - 1)
		.slice(0, enTrop)
		.map(([cle]) => cle)
		.sort();
}

/** Voie d'un clip vidéo dans la scène (voir l'en-tête). */
export function voieDuClip({
	elementId,
	trackId,
	aUneTransition,
	pistePrincipale,
}: {
	elementId: string;
	trackId: string;
	aUneTransition: boolean;
	pistePrincipale: boolean;
}): string | undefined {
	if (aUneTransition) return elementId;
	if (!pistePrincipale) return `piste-${trackId}`;
	return undefined;
}
