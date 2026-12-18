"use client";

/**
 * Timeline : bande sombre semi-transparente en bas d'un clip, sur la durée d'entrée (au début)
 * et de sortie (à la fin), avec une petite flèche (étude REA Videoleap, visuel propre). Largeur
 * en pourcentage de la durée du clip : elle suit le zoom sans calcul. Posée par une ligne dans
 * `timeline-element.tsx`. Importe l'outil « Animation » pour qu'il s'enregistre dans la barre.
 */
import type { TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { CSS_ANIMATIONS } from "./apparence";
import { nomAnimation } from "./logique";
import { animationsDeElement } from "./rendu";
import "./outil";

const TYPES = new Set(["video", "image", "text", "sticker"]);

function Fleche() {
	return (
		<svg viewBox="0 0 10 10" aria-hidden="true">
			<path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

export function BandesAnimation({ element, hauteur }: { element: TimelineElement; hauteur: number }) {
	if (!TYPES.has(element.type) || element.duration <= 0) return null;
	const anims = animationsDeElement(element);
	if (!anims || (!anims.entree && !anims.sortie)) return null;
	const D = element.duration / TICKS_PER_SECOND;
	const pct = (s: number) => `${Math.min(100, (s / D) * 100)}%`;
	const top = hauteur - 9;
	return (
		<>
			<style>{CSS_ANIMATIONS}</style>
			{anims.entree && (
				<span
					className="pince-anim-bande"
					data-pince-bande="entree"
					title={`Entrée : ${nomAnimation("entree", anims.entree.type)}, ${anims.entree.duree.toFixed(1).replace(".", ",")} s`}
					style={{ width: pct(anims.entree.duree), top }}
				>
					<Fleche />
				</span>
			)}
			{anims.sortie && (
				<span
					className="pince-anim-bande"
					data-pince-bande="sortie"
					title={`Sortie : ${nomAnimation("sortie", anims.sortie.type)}, ${anims.sortie.duree.toFixed(1).replace(".", ",")} s`}
					style={{ width: pct(anims.sortie.duree), top }}
				>
					<Fleche />
				</span>
			)}
		</>
	);
}
