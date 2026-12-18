/**
 * Outil « Inverser » de la barre rapide (rang 100), sur un clip vidéo. Voir `inverser.ts`.
 * Pendant le calcul du studio, l'outil s'appelle « Inversion… » et reste grisé ; le reste de
 * la barre et la timeline restent utilisables.
 *
 * SerCut v0.1 : en mode local, l'outil n'est pas enregistré (il appelle le studio). v0.2 le
 * rebranchera sur OpenRouter.
 */
import { BackwardIcon } from "@hugeicons/core-free-icons";
import { EditorCore } from "@/core";
import { appMode } from "@/env/mode";
import { enregistrerOutil } from "../barre/registre";
import { ecouterInversion, inverserClip } from "./inverser";

function enregistrer(enCours: boolean): void {
	enregistrerOutil({
		sorte: "action",
		id: "inverser",
		libelle: enCours ? "Inversion…" : "Inverser",
		icone: BackwardIcon,
		pour: ["video"],
		ordre: 100,
		famille: "image",
		priorite: 50,
		empechement: () => (enCours ? "Inversion en cours" : null),
		executer: (ctx) => {
			const c = ctx.element;
			if (!c) return;
			void inverserClip(EditorCore.getInstance(), { trackId: c.trackId, elementId: c.element.id });
		},
	});
}

let fait = false;

export function enregistrerOutilInverser(): void {
	// SerCut v0.1 : en mode local, l'outil Inverser est masqué (dépend du studio).
	if (appMode() === "local") return;
	if (fait) return;
	fait = true;
	enregistrer(false);
	ecouterInversion(enregistrer);
}

enregistrerOutilInverser();
