"use client";

/**
 * Marqueurs de jonction sur la piste principale (étude REA Videoleap § 3.7, visuel propre) :
 * un petit rectangle de 32×24 px à chaque jonction de deux clips jointifs, visible au survol
 * de la piste et toujours quand une transition est posée (icône pleine). Un clic sélectionne
 * le clip sortant (qui porte la transition) et ouvre le panneau Transitions de la barre rapide.
 */
import { useEditor } from "@/editor/use-editor";
import type { TimelineTrack } from "@/timeline";
import { getTrackHeight } from "@/timeline/components/track-layout";
import { timelineTimeToSnappedPixels } from "@/timeline/pixel-utils";
import { TICKS_PER_SECOND } from "@/wasm";
import { cn } from "@/utils/ui";
import { demanderOutil } from "../barre/registre";
import { CSS_TRANSITIONS } from "./apparence";
import { useJonctionChoisie } from "./etat";
import { definitionTransition, jonctions, lireTransition } from "./logique";
import "./outil";

const LARGEUR = 32;
const HAUTEUR = 24;

export function MarqueursJonctions({ track, zoomLevel }: { track: TimelineTrack; zoomLevel: number }) {
	const editor = useEditor();
	const principale = useEditor((e) => e.scenes.getActiveSceneOrNull()?.tracks.main.id === track.id);
	const choisie = useJonctionChoisie((s) => s.id);
	if (!principale) return null;
	const liste = jonctions(track.elements as Parameters<typeof jonctions>[0], TICKS_PER_SECOND);
	if (liste.length === 0) return null;
	const haut = getTrackHeight({ type: track.type }) / 2 - HAUTEUR / 2;

	return (
		<>
			<style>{CSS_TRANSITIONS}</style>
			{liste.map((j) => {
				const t = lireTransition(j.sortant.params);
				const nom = t ? (definitionTransition(t.type)?.nom ?? t.type) : null;
				const estChoisie = choisie === j.sortant.id;
				const x = timelineTimeToSnappedPixels({ time: j.temps, zoomLevel });
				return (
					<button
						key={j.sortant.id}
						type="button"
						data-pince-jonction={j.sortant.id}
						data-pince-jonction-type={t?.type ?? "aucune"}
						data-pose={t ? "" : undefined}
						data-choisie={estChoisie ? "" : undefined}
						aria-label={nom ? `Transition : ${nom}` : "Ajouter une transition"}
						title={nom ? `${nom} (${t?.duree.toFixed(1).replace(".", ",")} s)` : "Ajouter une transition"}
						className={cn(
							"pince-jonction absolute flex items-center justify-center rounded-[5px] border shadow-sm outline-none",
							t
								? "bg-primary text-primary-foreground border-primary"
								: "bg-background/90 text-foreground border-foreground/50",
							estChoisie && "ring-primary ring-offset-background ring-2 ring-offset-1",
						)}
						style={{ left: x - LARGEUR / 2, top: haut, width: LARGEUR, height: HAUTEUR, zIndex: 5 }}
						onMouseDown={(ev) => {
							ev.stopPropagation();
							ev.preventDefault();
						}}
						onMouseUp={(ev) => ev.stopPropagation()}
						onClick={(ev) => {
							ev.stopPropagation();
							editor.selection.setSelectedElements({
								elements: [{ trackId: track.id, elementId: j.sortant.id }],
							});
							demanderOutil("transition", j.sortant.id);
						}}
					>
						{t ? (
							// Transition posée : deux plans qui se croisent.
							<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
								<path d="M1 1 L9 6 L1 11 Z" fill="currentColor" />
								<path d="M17 1 L9 6 L17 11 Z" fill="currentColor" opacity="0.55" />
							</svg>
						) : (
							// Coupe franche : un trait.
							<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
								<path d="M9 1 V11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
								<path d="M4 6 H6 M12 6 H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
							</svg>
						)}
					</button>
				);
			})}
		</>
	);
}
