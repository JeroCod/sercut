"use client";

/**
 * Outil « Transformer » de la barre rapide (lot 5, rang 15) : ouvre, dans le cadre flottant, les
 * champs natifs de transformation d'OpenCut (Position, Echelle, Rotation) via `PanneauNatif`.
 *
 * Lot 8 : modele transactionnel. Toutes les modifications sont accumulees dans l'apercu
 * (`previewElements` cumulatif) grace au contexte `DiffererCommitContext`. Un seul clic
 * « Valider » grave tout en un `TracksSnapshotCommand` (une annulation). Fermer le cadre
 * sans Valider abandonne le brouillon (`discardPreview`).
 *
 * Les autres panneaux (Masques, Effets, Texte, Formes) n'enveloppent PAS ce Provider :
 * ils gardent le comportement natif (un champ = une etape).
 */
import { useEffect, type JSX } from "react";
import { ArrowExpandIcon, LayerMask01Icon, MagicWand05Icon, TextFontIcon, GeometricShapes01Icon } from "@hugeicons/core-free-icons";
import { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import type { TimelineElement } from "@/timeline";
import { useElementPreview } from "@/timeline/hooks/use-element-preview";
import { getPropertiesConfig } from "@/components/editor/panels/properties/registry";
import { enregistrerOutil, type PanneauBarreProps } from "../registre";
import { PanneauNatif, aOnglet } from "./panneau-natif";
import { DiffererCommitContext } from "./differer-commit";
import { PanneauMasques } from "./masques";
import { PanneauEffets } from "./effets";
import { PanneauTexteNatif } from "./texte-natif";
import { PanneauFormes } from "./formes";

/** Vrai si l'element expose un onglet « transform » (independant des medias du projet). */
function aOngletTransform(element: TimelineElement): boolean {
	return getPropertiesConfig({ element, mediaAssets: [] }).tabs.some((t) => t.id === "transform");
}

/**
 * Panneau Transformer : enveloppe PanneauNatif dans le Provider DiffererCommitContext.
 * - Au montage : si un apercu orphelin traine, il est abandonne.
 * - Au demontage (croix, nouvelle selection) : l'apercu en cours est abandonne.
 *
 * L'element passe a PanneauNatif est lu depuis getPreviewTracks() (via useElementPreview)
 * pour que les champs reflètent les valeurs de l'apercu accumule pendant la session.
 */
export function PanneauTransformer({ ctx }: PanneauBarreProps): JSX.Element | null {
	const editor = useEditor();
	const choisi = ctx.element;

	// Lecture reactive de l'element avec overlay applique (valeurs de l'apercu en direct).
	const { renderElement } = useElementPreview({
		trackId: choisi?.trackId ?? "",
		elementId: choisi?.element.id ?? "",
		fallback: (choisi?.element ?? {}) as TimelineElement,
	});

	useEffect(() => {
		// Nettoyage d'un apercu orphelin au montage (session precedente non terminee).
		if (editor.timeline.isPreviewActive()) {
			editor.timeline.discardPreview();
		}
		// Cleanup au demontage : abandonne le brouillon si Valider n'a pas ete clique.
		return () => {
			editor.timeline.discardPreview();
		};
	}, [editor]);

	if (!choisi) return null;
	return (
		<DiffererCommitContext.Provider value={true}>
			<PanneauNatif element={renderElement} trackId={choisi.trackId} onglet="transform" />
		</DiffererCommitContext.Provider>
	);
}

/**
 * Pied du panneau Transformer : deux boutons Annuler / Valider.
 * - « Annuler » : abandonne l'apercu et ferme.
 * - « Valider » : grave tout l'apercu accumule en un seul TracksSnapshotCommand, puis ferme.
 *   Garde-fou cible disparue : si l'element a ete supprime pendant le brouillon, abandonne
 *   l'apercu sans graver (aucune commande fantome).
 */
export function PiedTransformer({ ctx, fermer }: PanneauBarreProps): JSX.Element {
	const editor = useEditor();

	const valider = () => {
		// Verifier que la cible existe toujours dans la scene active avant de graver.
		const elementId = ctx?.element?.element.id;
		if (elementId) {
			const scene = editor.scenes.getActiveSceneOrNull();
			const tracks = scene?.tracks;
			const toutes = tracks ? [tracks.main, ...tracks.overlay, ...(tracks.audio ?? [])] : [];
			const existe = toutes.some((piste) => piste.elements.some((el) => el.id === elementId));
			if (!existe) {
				// Cible disparue : abandonner l'apercu, ne rien graver.
				editor.timeline.discardPreview();
				fermer();
				return;
			}
		}
		editor.timeline.commitPreview();
		fermer();
	};

	const annuler = () => {
		editor.timeline.discardPreview();
		fermer();
	};

	return (
		<div className="flex items-center justify-end gap-2 px-4 py-3">
			<button
				type="button"
				onClick={annuler}
				className="text-muted-foreground hover:text-foreground h-9 rounded-md px-4 text-sm font-semibold transition-colors"
			>
				Annuler
			</button>
			<button
				type="button"
				onClick={valider}
				className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md px-4 text-sm font-semibold transition-colors"
			>
				Valider
			</button>
		</div>
	);
}

let fait = false;

export function enregistrerOutilsProprietes(): void {
	if (fait) return;
	fait = true;
	enregistrerOutil({
		sorte: "panneau",
		id: "transformer",
		libelle: "Transformer",
		icone: ArrowExpandIcon,
		pour: ["video", "image", "texte", "autre"],
		ordre: 15,
		largeur: "moyen",
		famille: "image",
		priorite: 95,
		disponible: (ctx) => !!ctx.element && aOngletTransform(ctx.element.element),
		Panneau: PanneauTransformer,
		Pied: PiedTransformer,
	});
	enregistrerOutil({
		sorte: "panneau",
		id: "masques",
		libelle: "Masques",
		icone: LayerMask01Icon,
		pour: ["video", "image", "autre"],
		ordre: 95,
		largeur: "moyen",
		famille: "image",
		priorite: 40,
		disponible: (ctx) =>
			ctx.element ? aOnglet(ctx.element.element, EditorCore.getInstance().media.getAssets(), "masks") : false,
		Panneau: PanneauMasques,
	});
	enregistrerOutil({
		sorte: "panneau",
		id: "effets",
		libelle: "Effets",
		icone: MagicWand05Icon,
		pour: ["video", "image", "autre"],
		ordre: 85,
		largeur: "grand",
		famille: "effets",
		priorite: 50,
		disponible: (ctx) =>
			ctx.element ? aOnglet(ctx.element.element, EditorCore.getInstance().media.getAssets(), "effects") : false,
		Panneau: PanneauEffets,
	});
	enregistrerOutil({
		sorte: "panneau",
		id: "texte",
		libelle: "Texte",
		icone: TextFontIcon,
		pour: ["texte"],
		ordre: 12,
		largeur: "grand",
		famille: "texte",
		priorite: 90,
		disponible: (ctx) =>
			ctx.element ? aOnglet(ctx.element.element, EditorCore.getInstance().media.getAssets(), "text") : false,
		Panneau: PanneauTexteNatif,
	});
	enregistrerOutil({
		sorte: "panneau",
		id: "formes",
		libelle: "Forme",
		icone: GeometricShapes01Icon,
		pour: ["autre"],
		ordre: 12,
		largeur: "moyen",
		famille: "image",
		priorite: 90,
		disponible: (ctx) =>
			ctx.element ? aOnglet(ctx.element.element, EditorCore.getInstance().media.getAssets(), "graphic") : false,
		Panneau: PanneauFormes,
	});
}

enregistrerOutilsProprietes();
