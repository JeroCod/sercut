/**
 * Outils de base de la barre rapide (tâche 4). Les tâches suivantes enregistrent les leurs de
 * la même façon, dans leur propre fichier, avec `enregistrerOutil`.
 */
import {
	Add01Icon,
	Copy01Icon,
	Delete02Icon,
	Edit02Icon,
	MusicNote03Icon,
	Scissor01Icon,
	TextIcon,
} from "@hugeicons/core-free-icons";
import {
	dbVersPourcent,
	ECHELLE_OPACITE,
	ECHELLE_VITESSE,
	ECHELLE_VOLUME,
	formatEntier,
	formatVitesse,
	pourcentVersDb,
} from "./curseur";
import { PanneauTexte } from "./panneau-texte";
import { type ContexteBarre, enregistrerOutil, teteDansElement } from "./registre";

const AVEC_OPACITE = new Set(["video", "image", "text", "sticker", "graphic"]);

function empechementScinder(ctx: ContexteBarre): string | null {
	return ctx.elements.some(({ element }) => teteDansElement(element, ctx.tempsLecture))
		? null
		: "Placez la tête de lecture dans le clip";
}

let fait = false;

/** Enregistre les outils de base (une seule fois). */
export function enregistrerOutilsDeBase(): void {
	if (fait) return;
	fait = true;

	// ── Rien de sélectionné ──
	enregistrerOutil({
		sorte: "action",
		id: "ajouter-media",
		libelle: "Média",
		icone: Add01Icon,
		pour: ["rien"],
		ordre: 10,
		executer: (_ctx, a) => a.ouvrirGalerie("tout"),
	});
	enregistrerOutil({
		sorte: "action",
		id: "ajouter-texte",
		libelle: "Texte",
		icone: TextIcon,
		pour: ["rien"],
		ordre: 20,
		executer: (_ctx, a) => a.ajouterTexte(),
	});
	enregistrerOutil({
		sorte: "action",
		id: "ajouter-son",
		libelle: "Son",
		icone: MusicNote03Icon,
		pour: ["rien"],
		ordre: 30,
		executer: (_ctx, a) => a.ouvrirAudio(),
	});

	// ── Clip, texte, son ──
	enregistrerOutil({
		sorte: "panneau",
		id: "modifier-texte",
		libelle: "Modifier",
		icone: Edit02Icon,
		pour: ["texte"],
		ordre: 5,
		famille: "texte",
		priorite: 90,
		Panneau: PanneauTexte,
	});
	enregistrerOutil({
		sorte: "action",
		id: "scinder",
		libelle: "Scinder",
		icone: Scissor01Icon,
		pour: ["video", "image", "son", "autre", "plusieurs"],
		ordre: 10,
		famille: "montage",
		priorite: 100,
		empechement: empechementScinder,
		executer: (_ctx, a) => a.scinder(),
	});
	enregistrerOutil({
		sorte: "valeur",
		id: "vitesse",
		libelle: "Vitesse",
		pour: ["video", "son"],
		ordre: 20,
		largeur: "petit",
		famille: "mouvement",
		priorite: 90,
		disponible: (ctx) =>
			ctx.element?.element.type === "video" || ctx.element?.element.type === "audio",
		echelle: ECHELLE_VITESSE,
		formater: formatVitesse,
		cible: {
			sorte: "patch",
			lire: (el) => ("retime" in el && el.retime?.rate) || 1,
			patch: (el, v) => {
				const garderHauteur = "retime" in el ? (el.retime?.maintainPitch ?? false) : false;
				return {
					retime: v === 1 && !garderHauteur ? undefined : { rate: v, maintainPitch: garderHauteur },
				};
			},
		},
	});
	enregistrerOutil({
		sorte: "valeur",
		id: "volume",
		libelle: "Volume",
		pour: ["video", "son"],
		ordre: 30,
		largeur: "petit",
		famille: "son",
		priorite: 90,
		echelle: ECHELLE_VOLUME,
		formater: formatEntier,
		cible: {
			sorte: "param",
			cle: "volume",
			versAffichage: dbVersPourcent,
			depuisAffichage: pourcentVersDb,
		},
	});
	enregistrerOutil({
		sorte: "valeur",
		id: "opacite",
		libelle: "Opacité",
		pour: ["video", "image", "texte", "autre"],
		ordre: 40,
		largeur: "petit",
		famille: "image",
		priorite: 70,
		disponible: (ctx) => !!ctx.element && AVEC_OPACITE.has(ctx.element.element.type),
		echelle: ECHELLE_OPACITE,
		formater: formatEntier,
		cible: {
			sorte: "param",
			cle: "opacity",
			versAffichage: (brut) => Math.round(brut * 100),
			depuisAffichage: (v) => v / 100,
		},
	});

	// ── Groupe système, toujours en fin de rangée ──
	enregistrerOutil({
		sorte: "action",
		id: "dupliquer",
		libelle: "Dupliquer",
		icone: Copy01Icon,
		pour: ["video", "image", "texte", "son", "autre", "plusieurs"],
		ordre: 900,
		groupe: "systeme",
		famille: "montage",
		priorite: 70,
		executer: (_ctx, a) => a.dupliquer(),
	});
	enregistrerOutil({
		sorte: "action",
		id: "supprimer",
		libelle: "Supprimer",
		icone: Delete02Icon,
		pour: ["video", "image", "texte", "son", "autre", "plusieurs"],
		ordre: 910,
		groupe: "systeme",
		famille: "montage",
		priorite: 50,
		executer: (_ctx, a) => a.supprimer(),
	});
}

/** Tests seulement : permet de réenregistrer après `_viderRegistre`. */
export function _oublierOutilsDeBase(): void {
	fait = false;
}
