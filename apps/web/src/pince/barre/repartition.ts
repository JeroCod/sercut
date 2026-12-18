/**
 * Fonction pure : decide quels outils de la barre rapide restent visibles
 * et lesquels passent dans le menu "Plus".
 *
 * Algorithme :
 * 1. Si la somme des largeurs tient dans largeurDisponible, tout est visible.
 * 2. Sinon, on reserve largeurPlus et on retire les outils les MOINS prioritaires
 *    un par un jusqu'a ce que la somme restante + largeurPlus tienne.
 * 3. A priorite egale, on retire celui dont l'index d'entree est le plus grand (le plus a droite).
 * 4. visibles conserve l'ordre d'entree ; supplementaires aussi.
 * 5. Un outil unique dont la largeur depasse largeurDisponible reste dans visibles
 *    (on ne cache jamais le dernier outil accessible).
 */

/** Description d'un outil pour le calcul de repartition. */
export interface EntreeOutil {
	id: string;
	/** Priorite d'affichage : valeur plus haute = conserve en premier. */
	priorite: number;
	/** Largeur en pixels occuppee par cet outil dans la barre. */
	largeur: number;
}

/**
 * Repartit les outils entre la barre visible et le menu supplementaire ("Plus").
 *
 * @param opts.outils          - Liste des outils dans l'ordre d'affichage souhaite.
 * @param opts.largeurDisponible - Largeur totale disponible pour la barre (en px).
 * @param opts.largeurPlus     - Largeur reservee pour le bouton "Plus" quand il apparait.
 * @returns `visibles` : ids dans l'ordre d'entree ; `supplementaires` : ids retire, ordre d'entree.
 */
export function repartirOutils(opts: {
	outils: EntreeOutil[];
	largeurDisponible: number;
	largeurPlus: number;
}): { visibles: string[]; supplementaires: string[] } {
	const { outils, largeurDisponible, largeurPlus } = opts;

	// Cas trivial : entree vide.
	if (outils.length === 0) {
		return { visibles: [], supplementaires: [] };
	}

	// Somme des largeurs de tous les outils.
	const sommeTotal = outils.reduce((acc, o) => acc + Math.max(0, o.largeur), 0);

	// Cas ou tout tient : tout visible, supplementaires vide.
	if (sommeTotal <= largeurDisponible) {
		return {
			visibles: outils.map((o) => o.id),
			supplementaires: [],
		};
	}

	// Cas avec debordement : on doit retirer des outils.
	// On travaille avec un ensemble des indices "retires".
	const retires = new Set<number>();
	// La somme courante des outils non retires.
	let sommeCourante = sommeTotal;

	// On retire les outils les moins prioritaires un par un.
	// A priorite egale, on retire celui avec le plus grand index (le plus a droite).
	while (outils.length - retires.size > 1) {
		// Verifier si la condition est deja satisfaite.
		// La condition : sommeCourante + largeurPlus <= largeurDisponible.
		if (sommeCourante + Math.max(0, largeurPlus) <= largeurDisponible) break;

		// Trouver l'outil candidat a retirer : le moins prioritaire parmi les non retires,
		// et en cas d'egalite, celui avec l'index le plus grand.
		let candidat = -1;
		let prioriteCandidat = Infinity;

		for (let i = 0; i < outils.length; i++) {
			if (retires.has(i)) continue;
			const p = outils[i].priorite;
			// On choisit cet outil si :
			// - sa priorite est strictement inferieure au candidat actuel, ou
			// - priorite egale ET son index est plus grand (plus a droite).
			if (
				p < prioriteCandidat ||
				(p === prioriteCandidat && i > candidat)
			) {
				candidat = i;
				prioriteCandidat = p;
			}
		}

		// Si aucun candidat trouve (ne devrait pas arriver), on sort.
		if (candidat === -1) break;

		retires.add(candidat);
		sommeCourante -= Math.max(0, outils[candidat].largeur);
	}

	// Construire les listes finales dans l'ordre d'entree.
	const visibles: string[] = [];
	const supplementaires: string[] = [];

	for (let i = 0; i < outils.length; i++) {
		if (retires.has(i)) {
			supplementaires.push(outils[i].id);
		} else {
			visibles.push(outils[i].id);
		}
	}

	return { visibles, supplementaires };
}
