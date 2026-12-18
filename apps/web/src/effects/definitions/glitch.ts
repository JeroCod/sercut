import type { EffectDefinition } from "@/effects/types";

export const GLITCH_SHADER = "glitch";

export const glitchEffectDefinition: EffectDefinition = {
	type: "glitch",
	name: "Glitch",
	keywords: ["glitch", "numerique", "datamosh", "bug"],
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
				shader: GLITCH_SHADER,
				uniforms: ({ effectParams, time }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					return { u_intensite: intensite / 100, u_temps: time };
				},
			},
		],
	},
};
