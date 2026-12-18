import type { EffectDefinition } from "@/effects/types";

export const MOTION_BLUR_SHADER = "motion-blur";

export const motionBlurEffectDefinition: EffectDefinition = {
	type: "motion-blur",
	name: "Flou de mouvement",
	keywords: ["mouvement", "vitesse", "trainee", "motion"],
	params: [
		{
			key: "intensite",
			label: "Intensité",
			type: "number",
			default: 10,
			min: 0,
			max: 60,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: MOTION_BLUR_SHADER,
				uniforms: ({ effectParams }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					return { u_intensite: intensite, u_direction: [1, 0] };
				},
			},
		],
	},
};
