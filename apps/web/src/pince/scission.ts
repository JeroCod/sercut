/**
 * Params des deux parties d'un clip scindé (scission d'OpenCut, et Figer qui passe par elle).
 * - partie gauche : ni transition (elle reste sur la droite, sortante) ni animation de sortie ;
 * - partie droite : pas d'animation d'entrée.
 * L'animation générale reste sur les deux. Sinon le zoom de sortie se jouait juste avant la
 * coupe et le fondu d'entrée repartait du noir au milieu du plan.
 * « Garder seulement » une partie (`gauche-seule`, `droite-seule`) est un trim de la fin ou du
 * début : le clip garde tout, transition sortante et animations des bords comprises.
 *
 * Son (`temps` donné, secondes de timeline de chaque partie) : mêmes règles pour les fondus du
 * son (entrée à gauche, sortie à droite, bornés à la partie) ; l'atténuation, en secondes
 * locales au clip, est rognée à la partie et, à droite, recalée de la durée gauche
 * (`gainScission`, `son/gain.ts`).
 */
import { sansAnimationBord } from "./animations/logique";
import { gainScission } from "./son/gain";
import { sansTransition } from "./transitions/logique";

export type PartieScission = "gauche" | "droite" | "gauche-seule" | "droite-seule";

export function paramsScission<P extends Record<string, unknown>>(
	params: P,
	partie: PartieScission,
	temps?: { gauche: number; droite: number },
): P {
	const son = temps ? gainScission(params, partie, temps) : params;
	if (partie === "gauche") return sansAnimationBord(sansTransition(son), "sortie");
	if (partie === "droite") return sansAnimationBord(son, "entree");
	return son;
}
