"use client";

/**
 * Fermeture d'un panneau flottant de la barre rapide :
 *  - Échap ferme ;
 *  - un `pointerdown` dont la cible est HORS du panneau (`[data-pince-cadre]`) ET hors de la
 *    barre (`[role=toolbar]`) ferme.
 * Prudent : on ne ferme jamais sur un clic dans un menu ou un sélecteur de couleur rendu dans
 * son propre portail, ni pendant un glissement de curseur commencé dans le panneau ou la barre.
 * On teste seulement si la cible est à l'intérieur de l'un des deux marqueurs : si elle y est,
 * on laisse faire ; sinon on ferme.
 */
import { useEffect } from "react";

export function useFermeturePanneau(opts: {
	ouvert: boolean;
	fermer: () => void;
	refPanneau: React.RefObject<HTMLElement | null>;
}): void {
	const { ouvert, fermer, refPanneau } = opts;
	useEffect(() => {
		if (!ouvert) return;

		const dansMarqueurs = (cible: EventTarget | null): boolean => {
			if (!(cible instanceof Node)) return false;
			// Le panneau lui-même (le cadre vit dans l'hôte, hors de l'arbre de la barre).
			const cadre = refPanneau.current;
			if (cadre && cadre.contains(cible)) return true;
			if (cible instanceof Element) {
				// Panneau par son marqueur, barre par son rôle (cas du repli inline, sans ref).
				if (cible.closest("[data-pince-cadre]") || cible.closest("[role=toolbar]")) return true;
			}
			return false;
		};

		const surTouche = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			// On laisse une éventuelle sous-page (menu, sélecteur) se fermer d'abord : si l'évènement
			// a déjà été traité par un composant interne, il l'aura marqué.
			if (e.defaultPrevented) return;
			// Si un sous-curseur (CurseurUnique) est actif dans le panneau, on le laisse traiter
			// l'Échap lui-même via son listener sur document en bubble — il appellera terminer() +
			// fermer() de son côté. Ne pas stopper la propagation ni fermer le panneau ici.
			if (refPanneau.current?.querySelector("[data-pince-curseur-ouvert]")) return;
			// stopPropagation : on empeche le raccourci Echap d'OpenCut (en capture sur document)
			// de deselectionner le clip pendant que le panneau est ouvert.
			e.stopPropagation();
			fermer();
		};

		const surPointeur = (e: PointerEvent) => {
			if (dansMarqueurs(e.target)) return;
			fermer();
		};

		// En capture sur la fenetre (window) pour intercepter avant OpenCut qui ecoute sur document.
		window.addEventListener("keydown", surTouche, true);
		// En capture : on voit le pointerdown avant qu'un composant interne n'arrête sa propagation.
		document.addEventListener("pointerdown", surPointeur, true);
		return () => {
			window.removeEventListener("keydown", surTouche, true);
			document.removeEventListener("pointerdown", surPointeur, true);
		};
	}, [ouvert, fermer, refPanneau]);
}
