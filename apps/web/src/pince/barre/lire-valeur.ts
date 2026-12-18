/**
 * Lecture de la valeur courante d'un outil "valeur" sur un element.
 * Extrait de barre-rapide.tsx pour eviter une dependance circulaire
 * (menu-plus.tsx importe MenuPlus depuis barre-rapide, et barre-rapide importe MenuPlus).
 */
import { getElementParam, readElementParamValue } from "@/params/registry";
import { resolveAnimationPathValueAtTime } from "@/animation/resolve";
import type { TimelineElement } from "@/timeline";
import type { OutilValeur } from "./registre";

function tempsLocal(element: TimelineElement, temps: number) {
	const local = temps - element.startTime;
	return { local, dans: local >= 0 && local <= element.duration };
}

export function lireValeur(outil: OutilValeur, element: TimelineElement, temps: number): number {
	const cible = outil.cible;
	if (cible.sorte === "patch") return cible.lire(element);
	const param = getElementParam({ element, key: cible.cle });
	if (!param) return outil.echelle.defaut;
	const base = readElementParamValue({ element, param }) ?? param.default;
	const { local } = tempsLocal(element, temps);
	const brut = resolveAnimationPathValueAtTime({
		animations: element.animations,
		propertyPath: cible.cle,
		localTime: Math.max(0, local),
		fallbackValue: base,
	});
	return cible.versAffichage(Number(brut));
}
