import type { EffectDefinition } from "@/effects/types";

export const PIXELATE_SHADER = "pixelate";

export const pixelateEffectDefinition: EffectDefinition = {
	type: "pixelate",
	name: "Pixelisation",
	keywords: ["pixel", "mosaique", "censure"],
	params: [
		{
			key: "taille",
			label: "Taille des blocs",
			type: "number",
			default: 12,
			min: 2,
			max: 200,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: PIXELATE_SHADER,
				uniforms: ({ effectParams }) => {
					const raw = effectParams.taille;
					const taille = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					return { u_taille: Math.max(taille, 1) };
				},
			},
		],
	},
};
