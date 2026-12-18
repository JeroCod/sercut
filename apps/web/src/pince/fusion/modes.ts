/**
 * Modes de fusion du moteur d'OpenCut (`BlendMode`, paramètre `blendMode`), avec les noms
 * français de Photoshop, familiers d'un graphiste, rangés par familles comme dans Photoshop.
 * `params/registry.ts` dérive ses libellés de `MODES_FUSION` (une seule source de vérité) :
 * renommer un mode ici le renomme aussi dans le panneau des propriétés.
 */
import type { BlendMode } from "@/rendering";

export interface ModeFusion {
	valeur: BlendMode;
	libelle: string;
	/** Ce que fait le mode, en une phrase (infobulle). */
	aide: string;
}

export interface FamilleFusion {
	nom: string;
	modes: ModeFusion[];
}

export const FAMILLES_FUSION: FamilleFusion[] = [
	{ nom: "Normal", modes: [{ valeur: "normal", libelle: "Normal", aide: "Le calque couvre ce qui est dessous" }] },
	{
		nom: "Obscurcir",
		modes: [
			{ valeur: "darken", libelle: "Obscurcir", aide: "Garde le plus sombre des deux" },
			{ valeur: "multiply", libelle: "Produit", aide: "Assombrit ; le blanc disparaît" },
			{ valeur: "color-burn", libelle: "Densité couleur +", aide: "Assombrit et renforce le contraste" },
		],
	},
	{
		nom: "Éclaircir",
		modes: [
			{ valeur: "lighten", libelle: "Éclaircir", aide: "Garde le plus clair des deux" },
			{ valeur: "screen", libelle: "Écran", aide: "Éclaircit ; le noir disparaît" },
			{ valeur: "plus-lighter", libelle: "Addition", aide: "Additionne les lumières" },
			{ valeur: "color-dodge", libelle: "Densité couleur -", aide: "Éclaircit et réduit le contraste" },
		],
	},
	{
		nom: "Contraste",
		modes: [
			{ valeur: "overlay", libelle: "Superposition", aide: "Contraste selon le dessous ; le gris moyen disparaît" },
			{ valeur: "soft-light", libelle: "Lumière tamisée", aide: "Contraste doux, comme une lumière diffuse" },
			{ valeur: "hard-light", libelle: "Lumière crue", aide: "Contraste fort, comme un projecteur" },
		],
	},
	{
		nom: "Comparaison",
		modes: [
			{ valeur: "difference", libelle: "Différence", aide: "Écart entre les deux ; le noir disparaît" },
			{ valeur: "exclusion", libelle: "Exclusion", aide: "Comme Différence, plus doux" },
		],
	},
	{
		nom: "Composantes",
		modes: [
			{ valeur: "hue", libelle: "Teinte", aide: "Teinte du calque, le reste du dessous" },
			{ valeur: "saturation", libelle: "Saturation", aide: "Saturation du calque, le reste du dessous" },
			{ valeur: "color", libelle: "Couleur", aide: "Teinte et saturation du calque, luminosité du dessous" },
			{ valeur: "luminosity", libelle: "Luminosité", aide: "Luminosité du calque, couleurs du dessous" },
		],
	},
];

export const MODES_FUSION: ModeFusion[] = FAMILLES_FUSION.flatMap((f) => f.modes);

/** Mode posé sur un élément (`params.blendMode`), « normal » s'il est absent ou inconnu. */
export function modeDe(params: Record<string, unknown> | undefined): BlendMode {
	const v = params?.blendMode;
	return MODES_FUSION.some((m) => m.valeur === v) ? (v as BlendMode) : "normal";
}

export function libelleMode(valeur: string): string {
	return MODES_FUSION.find((m) => m.valeur === valeur)?.libelle ?? "Normal";
}
