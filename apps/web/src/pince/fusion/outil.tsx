"use client";

/**
 * Outil « Fusion » de la barre rapide (rang 110) : modes de fusion du moteur d'OpenCut
 * (`params.blendMode`) pour un clip vidéo, une image ou un texte. Le panneau remplace la
 * rangée : le mode posé est en surbrillance, le survol montre le mode dans l'aperçu (sans
 * historique), un clic le pose (une étape annulable, `actions.valider`). Échap ou « OK »
 * revient à la rangée.
 */
import { useEffect, useRef } from "react";
import { BlendIcon } from "@hugeicons/core-free-icons";
import type { TimelineElement } from "@/timeline";
import { cn } from "@/utils/ui";
import { enregistrerOutil, type PanneauBarreProps } from "../barre/registre";
import { FAMILLES_FUSION, modeDe } from "./modes";

const patchMode = (valeur: string) => ({ params: { blendMode: valeur } }) as Partial<TimelineElement>;

export function PanneauFusion({ ctx, actions, fermer }: PanneauBarreProps) {
	const choisi = ctx.element;
	const courant = modeDe(choisi?.element.params);
	/** Vrai tant qu'un aperçu de survol est affiché. */
	const apercu = useRef(false);
	const abandonnerRef = useRef(actions.abandonner);
	abandonnerRef.current = actions.abandonner;

	// L'Échap est géré par useFermeturePanneau (hook commun lot 2).
	useEffect(() => {
		return () => {
			// Fermé pendant un survol : l'aperçu ne doit pas rester affiché.
			if (apercu.current) abandonnerRef.current();
		};
	}, []);

	if (!choisi) return null;

	const survoler = (valeur: string) => {
		if (valeur === courant) {
			if (apercu.current) actions.abandonner();
			apercu.current = false;
			return;
		}
		apercu.current = true;
		actions.apercu(choisi, patchMode(valeur));
	};
	const quitter = () => {
		if (!apercu.current) return;
		apercu.current = false;
		actions.abandonner();
	};
	const choisir = (valeur: string) => {
		apercu.current = false;
		if (valeur === courant) actions.abandonner();
		else actions.valider(choisi, patchMode(valeur));
	};

	return (
		<div className="flex min-w-0 flex-1 items-center gap-3" data-pince-panneau="fusion">
			<span className="text-muted-foreground w-14 shrink-0 text-xs font-semibold">Fusion</span>
			<div
				className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1"
				role="radiogroup"
				aria-label="Mode de fusion"
				onMouseLeave={quitter}
			>
				{FAMILLES_FUSION.map((famille, i) => (
					<div key={famille.nom} className="flex shrink-0 items-center gap-1" role="group" aria-label={famille.nom}>
						{i > 0 && <span className="bg-border mx-1 h-7 w-px" aria-hidden="true" />}
						{famille.modes.map((m) => {
							const pose = m.valeur === courant;
							return (
								<button
									key={m.valeur}
									type="button"
									role="radio"
									aria-checked={pose}
									data-pince-fusion={m.valeur}
									title={m.aide}
									onMouseEnter={() => survoler(m.valeur)}
									onClick={() => choisir(m.valeur)}
									className={cn(
										"focus-visible:ring-ring h-9 shrink-0 whitespace-nowrap rounded-md px-3 text-xs outline-none focus-visible:ring-2",
										pose
											? "bg-primary text-primary-foreground font-semibold"
											: "bg-accent/60 text-foreground hover:bg-accent",
									)}
								>
									{m.libelle}
								</button>
							);
						})}
					</div>
				))}
			</div>
			<button
				type="button"
				onClick={fermer}
				className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 shrink-0 rounded-md px-4 text-sm font-semibold"
			>
				OK
			</button>
		</div>
	);
}

let fait = false;

export function enregistrerOutilFusion(): void {
	if (fait) return;
	fait = true;
	enregistrerOutil({
		sorte: "panneau",
		id: "fusion",
		libelle: "Fusion",
		icone: BlendIcon,
		pour: ["video", "image", "texte"],
		ordre: 110,
		famille: "image",
		priorite: 50,
		Panneau: PanneauFusion,
	});
}

enregistrerOutilFusion();
