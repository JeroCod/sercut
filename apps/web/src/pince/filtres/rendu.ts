/**
 * Filtres et réglages Ajuster dans le rendu d'OpenCut (aperçu ET export : même scène, même
 * résolution, même compositeur). Accroches courtes :
 * - `scene-builder.ts` : `pinceReglages` (plan lu dans les params du clip) sur les nœuds vidéo
 *   et image ;
 * - `resolve.ts` : la source du clip (image vidéo décodée, ou image) passe par
 *   `sourceFiltree` avant d'être envoyée au moteur wasm.
 *
 * `sourceFiltree` ne touche JAMAIS la toile du cache vidéo : elle dessine dans une toile de
 * sortie à part (une par clip et par moteur de rendu, réutilisée d'une image à l'autre), à la
 * taille de la source. Elle marche donc à la taille de l'aperçu allégé comme en pleine taille
 * pour l'export. Si la source, sa révision et le plan n'ont pas changé, la toile n'est pas
 * redessinée et garde sa révision : le compositeur réutilise sa texture.
 *
 * Température et teinte : aplats de couleur mélangés en `soft-light` (globalCompositeOperation),
 * qui marchent sur une OffscreenCanvas de Chrome (un filtre SVG `url(#…)` demande une toile du
 * document et une copie de plus à chaque image).
 */
import { marquerRevision, revisionDe } from "@/pince/optimisation/revisions";
import { clePlan, lireReglages, type Plan, planDe } from "./logique";
import { prendre, ranger } from "../optimisation/lru";

export interface ReglagesRendu {
	/** Identifiant de l'élément (une toile de sortie par clip). */
	id: string;
	plan: Plan;
	cle: string;
}

/** Plan d'un élément de la timeline, ou null s'il n'a ni filtre ni réglage. */
export function reglagesDeElement(element: { id: string; params?: Readonly<Record<string, unknown>> }): ReglagesRendu | null {
	const plan = planDe(lireReglages(element.params));
	return plan ? { id: element.id, plan, cle: clePlan(plan) } : null;
}

type Contexte2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Vignette elliptique (dégradé radial) sur toute la toile : bords sombres si `v` > 0, clairs
 * si `v` < 0.
 */
export function dessinerVignette(ctx: Contexte2D, largeur: number, hauteur: number, v: number): void {
	const f = Math.abs(v);
	const c = v > 0 ? "0,0,0" : "255,255,255";
	ctx.save();
	// Repère : centre de l'image, rayon 1 = demi-largeur et demi-hauteur.
	ctx.setTransform(largeur / 2, 0, 0, hauteur / 2, largeur / 2, hauteur / 2);
	const g = ctx.createRadialGradient(0, 0, 0.6 - 0.25 * f, 0, 0, Math.SQRT2);
	g.addColorStop(0, `rgba(${c},0)`);
	g.addColorStop(0.45, `rgba(${c},${(0.3 * f).toFixed(3)})`);
	g.addColorStop(1, `rgba(${c},${(0.9 * f).toFixed(3)})`);
	ctx.fillStyle = g;
	ctx.fillRect(-1, -1, 2, 2);
	ctx.restore();
}

/**
 * Dessine `source` dans `ctx` (toile de `largeur` × `hauteur`) avec le plan. Si
 * `garderAlpha`, les zones transparentes de la source le restent (aplats et vignette ne les
 * remplissent pas). `vignette` : calque de vignette déjà dessiné à cette taille (une image
 * se copie bien plus vite qu'un dégradé ne se calcule), sinon le dégradé est calculé.
 */
