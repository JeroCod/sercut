import type { EffectDefinition } from "@/effects/types";

export const RADIAL_BLUR_SHADER = "radial-blur";

export const radialBlurEffectDefinition: EffectDefinition = {
	type: "radial-blur",
	name: "Flou radial",
	keywords: ["radial", "zoom", "explosion", "vitesse"],
	params: [
		{
			key: "intensite",
			label: "Intensité",
			type: "number",
			default: 20,
			min: 0,
			max: 100,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: RADIAL_BLUR_SHADER,
				uniforms: ({ effectParams }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					// Normalisation : parametre UI 0-100 → force 0-1 passée au shader
					return { u_intensite: intensite / 100, u_centre: [0.5, 0.5] };
				},
			},
		],
	},
};
