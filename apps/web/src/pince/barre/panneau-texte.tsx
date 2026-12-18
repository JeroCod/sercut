"use client";

/**
 * Outil « Modifier » d'un texte : un champ remplace la rangée. La saisie s'affiche en direct
 * dans l'aperçu ; Entrée ou « OK » valide (une étape annulable), Échap abandonne.
 */
import { useEffect, useRef, useState } from "react";
import type { PanneauBarreProps } from "./registre";

export function PanneauTexte({ ctx, actions, fermer }: PanneauBarreProps) {
	const choisi = ctx.element;
	const depart =
		choisi && "params" in choisi.element && typeof choisi.element.params.content === "string"
			? choisi.element.params.content
			: "";
	const [texte, setTexte] = useState(depart);
	const champ = useRef<HTMLInputElement>(null);
	/** Vrai tant qu'un aperçu non validé est en cours. */
	const enCours = useRef(false);
	const abandonnerRef = useRef(actions.abandonner);
	abandonnerRef.current = actions.abandonner;

	useEffect(() => {
		champ.current?.focus();
		champ.current?.select();
		// Fermé sans validation (autre sélection) : l'aperçu ne doit pas rester affiché.
		return () => {
			if (enCours.current) abandonnerRef.current();
		};
	}, []);

	if (!choisi) return null;

	const valider = () => {
		enCours.current = false;
		if (texte !== depart) actions.valider(choisi, { params: { content: texte } });
		else actions.abandonner();
		fermer();
	};
	const abandonner = () => {
		enCours.current = false;
		actions.abandonner();
		fermer();
	};

	return (
		<div className="flex min-w-0 flex-1 items-center gap-3">
			<span className="text-muted-foreground shrink-0 text-xs font-semibold">Texte</span>
			<input
				ref={champ}
				data-pince-champ-texte
				aria-label="Texte du calque"
				className="border-input bg-accent text-foreground focus-visible:ring-ring h-9 min-w-0 flex-1 rounded-md border px-3 text-sm outline-none focus-visible:ring-2"
				value={texte}
				onChange={(e) => {
					setTexte(e.currentTarget.value);
					enCours.current = true;
					actions.apercu(choisi, { params: { content: e.currentTarget.value } });
				}}
				onKeyDown={(e) => {
					if (e.key === "Enter") {
						e.preventDefault();
						valider();
					} else if (e.key === "Escape") {
						e.preventDefault();
						abandonner();
					}
				}}
			/>
			<button
				type="button"
				onClick={valider}
				className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 shrink-0 rounded-md px-4 text-sm font-semibold"
			>
				OK
			</button>
		</div>
	);
}
