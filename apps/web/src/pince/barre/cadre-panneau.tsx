"use client";

/**
 * Cadre flottant commun a tous les panneaux pince (filtres, galerie, polices...).
 * Fournit un en-tete avec titre et bouton Fermer, un corps defilant et un pied optionnel.
 */
import React from "react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export interface CadrePanneauProps {
	titre: string;
	fermer: () => void;
	largeur?: "petit" | "moyen" | "grand";
	pied?: React.ReactNode;
	children: React.ReactNode;
}

/** Largeur maximale en pixels selon la taille demandee. Fonction totale : defaut moyen (560). */
export function largeurMaxPx(largeur: "petit" | "moyen" | "grand" | undefined): number {
	if (largeur === "petit") return 420;
	if (largeur === "grand") return 720;
	return 560;
}

export function CadrePanneau({ titre, fermer, largeur, pied, children }: CadrePanneauProps) {
	return (
		<section
			data-pince-cadre
			className="pointer-events-auto flex max-h-full min-h-0 flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl"
			style={{ width: "100%", maxWidth: largeurMaxPx(largeur) }}
		>
			{/* En-tete */}
			<div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3">
				<span className="text-sm font-semibold">{titre}</span>
				<button
					type="button"
					aria-label="Fermer"
					onClick={fermer}
					className="text-muted-foreground hover:text-foreground rounded p-1 transition-colors"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={2} />
				</button>
			</div>

			{/* Corps defilant */}
			<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
				{children}
			</div>

			{/* Pied optionnel */}
			{pied != null && (
				<footer className="shrink-0 border-t">
					{pied}
				</footer>
			)}
		</section>
	);
}
