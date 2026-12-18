"use client";

import { useEffect, useState } from "react";
import { abonnerCompteur, CLE_COMPTEUR } from "../optimisation/compteur";

/** Badge « Rendu : N images/s », visible pendant la lecture ou l'export quand il est activé. */
export function CompteurImages() {
	const [actif, setActif] = useState(false);
	const [ips, setIps] = useState(0);
	useEffect(() => {
		try {
			setActif(localStorage.getItem(CLE_COMPTEUR) === "1");
		} catch {
			setActif(false);
		}
	}, []);
	useEffect(() => {
		if (!actif) return;
		return abonnerCompteur(setIps);
	}, [actif]);
	if (!actif || ips === 0) return null;
	return (
		<span
			className="rounded bg-black/60 px-2 py-0.5 font-mono text-xs text-[#d7ff3a]"
			title="Images composées pendant la dernière seconde (aperçu ou export)"
		>
			Rendu : {ips} images/s
		</span>
	);
}
