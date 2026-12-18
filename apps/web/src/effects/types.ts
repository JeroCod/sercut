import type { ParamDefinition, ParamValues } from "@/params";

export interface Effect {
	id: string;
	type: string;
	params: ParamValues;
	enabled: boolean;
}

export type EffectUniformValue = number | number[];

export interface EffectPass {
	shader: string;
	uniforms: Record<string, EffectUniformValue>;
	// 2e texture optionnelle : image HALD 2D d'une LUT (effet "lut"). Non sérialisée
	// dans le JSON des passes ; transportée à part au niveau options du pont wasm.
	lutSource?: OffscreenCanvas;
	// Identifiant stable de la LUT (ex. "lut:temoin"). Sert de clé dans le store
	// de textures par id du compositeur : la passe porte cet id, la texture HALD
	// est poussée sous ce même id, et le compositeur les relie côté Rust.
	lutId?: string;
	// Champ SÉRIALISABLE envoyé au compositeur wasm (serde `lutTextureId`). Il
	// remplace `lutSource` (OffscreenCanvas, non sérialisable) dans le descripteur
	// de passe : c'est l'id de la texture HALD dans le store du compositeur.
	lutTextureId?: string;
}

export interface EffectPassTemplate {
	shader: string;
	uniforms(params: {
		effectParams: ParamValues;
		width: number;
		height: number;
		time: number;
	}): Record<string, EffectUniformValue>;
}

export interface EffectRendererConfig {
	passes: EffectPassTemplate[];
	buildPasses?: (params: {
		effectParams: ParamValues;
		width: number;
		height: number;
		time: number;
	}) => EffectPass[];
}

export interface EffectDefinition {
	type: string;
	name: string;
	keywords: string[];
	params: ParamDefinition[];
	renderer: EffectRendererConfig;
}
