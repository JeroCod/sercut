import type { EffectDefinition, EffectPass } from "@/effects/types";
import type { ParamValues } from "@/params";
import { registreLut } from "@/pince/luts/registry";
import { useLutsStore } from "@/pince/luts/luts-store";

export const LUT_SHADER = "lut";

// Taille N de la LUT (N niveaux par canal). Image HALD = N*N de large, N de haut.
const N = 64;

// -----------------------------------------------------------------------------
// CONVENTION HALD 2D (DOIT matcher rust/crates/effects/src/shaders/lut.wgsl) :
//   - La LUT de taille N est encodee en une bande HORIZONTALE de N tuiles.
//     Chaque tuile est un carre de N x N pixels.
//   - Dimensions de l'image HALD : largeur = N*N, hauteur = N.
//   - La tuile d'indice b (0 <= b < N), colonnes [b*N, b*N + N), represente
//     une tranche de bleu fixe b/(N-1).
//   - Dans une tuile : axe X (0..N-1) = rouge x/(N-1), axe Y (0..N-1) = vert
//     y/(N-1).
//   - Donc le pixel a (colonne b*N + x, ligne y) vaut, pour une LUT IDENTITE,
//     la couleur (x/(N-1), y/(N-1), b/(N-1)).
// -----------------------------------------------------------------------------

// Les looks internes disponibles. Une fonction (r,g,b) in [0,1]^3 -> [0,1]^3
// qui transforme la couleur source d'une LUT identite.
type LookFn = (r: number, g: number, b: number) => [number, number, number];

const LOOKS: Record<string, LookFn> = {
	// Identite : la couleur de sortie EST la coordonnee. Ne change rien.
	identite: (r, g, b) => [r, g, b],
	// Temoin : inversion franche (negatif). Preuve visuelle nette du rendu.
	temoin: (r, g, b) => [1 - r, 1 - g, 1 - b],
};

// Cache module : une OffscreenCanvas HALD par look, pour ne pas regenerer
// l'image 4096x64 a chaque appel de buildPasses (couteux en CPU/memoire).
const cacheLut = new Map<string, OffscreenCanvas>();

/**
 * Genere (ou recupere en cache) l'image HALD 2D d'une LUT interne de preuve.
 * Largeur N*N, hauteur N ; voir la convention ci-dessus.
 */
export function genererLut(look: string): OffscreenCanvas {
	const cle = look in LOOKS ? look : "temoin";
	const existant = cacheLut.get(cle);
	if (existant) {
		return existant;
	}

	const transformer = LOOKS[cle];
	const largeur = N * N;
	const hauteur = N;
	const canvas = new OffscreenCanvas(largeur, hauteur);
	const ctx = canvas.getContext("2d");
	if (!ctx) {
		throw new Error("genererLut : contexte 2d indisponible");
	}

	const image = ctx.createImageData(largeur, hauteur);
	const donnees = image.data;
	const denom = N - 1;

	for (let b = 0; b < N; b++) {
		const bleu = b / denom;
		for (let y = 0; y < N; y++) {
			const vert = y / denom;
			for (let x = 0; x < N; x++) {
				const rouge = x / denom;
				const [r, g, bl] = transformer(rouge, vert, bleu);
				const colonne = b * N + x;
				const indice = (y * largeur + colonne) * 4;
				donnees[indice] = Math.round(clamp01(r) * 255);
				donnees[indice + 1] = Math.round(clamp01(g) * 255);
				donnees[indice + 2] = Math.round(clamp01(bl) * 255);
				donnees[indice + 3] = 255;
			}
		}
	}

	ctx.putImageData(image, 0, 0);
	cacheLut.set(cle, canvas);
	return canvas;
}

function clamp01(v: number): number {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Taille N d'une LUT importée. Priorité au store (valeur exacte issue du
 * fichier .cube) ; repli sur la largeur du canvas HALD (largeur = N*N, donc
 * N = sqrt(largeur)).
 */
function tailleLutImportee(id: string, canvas: OffscreenCanvas): number {
	const meta = useLutsStore.getState().luts.find((l) => l.id === id);
	if (meta && Number.isFinite(meta.taille) && meta.taille >= 2) {
		return meta.taille;
	}
	return Math.round(Math.sqrt(canvas.width));
}

function lireNombre(params: ParamValues, cle: string, defaut: number): number {
	const brut = params[cle];
	if (typeof brut === "number") {
		return brut;
	}
	const n = Number.parseFloat(String(brut));
	return Number.isFinite(n) ? n : defaut;
}

function lireTexte(params: ParamValues, cle: string, defaut: string): string {
	const brut = params[cle];
	return typeof brut === "string" ? brut : defaut;
}

export const lutEffectDefinition: EffectDefinition = {
	type: "lut",
	name: "LUT (test)",
	keywords: ["lut", "etalonnage", "couleur", "cube"],
	params: [
		{
			key: "intensite",
			label: "Intensité",
			type: "number",
			default: 100,
			min: 0,
			max: 100,
			step: 1,
		},
		{
			key: "look",
			label: "Look",
			type: "lutSelect",
			default: "temoin",
		},
	],
	renderer: {
		passes: [],
		buildPasses: ({ effectParams }): EffectPass[] => {
			const intensite = lireNombre(effectParams, "intensite", 100);
			const look = lireTexte(effectParams, "look", "temoin");

			// LUT importée (.cube) : canvas déjà construit dans le registre
			// mémoire. Sa taille N peut différer de 64 (ex. 33) : u_taille DOIT
			// correspondre à la taille réelle, sinon le shader lit de travers.
			const canvasImporte = registreLut.a(look)
				? registreLut.get(look)
				: undefined;
			if (canvasImporte) {
				return [
					{
						shader: LUT_SHADER,
						uniforms: {
							u_intensite: intensite / 100,
							u_taille: tailleLutImportee(look, canvasImporte),
						},
						lutSource: canvasImporte,
						// Id = celui de la LUT importée (ex. "imported:xxxx").
						lutId: look,
					},
				];
			}

			// Look interne : image HALD générée (taille fixe N).
			const cle = look in LOOKS ? look : "temoin";
			return [
				{
					shader: LUT_SHADER,
					uniforms: {
						u_intensite: intensite / 100,
						u_taille: N,
					},
					lutSource: genererLut(cle),
					// Id stable par look : le compositeur pousse la texture HALD
					// sous cet id et la retrouve lors du rendu du clip.
					lutId: `lut:${cle}`,
				},
			];
		},
	},
};
