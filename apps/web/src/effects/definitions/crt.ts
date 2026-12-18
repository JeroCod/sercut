import type { EffectDefinition } from "@/effects/types";

export const CRT_SHADER = "crt";

export const crtEffectDefinition: EffectDefinition = {
	type: "crt",
	name: "CRT rétro",
	keywords: ["crt", "retro", "scanlines", "vintage"],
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
				shader: CRT_SHADER,
				uniforms: ({ effectParams }) => {
					const raw = effectParams.intensite;
					const intensite = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
					return { u_intensite: intensite / 100 };
				},
			},
		],
	},
};
