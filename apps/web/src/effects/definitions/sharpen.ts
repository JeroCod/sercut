import type { EffectDefinition } from "@/effects/types";

export const SHARPEN_SHADER = "sharpen";

export const sharpenEffectDefinition: EffectDefinition = {
	type: "sharpen",
	name: "Netteté",
	keywords: ["net", "pique", "contours", "sharpen"],
	params: [
		{
			key: "intensite",
			label: "Intensité",
			type: "number",
			default: 50,
			min: 0,
			max: 100,
			step: 1,
		},
	],
	renderer: {
		passes: [
			{
				shader: SHARPEN_SHADER,
				uniforms: ({ effectParams }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					// Normalisation /100 : 0 = image inchangée, 100 = renforcement plein (unsharp max=1.0)
					return { u_intensite: intensite / 100 };
				},
			},
		],
	},
};
