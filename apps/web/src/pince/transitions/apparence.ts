/**
 * Apparence des transitions dans l'interface : petites animations CSS des tuiles (A gris, B
 * vert pince), marqueurs de jonction de la timeline. Injecté par un <style> (aucune feuille
 * globale à toucher).
 */
import { TRANSITIONS } from "./logique";

type Etats = { a?: [string, string]; b?: [string, string] };

/** Début et fin de chaque calque de la tuile (A = sortant, B = entrant, au-dessus). */
const ETATS: Record<string, Etats> = {
	"fondu-enchaine": { b: ["opacity:0", "opacity:1"] },
	"glisser-gauche": { b: ["transform:translateX(100%)", "transform:none"] },
	"glisser-droite": { b: ["transform:translateX(-100%)", "transform:none"] },
	"glisser-haut": { b: ["transform:translateY(100%)", "transform:none"] },
	"glisser-bas": { b: ["transform:translateY(-100%)", "transform:none"] },
	"pousser-gauche": {
		a: ["transform:none", "transform:translateX(-100%)"],
		b: ["transform:translateX(100%)", "transform:none"],
	},
	"pousser-droite": {
		a: ["transform:none", "transform:translateX(100%)"],
		b: ["transform:translateX(-100%)", "transform:none"],
	},
	"balayage-gauche": { b: ["clip-path:inset(0 0 0 100%)", "clip-path:inset(0 0 0 0)"] },
	"balayage-droite": { b: ["clip-path:inset(0 100% 0 0)", "clip-path:inset(0 0 0 0)"] },
	"balayage-haut": { b: ["clip-path:inset(100% 0 0 0)", "clip-path:inset(0 0 0 0)"] },
	"balayage-bas": { b: ["clip-path:inset(0 0 100% 0)", "clip-path:inset(0 0 0 0)"] },
	"zoom-avant": {
		a: ["transform:scale(1);opacity:1", "transform:scale(2);opacity:0"],
		b: ["transform:scale(.5);opacity:0", "transform:scale(1);opacity:1"],
	},
	"zoom-arriere": {
		a: ["transform:scale(1);opacity:1", "transform:scale(.5);opacity:0"],
		b: ["transform:scale(2);opacity:0", "transform:scale(1);opacity:1"],
	},
	rotation: {
		a: ["transform:rotate(0) scale(1);opacity:1", "transform:rotate(180deg) scale(.4);opacity:0"],
		b: ["transform:rotate(-180deg) scale(.4);opacity:0", "transform:rotate(0) scale(1);opacity:1"],
	},
	flou: {
		a: ["filter:blur(0);opacity:1", "filter:blur(3px);opacity:0"],
		b: ["filter:blur(3px);opacity:0", "filter:blur(0);opacity:1"],
	},
	iris: { b: ["clip-path:circle(0% at 50% 50%)", "clip-path:circle(75% at 50% 50%)"] },
	"camera-file-gauche": {
		a: ["transform:translateX(0);filter:blur(0)", "transform:translateX(-80%);filter:blur(4px)"],
		b: ["transform:translateX(80%);filter:blur(4px)", "transform:none;filter:blur(0)"],
	},
	"camera-file-droite": {
		a: ["transform:translateX(0);filter:blur(0)", "transform:translateX(80%);filter:blur(4px)"],
		b: ["transform:translateX(-80%);filter:blur(4px)", "transform:none;filter:blur(0)"],
	},
	"camera-zoom-punch": {
		a: ["transform:scale(1);filter:blur(0);opacity:1", "transform:scale(1.3);filter:blur(3px);opacity:0"],
		b: ["transform:scale(1.3);filter:blur(3px);opacity:0", "transform:scale(1);filter:blur(0);opacity:1"],
	},
	"camera-dezoom": {
		a: ["transform:scale(1);opacity:1", "transform:scale(.7);opacity:0"],
		b: ["transform:scale(1.3);opacity:0", "transform:scale(1);opacity:1"],
	},
	"camera-roulis": {
		a: ["transform:rotate(0);opacity:1", "transform:rotate(15deg);opacity:0"],
		b: ["transform:rotate(-15deg);opacity:0", "transform:rotate(0);opacity:1"],
	},
	"camera-impact": {
		a: ["transform:translate(0,0);filter:blur(0);opacity:1", "transform:translate(3px,1px);filter:blur(2px);opacity:0"],
		b: ["transform:translate(-3px,-1px);filter:blur(2px);opacity:0", "transform:none;filter:blur(0);opacity:1"],
	},
};

const DUREE_ANIMATION = "1.8s";

function regles(): string {
	const lignes: string[] = [];
	for (const { id } of TRANSITIONS) {
		if (id === "fondu-noir" || id === "fondu-blanc") {
			lignes.push(
				`@keyframes pt-${id}-a{0%,44.9%{opacity:1}45%,100%{opacity:0}}`,
				`@keyframes pt-${id}-b{0%,44.9%{opacity:0}45%,100%{opacity:1}}`,
				`@keyframes pt-${id}-v{0%,15%{opacity:0}45%{opacity:1}75%,100%{opacity:0}}`,
			);
			for (const c of ["a", "b", "v"]) lignes.push(`[data-t="${id}"] .pt-${c}{animation-name:pt-${id}-${c}}`);
			continue;
		}
		const e = ETATS[id];
		for (const c of ["a", "b"] as const) {
			const paire = e?.[c];
			if (!paire) continue;
			lignes.push(`@keyframes pt-${id}-${c}{0%,15%{${paire[0]}}75%,100%{${paire[1]}}}`);
			lignes.push(`[data-t="${id}"] .pt-${c}{animation-name:pt-${id}-${c}}`);
		}
	}
	return lignes.join("\n");
}

export const CSS_TRANSITIONS = `
.pince-tuile-vue{position:relative;display:block;width:100%;height:100%;border-radius:4px;overflow:hidden;background:#0e0f11}
.pince-tuile-vue>i{position:absolute;inset:0;display:block}
.pince-tuile-vue .pt-a{background:linear-gradient(135deg,#6b717b,#3a3f46)}
.pince-tuile-vue .pt-b{background:linear-gradient(135deg,#d7ff3a,#8fb51c)}
.pince-tuile-vue .pt-v{opacity:0}
.pince-tuile-vue[data-t="fondu-noir"] .pt-v{background:#000}
.pince-tuile-vue[data-t="fondu-blanc"] .pt-v{background:#fff}
/* Au repos : l'état du milieu, figé ; au survol ou choisie : l'animation en boucle. */
.pince-tuile-vue>i{animation-duration:${DUREE_ANIMATION};animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-play-state:paused;animation-delay:-0.81s;animation-fill-mode:both}
.pince-tuile:hover .pince-tuile-vue>i,.pince-tuile:focus-visible .pince-tuile-vue>i,.pince-tuile[aria-pressed="true"] .pince-tuile-vue>i{animation-play-state:running;animation-delay:0s}
.pince-tuile-vue[data-t="aucune"] .pt-b{clip-path:inset(0 0 0 50%)}
@media (prefers-reduced-motion:reduce){.pince-tuile-vue>i{animation-play-state:paused!important;animation-delay:-0.81s!important}}
${regles()}
/* Marqueurs de jonction : visibles au survol de la piste, toujours si une transition est posée. */
.pince-jonction{opacity:0;transition:opacity .15s,transform .15s}
*:hover>.pince-jonction,.pince-jonction:focus-visible,.pince-jonction[data-pose],.pince-jonction[data-choisie]{opacity:1}
.pince-jonction[data-choisie]{transform:scale(1.07)}
`;
