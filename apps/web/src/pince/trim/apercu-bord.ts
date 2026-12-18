/**
 * Aperçu du bord pendant le trim : quand on tire la poignée de début ou de fin d'un clip,
 * l'aperçu montre l'image au bord tiré, puis revient à la tête de lecture au relâchement.
 *
 * Le contrôleur de redimensionnement d'OpenCut publie ici un « temps d'aperçu forcé » ; la
 * boucle de rendu de l'aperçu le lit à chaque image. La tête de lecture ne bouge pas (ni la
 * lecture, ni l'historique ne sont touchés).
 */

/** Côté tiré (même nom que `ResizeSide` d'OpenCut). */
export type CoteBord = "left" | "right";

/**
 * Temps de la timeline (ticks) à montrer pour le bord tiré d'un clip qui occupe
 * [startTime, startTime + duration) :
 * - début : la première image, au début du clip ;
 * - fin : la dernière image, une image avant la fin (à la fin même, le clip n'est plus
 *   affiché).
 * La vitesse du clip n'entre pas ici : le rendu passe du temps de la timeline au temps de la
 * source avec la vitesse du clip (en cours de geste, celle de l'aperçu).
 */
export function tempsDuBord(
	cote: CoteBord,
	clip: { startTime: number; duration: number },
	ticksParImage: number,
): number {
	if (cote === "left") return clip.startTime;
	const pas = Math.max(1, Math.min(ticksParImage, clip.duration));
	return Math.max(clip.startTime, clip.startTime + clip.duration - pas);
}

/** Ticks d'une image à la cadence `numerator / denominator`. */
export function ticksParImage(fps: { numerator: number; denominator: number }, ticksParSeconde: number): number {
	return Math.round((ticksParSeconde * fps.denominator) / fps.numerator);
}

let force: number | null = null;
const abonnes = new Set<() => void>();

/** Temps d'aperçu forcé (ticks), ou null : l'aperçu suit la tête de lecture. */
export function tempsApercuForce(): number | null {
	return force;
}

export function forcerTempsApercu(temps: number | null): void {
	if (temps === force) return;
	force = temps;
	for (const f of abonnes) f();
}

/** Pour qui veut se redessiner (tests, indicateurs). */
export function abonnerApercuForce(f: () => void): () => void {
	abonnes.add(f);
	return () => abonnes.delete(f);
}
