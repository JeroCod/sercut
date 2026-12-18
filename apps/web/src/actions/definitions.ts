import type { ShortcutKey } from "@/actions/keybinding";
import type { TActionWithOptionalArgs } from "./types";

export type TActionCategory =
	| "playback"
	| "navigation"
	| "editing"
	| "selection"
	| "history"
	| "timeline"
	| "controls"
	| "assets";

export interface TActionBaseDefinition {
	description: string;
	category: TActionCategory;
	args?: Record<string, unknown>;
}

export interface TActionDefinition extends TActionBaseDefinition {
	defaultShortcuts?: readonly ShortcutKey[];
}

export const ACTIONS = {
	"toggle-play": {
		description: "Lecture / Pause",
		category: "playback",
	},
	"stop-playback": {
		description: "Arrêter la lecture",
		category: "playback",
	},
	"seek-forward": {
		description: "Avancer de 1 seconde",
		category: "playback",
		args: { seconds: "number" },
	},
	"seek-backward": {
		description: "Reculer de 1 seconde",
		category: "playback",
		args: { seconds: "number" },
	},
	"frame-step-forward": {
		description: "Image suivante",
		category: "navigation",
	},
	"frame-step-backward": {
		description: "Image précédente",
		category: "navigation",
	},
	"jump-forward": {
		description: "Avancer de 5 secondes",
		category: "navigation",
		args: { seconds: "number" },
	},
	"jump-backward": {
		description: "Reculer de 5 secondes",
		category: "navigation",
		args: { seconds: "number" },
	},
	"goto-start": {
		description: "Aller au début de la timeline",
		category: "navigation",
	},
	"goto-end": {
		description: "Aller à la fin de la timeline",
		category: "navigation",
	},
	split: {
		description: "Scinder les clips au curseur",
		category: "editing",
	},
	"split-left": {
		description: "Scinder et supprimer la partie gauche",
		category: "editing",
	},
	"split-right": {
		description: "Scinder et supprimer la partie droite",
		category: "editing",
	},
	"delete-selected": {
		description: "Supprimer la sélection",
		category: "editing",
	},
	"copy-selected": {
		description: "Copier les clips sélectionnés",
		category: "editing",
	},
	"paste-copied": {
		description: "Coller les clips au curseur",
		category: "editing",
	},
	"toggle-snapping": {
		description: "Activer ou couper l’aimantation",
		category: "editing",
	},
	"toggle-ripple-editing": {
		description: "Activer ou couper le montage en cascade",
		category: "editing",
	},
	"toggle-source-audio": {
		description: "Extraire ou récupérer le son d’origine",
		category: "editing",
	},
	"select-all": {
		description: "Sélectionner tous les clips",
		category: "selection",
	},
	"cancel-interaction": {
		description: "Annuler l’action en cours",
		category: "controls",
	},
	"deselect-all": {
		description: "Désélectionner tous les clips",
		category: "selection",
	},
	"duplicate-selected": {
		description: "Dupliquer le clip sélectionné",
		category: "selection",
	},
	"toggle-elements-muted-selected": {
		description: "Couper ou rétablir le son des clips sélectionnés",
		category: "selection",
	},
	"toggle-elements-visibility-selected": {
		description: "Afficher ou masquer les clips sélectionnés",
		category: "selection",
	},
	"toggle-bookmark": {
		description: "Ajouter ou retirer un repère au curseur",
		category: "timeline",
	},
	undo: {
		description: "Annuler",
		category: "history",
	},
	redo: {
		description: "Rétablir",
		category: "history",
	},
	"remove-media-asset": {
		description: "Retirer le média",
		category: "assets",
		args: { projectId: "string", assetId: "string" },
	},
	"remove-media-assets": {
		description: "Retirer les médias",
		category: "assets",
		args: { projectId: "string", assetIds: "string[]" },
	},
} as const satisfies Record<string, TActionBaseDefinition>;

export type TAction = keyof typeof ACTIONS;

const ACTION_DEFAULT_SHORTCUTS = [
	["toggle-play", ["space", "k"]],
	["seek-forward", ["l"]],
	["seek-backward", ["j"]],
	["frame-step-forward", ["right"]],
	["frame-step-backward", ["left"]],
	["jump-forward", ["shift+right"]],
	["jump-backward", ["shift+left"]],
	["goto-start", ["home", "enter"]],
	["goto-end", ["end"]],
	["split", ["s"]],
	["split-left", ["q"]],
	["split-right", ["w"]],
	["delete-selected", ["backspace", "delete"]],
	["copy-selected", ["ctrl+c"]],
	["paste-copied", ["ctrl+v"]],
	["toggle-snapping", ["n"]],
	["select-all", ["ctrl+a"]],
	["cancel-interaction", ["escape"]],
	["duplicate-selected", ["ctrl+d"]],
	["undo", ["ctrl+z"]],
	["redo", ["ctrl+shift+z", "ctrl+y"]],
] as const satisfies ReadonlyArray<
	readonly [TActionWithOptionalArgs, readonly ShortcutKey[]]
>;

const ACTION_DEFAULT_SHORTCUTS_BY_ACTION = new Map<
	TAction,
	readonly ShortcutKey[]
>(ACTION_DEFAULT_SHORTCUTS);

export function getActionDefinition({
	action,
}: {
	action: TAction;
}): TActionDefinition {
	return {
		...ACTIONS[action],
		defaultShortcuts: ACTION_DEFAULT_SHORTCUTS_BY_ACTION.get(action),
	};
}

export function getDefaultShortcuts(): Map<
	ShortcutKey,
	TActionWithOptionalArgs
> {
	const shortcuts = new Map<ShortcutKey, TActionWithOptionalArgs>();

	for (const [action, defaultShortcuts] of ACTION_DEFAULT_SHORTCUTS) {
		for (const shortcut of defaultShortcuts) {
			shortcuts.set(shortcut, action);
		}
	}

	return shortcuts;
}
