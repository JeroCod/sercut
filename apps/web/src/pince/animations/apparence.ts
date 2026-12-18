/**
 * Apparence des animations dans l'interface : petites animations CSS des tuiles (un pavé vert
 * pince dans un cadre sombre) et bandes de la timeline. Injecté par un <style> (aucune feuille
 * globale à toucher). Au repos, la tuile est immobile ; au survol, au focus ou choisie, elle
 * joue son animation en boucle.
 */
import { ANIMATIONS_ES, ANIMATIONS_GENERALES } from "./logique";

/** État « loin » de chaque type, en CSS, pour l'entrée et la sortie (sens du mouvement). */
const LOIN: Record<string, { entree: string; sortie: string }> = {
	fondu: { entree: "opacity:0", sortie: "opacity:0" },
	"zoom-avant": { entree: "transform:scale(.3)", sortie: "transform:scale(1.8);opacity:0" },
	"zoom-arriere": { entree: "transform:scale(1.8);opacity:0", sortie: "transform:scale(.3)" },
	"glisser-gauche": { entree: "transform:translateX(190%)", sortie: "transform:translateX(-190%)" },
	"glisser-droite": { entree: "transform:translateX(-190%)", sortie: "transform:translateX(190%)" },
	"glisser-haut": { entree: "transform:translateY(160%)", sortie: "transform:translateY(-160%)" },
	"glisser-bas": { entree: "transform:translateY(-160%)", sortie: "transform:translateY(160%)" },
	rotation: { entree: "transform:rotate(-180deg) scale(.5);opacity:0", sortie: "transform:rotate(180deg) scale(.5);opacity:0" },
	rebond: { entree: "transform:translateY(-150%)", sortie: "transform:translateY(170%)" },
	flou: { entree: "filter:blur(3px);opacity:0", sortie: "filter:blur(3px);opacity:0" },
};

const NEUTRE_CSS = "transform:none;opacity:1;filter:none";

const GENERALES: Record<string, string> = {
	pulsation: "0%,100%{transform:scale(1)}50%{transform:scale(1.28)}",
	balancement: "0%,100%{transform:rotate(-14deg)}50%{transform:rotate(14deg)}",
	flottement: "0%,100%{transform:translateY(2px)}50%{transform:translateY(-3px)}",
	"rotation-lente": "0%{transform:rotate(0)}100%{transform:rotate(360deg)}",
	battement: "0%,40%,100%{transform:scale(1)}10%{transform:scale(1.3)}20%{transform:scale(1)}28%{transform:scale(1.18)}",
};

function regles(): string {
	const lignes: string[] = [];
	for (const { id } of ANIMATIONS_ES) {
		const l = LOIN[id];
		if (!l) continue;
		if (id === "rebond") {
			lignes.push(
				`@keyframes pa-entree-rebond{0%,8%{${l.entree}}30%{transform:none}40%{transform:translateY(-45%)}50%{transform:none}57%{transform:translateY(-15%)}64%,100%{transform:none}}`,
				`@keyframes pa-sortie-rebond{0%,30%{transform:none}45%{transform:translateY(-30%)}85%,100%{${l.sortie}}}`,
			);
		} else {
			lignes.push(
				`@keyframes pa-entree-${id}{0%,10%{${l.entree}}60%,100%{${NEUTRE_CSS}}}`,
				`@keyframes pa-sortie-${id}{0%,35%{${NEUTRE_CSS}}85%,100%{${l.sortie}}}`,
			);
		}
		for (const sens of ["entree", "sortie"] as const) {
			lignes.push(`.pince-anim-tuile:is(:hover,:focus-visible,[aria-pressed="true"]) [data-a="${sens}-${id}"]>i{animation-name:pa-${sens}-${id}}`);
		}
	}
	for (const { id } of ANIMATIONS_GENERALES) {
		const k = GENERALES[id];
		if (!k) continue;
		lignes.push(`@keyframes pa-generale-${id}{${k}}`);
		lignes.push(
			`.pince-anim-tuile:is(:hover,:focus-visible,[aria-pressed="true"]) [data-a="generale-${id}"]>i{animation-name:pa-generale-${id}${id === "rotation-lente" ? ";animation-timing-function:linear" : ""}}`,
		);
	}
	return lignes.join("\n");
}

export const CSS_ANIMATIONS = `
.pince-anim-vue{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:4px;overflow:hidden;background:#0e0f11}
.pince-anim-vue>i{display:block;width:30%;height:50%;min-width:10px;min-height:8px;border-radius:2px;background:linear-gradient(135deg,#d7ff3a,#8fb51c);animation-duration:1.6s;animation-iteration-count:infinite;animation-timing-function:ease-out;animation-fill-mode:both}
.pince-anim-vue[data-a$="-aucune"]>i{background:#3a3f46}
@media (prefers-reduced-motion:reduce){.pince-anim-vue>i{animation:none!important}}
${regles()}
/* Timeline : bande sombre en bas du clip pour la durée d'entrée et de sortie. */
.pince-anim-bande{position:absolute;height:9px;pointer-events:none;background:rgba(0,0,0,.55);display:flex;align-items:center;overflow:hidden}
.pince-anim-bande[data-pince-bande="entree"]{left:0;justify-content:flex-end;border-top-right-radius:3px}
.pince-anim-bande[data-pince-bande="sortie"]{right:0;justify-content:flex-start;border-top-left-radius:3px}
.pince-anim-bande>svg{flex-shrink:0;width:9px;height:9px;color:#d7ff3a;opacity:.9}
`;
