import type { EffectDefinition } from "@/effects/types";

export const GRAIN_SHADER = "grain";

export const grainEffectDefinition: EffectDefinition = {
	type: "grain",
	name: "Grain",
	keywords: ["grain", "pellicule", "bruit", "argentique"],
	params: [
		{
			key: "intensite",
			label: "Intensité",
			type: "number",
			default: 30,
			min: 0,
			max: 100,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: GRAIN_SHADER,
				uniforms: ({ effectParams, time }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					return { u_intensite: intensite / 100, u_temps: time };
				},
			},
		],
	},
};
