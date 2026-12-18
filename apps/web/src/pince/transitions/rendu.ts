/**
 * Transitions dans le rendu d'OpenCut (aperçu ET export : même scène, même résolution, même
 * compositeur). Accroches courtes dans :
 * - `scene-builder.ts` : rôles de transition rangés sur les nœuds vidéo/image de la piste
 *   principale (`pinceTransitions`), voiles de couleur (fondus au noir/blanc) posés juste
 *   au-dessus de la piste principale ;
 * - `resolve.ts` : un clip reste visible pendant la fenêtre hors de ses bornes, avec le temps
 *   source de `tempsSource` ; puis opacité, transformation, flou et masque du mélange ;
 * - `frame-descriptor.ts` : masque de transition (rectangle, disque) en coordonnées de l'image,
 *   combiné au masque du clip s'il en a un ; opacité des voiles.
 * La logique (fenêtre, progression, temps source, mélange) est dans `logique.ts`, testée.
 */
import { buildGaussianBlurPasses, intensityToSigma } from "@/effects/definitions/blur";
import { ColorNode } from "@/services/renderer/nodes/color-node";
import type { AnyBaseNode } from "@/services/renderer/nodes/base-node";
import type { ResolvedVisualNodeState, VisualNodeParams } from "@/services/renderer/nodes/visual-node";
import type { LayerMaskDescriptor, TextureCanvasDrawFn, TextureUploadDescriptor } from "@/services/renderer/compositor/types";
import type { TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import {
	type ClipPiste,
	type MasqueTransition,
	type Melange,
	melange,
	progression,
	type RoleTransition,
	roleActif,
	tempsDansClip,
	tempsSource,
	type TransitionRendue,
	transitionsDePiste,
	voile,
} from "./logique";

export type { MasqueTransition, RoleTransition };

// ── Scène ──

/** Voile de couleur d'un fondu au noir ou au blanc : un calque de couleur à opacité variable. */
export class VoileTransition extends ColorNode {
	opacite = 0;
	constructor(readonly transition: TransitionRendue) {
		super({ color: transition.type === "fondu-blanc" ? "#ffffff" : "#000000" });
	}
}

/**
 * Pour la piste principale (éléments visibles, triés) : rôles par identifiant de clip et voiles
 * à poser au-dessus d'elle.
 */
export function transitionsPourPiste(elements: readonly TimelineElement[]): {
	roles: Map<string, RoleTransition[]>;
	voiles: AnyBaseNode[];
} {
	const { transitions, roles } = transitionsDePiste(elements as unknown as ClipPiste[], TICKS_PER_SECOND);
	const voiles = transitions
		.filter((t) => t.type === "fondu-noir" || t.type === "fondu-blanc")
		.map((t) => new VoileTransition(t));
	return { roles, voiles };
}

// ── Résolution ──

export interface TransitionActive {
	role: RoleTransition;
	p: number;
	melange: Melange;
	/** Instant borné à l'intérieur du clip, pour ses animations et images clés. */
	tempsClip: number;
}

/** Transition en cours pour ce nœud à cet instant, ou null. */
export function transitionActive(params: VisualNodeParams, temps: number): TransitionActive | null {
	const role = roleActif(params.pinceTransitions, temps);
	if (!role) return null;
	const p = progression(temps, role);
	return {
		role,
		p,
		melange: melange(role.type, role.role, p),
		tempsClip: tempsDansClip({ startTime: params.timeOffset, duration: params.duration }, temps),
	};
}

/** Temps source (ticks) d'une vidéo pendant la fenêtre (matière au-delà, sinon image figée). */
export function tempsSourceTransition(
	params: VisualNodeParams,
	temps: number,
	fps: { numerator: number; denominator: number },
): number {
	const image = (TICKS_PER_SECOND * fps.denominator) / Math.max(1, fps.numerator);
	return tempsSource(
		{
			startTime: params.timeOffset,
			duration: params.duration,
			trimStart: params.trimStart,
			trimEnd: params.trimEnd,
			vitesse: params.retime?.rate,
		},
		temps,
		image,
	);
}

/** Applique le mélange à l'état résolu d'un clip (transformation, opacité, flou, masque). */
export function appliquerMelange<S extends ResolvedVisualNodeState>(
	etat: S,
	active: TransitionActive,
	renderer: { width: number; height: number },
): S {
	const m = active.melange;
	const t = etat.transform;
	const flou =
		m.flou > 0.01
			? [
					buildGaussianBlurPasses({
						sigmaX: intensityToSigma({ intensity: m.flou, resolution: renderer.width, reference: 1920 }),
						sigmaY: intensityToSigma({ intensity: m.flou, resolution: renderer.height, reference: 1080 }),
					}),
				]
			: [];
	return {
		...etat,
		transform: {
			...t,
			scaleX: t.scaleX * m.echelle,
			scaleY: t.scaleY * m.echelle,
			position: { x: t.position.x + m.dx * renderer.width, y: t.position.y + m.dy * renderer.height },
			rotate: t.rotate + m.rotation,
		},
		opacity: etat.opacity * m.opacite,
		effectPasses: [...etat.effectPasses, ...flou],
		pinceMasque: m.masque,
	};
}

/** Opacité d'un voile à cet instant (résolution de la scène). */
export function resoudreVoile(node: VoileTransition, temps: number): void {
	const t = node.transition;
	node.opacite = temps >= t.debut && temps < t.fin ? (voile(t.type, progression(temps, t))?.opacite ?? 0) : 0;
}

/** Opacité d'un calque de couleur : 1, sauf un voile de transition. */
export function opaciteCalqueCouleur(node: ColorNode): number {
	return node instanceof VoileTransition ? node.opacite : 1;
}

// ── Masque de transition ──

function tracer(
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	forme: MasqueTransition,
	w: number,
	h: number,
) {
	if (forme.forme === "rect") {
		ctx.rect(forme.x0 * w, forme.y0 * h, Math.max(0, forme.x1 - forme.x0) * w, Math.max(0, forme.y1 - forme.y0) * h);
	} else {
		const r = (Math.max(0, forme.r) * Math.hypot(w, h)) / 2;
		ctx.moveTo(forme.cx * w + r, forme.cy * h);
		ctx.arc(forme.cx * w, forme.cy * h, r, 0, Math.PI * 2);
	}
}

/**
 * Masque du calque avec la forme de la transition (coordonnées de l'image). Sans masque du
 * clip : une texture de la forme. Avec : la forme est combinée au masque du clip (intersection
 * de ce qui est visible, y compris pour un masque inversé).
 */
export function masqueAvecTransition({
	masque,
	forme,
	renderer,
	path,
	textures,
}: {
	masque: LayerMaskDescriptor | null;
	forme: MasqueTransition | null | undefined;
	renderer: { width: number; height: number };
	path: string;
	textures: Map<string, TextureUploadDescriptor>;
}): LayerMaskDescriptor | null {
	if (!forme) return masque;
	const { width: w, height: h } = renderer;
	const cle = `pince-transition:${JSON.stringify(forme)}`;
	const dessinerForme: TextureCanvasDrawFn = (ctx) => {
		ctx.save();
		ctx.fillStyle = "white";
		ctx.beginPath();
		tracer(ctx, forme, w, h);
		ctx.fill();
		ctx.restore();
	};
	if (!masque) {
		const id = `${path}:pince-transition`;
		textures.set(id, { kind: "rendered", id, contentHash: `${cle}:${w}x${h}`, width: w, height: h, draw: dessinerForme });
		return { textureId: id, feather: 0, inverted: false };
	}
	const existant = textures.get(masque.textureId);
	if (!existant || existant.kind !== "rendered") return masque;
	textures.set(masque.textureId, {
		...existant,
		contentHash: `${existant.contentHash}:${cle}`,
		draw: (ctx) => {
			existant.draw(ctx);
			ctx.save();
			ctx.fillStyle = "white";
			ctx.beginPath();
			if (masque.inverted) {
				// Visible = NON texture. Voulu : (NON clip) ET forme → texture = clip OU (NON forme).
				ctx.rect(0, 0, w, h);
				tracer(ctx, forme, w, h);
				ctx.fill("evenodd");
			} else {
				ctx.globalCompositeOperation = "destination-in";
				tracer(ctx, forme, w, h);
				ctx.fill();
			}
			ctx.restore();
		},
	});
	return masque;
}
