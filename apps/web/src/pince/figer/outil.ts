/**
 * Outil « Figer » de la barre rapide (rang 90) : sur un clip vidéo, tête de lecture dans le
 * clip. Voir `figer.ts`.
 */
import { SnowIcon } from "@hugeicons/core-free-icons";
import { EditorCore } from "@/core";
import { enregistrerOutil, teteDansElement } from "../barre/registre";
import { figerImage } from "./figer";

let fait = false;

export function enregistrerOutilFiger(): void {
	if (fait) return;
	fait = true;
	enregistrerOutil({
		sorte: "action",
		id: "figer",
		libelle: "Figer",
		icone: SnowIcon,
		pour: ["video"],
		ordre: 90,
		famille: "image",
		priorite: 50,
		empechement: (ctx) =>
			ctx.element && teteDansElement(ctx.element.element, ctx.tempsLecture)
				? null
				: "Placez la tête de lecture dans le clip",
		executer: (ctx) => {
			const c = ctx.element;
			if (!c) return;
			void figerImage(EditorCore.getInstance(), { trackId: c.trackId, elementId: c.element.id });
		},
	});
}