export function dessinerPlan(
	ctx: Contexte2D,
	source: CanvasImageSource,
	largeur: number,
	hauteur: number,
	plan: Plan,
	garderAlpha: boolean,
	vignette?: CanvasImageSource | null,
): void {
	ctx.save();
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.globalAlpha = 1;
	// « copy » : l'image remplace tout le contenu précédent (transparence comprise), en une
	// seule passe, sans effacer d'abord.
	ctx.globalCompositeOperation = "copy";
	ctx.filter = plan.filtre;
	ctx.drawImage(source, 0, 0, largeur, hauteur);
	ctx.filter = "none";
	for (const l of plan.lavis) {
		ctx.globalCompositeOperation = l.mode;
		ctx.globalAlpha = l.force;
		ctx.fillStyle = `rgb(${l.couleur[0]},${l.couleur[1]},${l.couleur[2]})`;
		ctx.fillRect(0, 0, largeur, hauteur);
	}
	ctx.globalAlpha = 1;
	if (plan.vignette !== 0) {
		ctx.globalCompositeOperation = "source-over";
		if (vignette) ctx.drawImage(vignette, 0, 0, largeur, hauteur);
		else dessinerVignette(ctx, largeur, hauteur, plan.vignette);
	}
	if (garderAlpha && (plan.lavis.length > 0 || plan.vignette !== 0)) {
		ctx.globalCompositeOperation = "destination-in";
		ctx.drawImage(source, 0, 0, largeur, hauteur);
	}
	ctx.restore();
}

interface Sortie {
	toile: OffscreenCanvas;
	ctx: OffscreenCanvasRenderingContext2D;
	source: CanvasImageSource | null;
	revision: number | undefined;
	cle: string;
	/** Calque de vignette déjà dessiné (taille et force dans `cleVignette`). */
	vignette: OffscreenCanvas | null;
	cleVignette: string;
}

/** Toiles de sortie, par moteur de rendu (aperçu, export) puis par clip. */
const sorties = new WeakMap<object, Map<string, Sortie>>();
/**
 * Toiles gardées par moteur : les moins récemment servies partent au-delà (une toile à la
 * taille de la source par clip filtré, ~66 Mo en 4K : borné pour le MacBook).
 */
const MAX_SORTIES = 8;

/**
 * Source à envoyer au moteur pour ce clip : la source elle-même sans réglage, sinon la toile
 * de sortie filtrée. `opaque` : la source n'a pas de transparence (image vidéo).
 */
export function sourceFiltree({
	renderer,
	reglages,
	source,
	largeur,
	hauteur,
	opaque,
}: {
	renderer: object;
	reglages: ReglagesRendu | null | undefined;
	source: CanvasImageSource;
	largeur: number;
	hauteur: number;
	opaque: boolean;
}): CanvasImageSource {
	if (!reglages || typeof OffscreenCanvas === "undefined" || largeur <= 0 || hauteur <= 0) return source;
	let parClip = sorties.get(renderer);
	if (!parClip) {
		parClip = new Map();
		sorties.set(renderer, parClip);
	}
	let s = prendre(parClip, reglages.id);
	if (!s) {
		const toile = new OffscreenCanvas(largeur, hauteur);
		const ctx = toile.getContext("2d");
		if (!ctx) return source;
		s = { toile, ctx, source: null, revision: undefined, cle: "", vignette: null, cleVignette: "" };
		ranger(parClip, reglages.id, s, MAX_SORTIES);
	}
	const revision = revisionDe(source as object);
	if (
		s.source === source &&
		s.revision === revision &&
		s.cle === reglages.cle &&
		s.toile.width === largeur &&
		s.toile.height === hauteur
	) {
		return s.toile;
	}
	if (s.toile.width !== largeur || s.toile.height !== hauteur) {
		s.toile.width = largeur;
		s.toile.height = hauteur;
	}
	dessinerPlan(s.ctx, source, largeur, hauteur, reglages.plan, !opaque, calqueVignette(s, largeur, hauteur, reglages.plan.vignette));
	s.source = source;
	s.revision = revision;
	s.cle = reglages.cle;
	marquerRevision(s.toile);
	return s.toile;
}

/** Calque de vignette du clip, dessiné une fois par taille et par force. */
function calqueVignette(s: Sortie, largeur: number, hauteur: number, v: number): OffscreenCanvas | null {
	if (v === 0) return null;
	const cle = `${largeur}x${hauteur}:${v}`;
	if (s.vignette && s.cleVignette === cle) return s.vignette;
	const toile = s.vignette ?? new OffscreenCanvas(largeur, hauteur);
	toile.width = largeur;
	toile.height = hauteur;
	const ctx = toile.getContext("2d");
	if (!ctx) return null;
	ctx.clearRect(0, 0, largeur, hauteur);
	dessinerVignette(ctx, largeur, hauteur, v);
	s.vignette = toile;
	s.cleVignette = cle;
	return toile;
}
