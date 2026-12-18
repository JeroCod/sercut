"use client";

import { useEffect, useState } from "react";
import {
	type Choix,
	ecrireChoix,
	LIBELLES,
	libelleEffectif,
	lireChoix,
	surChangement,
} from "../optimisation/apercu";

const ORDRE: Choix[] = ["auto", "360", "540", "720", "1080", "max"];

/** Qualité de l'aperçu (l'export reste en pleine définition). */
export function ChoixApercu() {
	const [choix, setChoix] = useState<Choix>("auto");
	const [effectif, setEffectif] = useState("");
	useEffect(() => {
		const maj = () => {
			setChoix(lireChoix());
			setEffectif(libelleEffectif());
		};
		maj();
		return surChangement(maj);
	}, []);
	return (
		<label
			className="text-muted-foreground flex items-center gap-1.5 text-xs"
			title="Qualité de l'aperçu pendant le montage. L'export reste toujours en pleine définition."
		>
			Aperçu
			<select
				value={choix}
				onChange={(e) => ecrireChoix(e.target.value as Choix)}
				className="bg-transparent text-foreground rounded border px-1 py-0.5 text-xs"
				aria-label="Qualité de l'aperçu"
				data-pince-apercu
			>
				{ORDRE.map((c) => (
					<option key={c} value={c}>
						{c === "auto" && choix === "auto" ? effectif : LIBELLES[c]}
					</option>
				))}
			</select>
		</label>
	);
}
