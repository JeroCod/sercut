/**
 * Aperçu de survol d'un panneau de la barre (Filtres, Animations…) : le réglage survolé est
 * montré par `actions.apercu`, sans historique. Si le panneau se ferme pendant le survol
 * (Échap), React ne déclenche ni `onMouseLeave` ni `onBlur` : sans ce suivi, l'aperçu restait
 * affiché alors qu'il n'est pas dans le projet.
 */
import { useEffect, useRef } from "react";

export class SuiviApercu {
	private actif = false;

	constructor(public abandonner: () => void) {}

	/** Un aperçu de survol vient d'être montré. */
	montrer(): void {
		this.actif = true;
	}

	/** Le survol s'arrête : l'aperçu est retiré. */
	retirer(): void {
		if (!this.actif) return;
		this.actif = false;
		this.abandonner();
	}

	/** La valeur survolée vient d'être posée : plus rien à retirer. */
	valide(): void {
		this.actif = false;
	}

	/** Le panneau se ferme : un aperçu encore affiché est retiré. */
	fin(): void {
		this.retirer();
	}
}

/** Suivi lié au panneau : `fin()` au démontage. `auDemontage` passe avant (geste en cours). */
export function useSuiviApercu(abandonner: () => void, auDemontage?: () => void): SuiviApercu {
	const suivi = useRef<SuiviApercu | null>(null);
	suivi.current ??= new SuiviApercu(abandonner);
	suivi.current.abandonner = abandonner;
	const avant = useRef(auDemontage);
	avant.current = auDemontage;
	useEffect(() => {
		const s = suivi.current;
		return () => {
			avant.current?.();
			s?.fin();
		};
	}, []);
	return suivi.current;
}
