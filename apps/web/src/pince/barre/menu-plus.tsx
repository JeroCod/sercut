"use client";

/**
 * Menu « Plus » de la barre rapide : reçoit les outils qui n'ont pas tenu dans la rangée
 * (les `supplementaires` calculés par `repartirOutils`) et les présente groupés par famille.
 *
 * Un clic sur un outil appelle `onOutil(o)` (comme un clic dans la rangée) : la barre exécute
 * l'action ou ouvre le curseur/panneau. Marqueurs pour les parcours de vérification :
 * `data-pince-plus` sur le bouton, `data-pince-plus-menu` sur le menu, `data-pince-outil` par entrée.
 */
import { useState } from "react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/utils/ui";
import type { ContexteBarre, OutilBarre } from "./registre";
import { lireValeur } from "./lire-valeur";

/**
 * Libellés de famille, dans l'ordre d'affichage des sections du menu.
 * La famille "systeme" sert de filet : tout outil dont `famille` est undefined ou non reconnu
 * y atterrit (via la cle "systeme" attribuee par defaut dans le groupage ci-dessous), de sorte
 * qu'aucun outil supplementaire ne peut disparaitre silencieusement du menu.
 */
const FAMILLES: { cle: NonNullable<OutilBarre["famille"]> | "systeme"; libelle: string }[] = [
	{ cle: "image", libelle: "Image" },
	{ cle: "son", libelle: "Son" },
	{ cle: "montage", libelle: "Montage" },
	{ cle: "mouvement", libelle: "Mouvement" },
	{ cle: "effets", libelle: "Effets" },
	{ cle: "texte", libelle: "Texte" },
	{ cle: "systeme", libelle: "Autres" },
];

export function MenuPlus({
	outils,
	ctx,
	onOutil,
}: {
	outils: OutilBarre[];
	ctx: ContexteBarre;
	onOutil: (o: OutilBarre) => void;
}) {
	const [ouvert, setOuvert] = useState(false);
	if (outils.length === 0) return null;

	// Regroupe en gardant l'ordre d'entrée dans chaque famille.
	const parFamille = new Map<string, OutilBarre[]>();
	for (const o of outils) {
		const cle = o.famille ?? "systeme";
		const liste = parFamille.get(cle);
		if (liste) liste.push(o);
		else parFamille.set(cle, [o]);
	}

	return (
		<DropdownMenu open={ouvert} onOpenChange={setOuvert}>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					data-pince-plus
					title="Plus d'outils"
					aria-label="Plus d'outils"
					className={cn(
						"text-foreground hover:bg-accent focus-visible:ring-ring flex h-14 min-w-16 flex-col items-center justify-center gap-1 rounded-md px-2 outline-none focus-visible:ring-2",
					)}
				>
					<span className="flex h-6 items-center justify-center">
						<HugeiconsIcon icon={MoreHorizontalIcon} size={20} strokeWidth={1.75} />
					</span>
					<span className="text-[11px] leading-none">Plus</span>
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				data-pince-plus-menu
				align="end"
				side="top"
				className="max-h-[60vh] min-w-52 overflow-y-auto"
			>
				{FAMILLES.map(({ cle, libelle }) => {
					const liste = parFamille.get(cle);
					if (!liste || liste.length === 0) return null;
					return (
						<div key={cle}>
							<DropdownMenuLabel>{libelle}</DropdownMenuLabel>
							{liste.map((o) => {
								const empeche = o.empechement?.(ctx) ?? null;
								const texte = o.libelleSelon?.(ctx) ?? o.libelle;
								// Pour un outil "valeur" : afficher la valeur courante si un element est
								// selectionne (comme la rangee : o.formater(lireValeur(...))).
								// Pour les autres sortes : valeurAffichee si elle existe (ex. "E·S" sur Animation).
								const valeur =
									o.sorte === "valeur" && ctx.element
										? o.formater(lireValeur(o, ctx.element.element, ctx.tempsLecture))
										: (o.valeurAffichee?.(ctx) ?? null);
								return (
									<DropdownMenuItem
										key={o.id}
										data-pince-outil={o.id}
										disabled={!!empeche}
										icon={o.icone ? <HugeiconsIcon icon={o.icone} size={16} strokeWidth={1.75} /> : undefined}
										onSelect={() => onOutil(o)}
									>
										<span>{texte}</span>
										{valeur !== null && (
											<span className="text-primary ml-auto text-xs font-semibold tabular-nums">{valeur}</span>
										)}
									</DropdownMenuItem>
								);
							})}
						</div>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
