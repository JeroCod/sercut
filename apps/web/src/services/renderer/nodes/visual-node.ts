import { BaseNode } from "./base-node";
import type { Effect, EffectPass } from "@/effects/types";
import type { Mask } from "@/masks/types";
import type { BlendMode, Transform } from "@/rendering";
import type { RetimeConfig, VisualElement } from "@/timeline";
import type { MasqueTransition, RoleTransition } from "@/pince/transitions/logique";
import type { AnimationsClip } from "@/pince/animations/logique";
import type { ReglagesRendu } from "@/pince/filtres/rendu";

export interface VisualNodeParams {
	duration: number;
	timeOffset: number;
	trimStart: number;
	trimEnd: number;
	retime?: RetimeConfig;
	transform: Transform;
	animations?: VisualElement["animations"];
	opacity: number;
	blendMode?: BlendMode;
	effects?: Effect[];
	masks?: Mask[];
	/** pince : rôles du clip dans les transitions de la piste principale. */
	pinceTransitions?: RoleTransition[];
	/** pince : animations d'entrée, de sortie et générales (params du clip, bornées). */
	pinceAnimation?: AnimationsClip | null;
	/** pince : filtre et réglages Ajuster du clip (plan de dessin), ou null. */
	pinceReglages?: ReglagesRendu | null;
}

export interface ResolvedVisualNodeState {
	localTime: number;
	transform: Transform;
	opacity: number;
	effectPasses: EffectPass[][];
	/** pince : masque de la transition en cours (coordonnées de l'image). */
	pinceMasque?: MasqueTransition | null;
}

export interface ResolvedVisualSourceNodeState extends ResolvedVisualNodeState {
	source: CanvasImageSource;
	sourceWidth: number;
	sourceHeight: number;
}

export abstract class VisualNode<
	Params extends VisualNodeParams = VisualNodeParams,
	Resolved extends ResolvedVisualNodeState = ResolvedVisualNodeState,
> extends BaseNode<Params, Resolved> {}
