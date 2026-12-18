import type { EffectDefinition } from "@/effects/types";

export const BLOOM_SHADER = "bloom";

export const bloomEffectDefinition: EffectDefinition = {
	type: "bloom",
	name: "Lueur",
	keywords: ["bloom", "lueur", "halo", "glow"],
	params: [
		{
			key: "intensite",
			label: "Intensité",
			type: "number",
			default: 40,
			min: 0,
			max: 100,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: BLOOM_SHADER,
				uniforms: ({ effectParams }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					return { u_intensite: intensite / 100 };
				},
			},
		],
	},
};
