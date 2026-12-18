"use client";

/**
 * Mesure la largeur d'un conteneur (la rangée de la barre rapide) et la suit dans le temps.
 *
 * - Première mesure synchrone au montage (`offsetWidth`), pour éviter une passe à 0.
 * - `ResizeObserver` : re-mesure à chaque changement de taille (fenêtre, panneaux redimensionnés).
 * - `document.fonts.ready` : les polices arrivent après l'hydratation et changent la largeur des
 *   libellés ; on re-mesure une fois chargées.
 * - Nettoyage de l'observateur au démontage.
 */
import { useEffect, useState } from "react";

export function useLargeurBarre(ref: React.RefObject<HTMLElement>): number {
	const [largeur, setLargeur] = useState(0);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;

		const mesurer = () => setLargeur(element.offsetWidth);

		// Première mesure synchrone (sinon on part de 0 et tout déborde au premier rendu).
		mesurer();

		const observateur = new ResizeObserver(mesurer);
		observateur.observe(element);

		// Les polices arrivent après l'hydratation : la largeur des libellés change, on re-mesure.
		let actif = true;
		if (typeof document !== "undefined" && document.fonts?.ready) {
			document.fonts.ready.then(() => {
				if (actif) mesurer();
			});
		}

		return () => {
			actif = false;
			observateur.disconnect();
		};
	}, [ref]);

	return largeur;
}
