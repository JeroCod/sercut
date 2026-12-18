import type { MaskableElement, VisualElement } from "./types";
import type { ParamValues } from "@/params";

interface BaseDragData {
	id: string;
	name: string;
}

export interface MediaDragData extends BaseDragData {
	type: "media";
	mediaType: "image" | "video" | "audio";
	targetElementTypes?: MaskableElement["type"][];
}

/**
 * pince : une création de la galerie pince, pas encore (ou déjà) importée dans le projet. Au
 * dépôt, elle est importée (ou réutilisée) puis posée comme un média ordinaire.
 */
export interface PinceDragData extends BaseDragData {
	type: "pince";
	mediaType: "image" | "video" | "audio";
	generation: import("@/pince/api/generations").Generation;
	dureeSecondes?: number;
	targetElementTypes?: MaskableElement["type"][];
}

export interface TextDragData extends BaseDragData {
	type: "text";
	content: string;
}

export interface StickerDragData extends BaseDragData {
	type: "sticker";
	stickerId: string;
}

export interface GraphicDragData extends BaseDragData {
	type: "graphic";
	definitionId: string;
	params: Partial<ParamValues>;
}

export interface EffectDragData extends BaseDragData {
	type: "effect";
	effectType: string;
	targetElementTypes: VisualElement["type"][];
}

export type TimelineDragData =
	| MediaDragData
	| PinceDragData
	| TextDragData
	| StickerDragData
	| GraphicDragData
	| EffectDragData;
