import type { EffectDefinition } from "@/effects/types";

export const CHROMATIC_SHADER = "chromatic";

export const chromaticEffectDefinition: EffectDefinition = {
	type: "chromatic",
	name: "Aberration chromatique",
	keywords: ["rgb", "chroma", "lentille", "glitch"],
	params: [
		{
			key: "intensite",
			label: "Intensité",
			type: "number",
			default: 4,
			min: 0,
			max: 40,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: CHROMATIC_SHADER,
				uniforms: ({ effectParams }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					return { u_intensite: intensite, u_direction: [1, 0] };
				},
			},
		],
	},
};
