/**
 * Figer l'image (comme Videoleap) : logique pure, sans wasm ni éditeur, testée par bun.
 *
 * Le geste complet : prendre l'image affichée à la tête de lecture (depuis la source du clip),
 * scinder le clip à la tête, décaler la suite de la piste de `DUREE_FIGE` et poser l'image
 * fixe dans le trou. La scission elle-même est celle d'OpenCut (SplitElementsCommand) ; ici,
 * le temps source de l'image et l'insertion avec décalage.
 */

/** Durée de l'image fixe, en secondes. */
export const DUREE_FIGE_SECONDES = 3;

/** Ce qu'il faut d'un clip pour situer une image dans sa source. */
export interface ClipSource {
	startTime: number;
	duration: number;
	trimStart: number;
	retime?: { rate: number };
}

/** Même borne que `clampRetimeRate` d'OpenCut (0,01× à 5×, 1× si invalide). */
function vitesse(retime?: { rate: number }): number {
	const r = retime?.rate ?? 1;
	if (!Number.isFinite(r) || r <= 0) return 1;
	return Math.min(Math.max(r, 0.01), 5);
}

/**
 * Temps dans la source (en secondes) de l'image que l'aperçu montre au temps `temps` de la
 * timeline : même calcul que le rendu (`resolveVideoNode`) : début coupé + temps dans le clip
 * multiplié par la vitesse, arrondi au tick. Null si la tête n'est pas dans le clip.
 */
export function tempsSourceSecondes(clip: ClipSource, temps: number, ticksParSeconde: number): number | null {
	const dansClip = temps - clip.startTime;
	if (dansClip < 0 || dansClip >= clip.duration) return null;
	const ticks = Math.round(clip.trimStart + dansClip * vitesse(clip.retime));
	return ticks / ticksParSeconde;
}

/** Élément minimal pour l'insertion (un élément de piste d'OpenCut convient). */
export interface Place {
	id: string;
	startTime: number;
	duration: number;
}

/**
 * Après la scission à `tempsCoupe` : tout ce qui commence à `tempsCoupe` ou après (la partie
 * droite et la suite de la piste) recule de `duree`, et `image` (qui commence à `tempsCoupe`)
 * se glisse dans le trou. L'ordre de la piste est gardé, l'image juste avant la partie droite.
 */
export function insererFige<T extends Place>(elements: readonly T[], tempsCoupe: number, duree: number, image: T): T[] {
	const sortie: T[] = [];
	let pose = false;
	for (const el of elements) {
		if (el.startTime >= tempsCoupe) {
			if (!pose) {
				sortie.push(image);
				pose = true;
			}
			sortie.push({ ...el, startTime: el.startTime + duree });
		} else {
			sortie.push(el);
		}
	}
	if (!pose) sortie.push(image);
	return sortie;
}

/** Fin de la piste (en ticks) : utile aux tests et aux vérifications. */
export function finDePiste(elements: readonly Place[]): number {
	return elements.reduce((fin, el) => Math.max(fin, el.startTime + el.duration), 0);
}

/** Nom du fichier image : « <clip> figé 1,25 s.png » (sans caractères gênants). */
export function nomImageFigee(nomClip: string, secondes: number): string {
	const base = nomClip.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[\\/:*?"<>|]+/g, " ").trim() || "image";
	const t = (Math.round(secondes * 100) / 100).toString().replace(".", ",");
	return `${base} figé ${t} s.png`;
}

/** Préfixes des réglages d'apparence d'un clip que l'image figée reprend (filtre, Ajuster). */
const APPARENCE = ["pinceFiltre", "pinceAjuster"];

/**
 * Params de l'image figée : ceux de l'image (cadrage, opacité, fusion…) pris au clip quand il
 * les a, plus son filtre et ses réglages Ajuster. Pas sa transition, ses animations ni son
 * inversion : l'image est un plan fixe entre les deux moitiés.
 */
export function paramsImageFigee(
	image: Record<string, unknown>,
	clip: Record<string, unknown>,
): Record<string, unknown> {
	const sortie: Record<string, unknown> = { ...image };
	for (const cle of Object.keys(image)) {
		if (cle in clip) sortie[cle] = clip[cle];
	}
	for (const [cle, valeur] of Object.entries(clip)) {
		if (APPARENCE.some((p) => cle.startsWith(p))) sortie[cle] = valeur;
	}
	return sortie;
}
