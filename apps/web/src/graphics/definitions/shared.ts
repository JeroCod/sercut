import type { ParamDefinition } from "@/params";

export type GraphicStrokeAlign = "inside" | "center" | "outside";

export const STROKE_ALIGN_PARAM: ParamDefinition<"strokeAlign"> = {
	key: "strokeAlign",
	label: "Alignement du contour",
	type: "select",
	default: "center",
	group: "stroke",
	options: [
		{ value: "inside", label: "Intérieur" },
		{ value: "center", label: "Centre" },
		{ value: "outside", label: "Extérieur" },
	],
};
