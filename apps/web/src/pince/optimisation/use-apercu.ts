"use client";

import { useEffect, useRef } from "react";
import { abonnerCompteur } from "./compteur";
import { regleEcran, signalerSeconde } from "./apercu";

/**
 * Branche l'aperçu allégé sur l'aperçu d'OpenCut : taille réelle à l'écran, et cadence de
 * rendu pendant la lecture (le palier descend si la lecture ne suit pas).
 */
export function useApercuAllege({
	largeur,
	hauteur,
	enLecture,
	ipsProjet,
}: {
	largeur: number;
	hauteur: number;
	enLecture: boolean;
	ipsProjet: number;
}): void {
	const lecture = useRef(enLecture);
	lecture.current = enLecture;
	const ips = useRef(ipsProjet);
	ips.current = ipsProjet;

	useEffect(() => {
		if (largeur > 0 && hauteur > 0) {
			regleEcran(Math.max(largeur, hauteur) * (window.devicePixelRatio || 1));
		}
	}, [largeur, hauteur]);

	useEffect(
		() =>
			abonnerCompteur((n) => {
				if (lecture.current) signalerSeconde(n, ips.current);
			}),
		[],
	);
}
