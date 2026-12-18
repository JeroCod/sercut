/**
 * Filtres et réglages « Ajuster » d'un clip (vidéo, image) : logique pure, sans navigateur,
 * testée par bun.
 *
 * Rangés dans `element.params` (sauvegardés tels quels avec le projet) :
 * - `pinceFiltre` (identifiant d'un préréglage, absent ou `aucun` = rien) et
 *   `pinceFiltreIntensite` (0 à 100, défaut 80) ;
 * - `pinceAjusterLuminosite`, `…Contraste`, `…Saturation`, `…Exposition`, `…Temperature`,
 *   `…Teinte`, `…Vignette` (−100 à 100, défaut 0).
 *
 * Le tout devient un « plan » de dessin sur une toile 2D (voir `rendu.ts`) :
 * 1. `filtre` : chaîne de `ctx.filter` (fonctions CSS de Chrome : grayscale, sepia, saturate,
 *    contrast, brightness, hue-rotate), appliquée en dessinant l'image ;
 * 2. `lavis` : aplats de couleur mélangés par `globalCompositeOperation` (soft-light pour la
 *    température et la teinte, screen pour éclaircir les ombres, etc.) ;
 * 3. `vignette` : dégradé radial elliptique (positif : bords sombres ; négatif : bords clairs).
 * Préréglage d'abord, réglages Ajuster ensuite. Un plan neutre vaut null (aucun coût).
 */

export const CLE_FILTRE = "pinceFiltre";
export const CLE_INTENSITE = "pinceFiltreIntensite";
export const AUCUN = "aucun";
export const INTENSITE = { min: 0, max: 100, defaut: 80 } as const;
export const BORNES_REGLAGE = { min: -100, max: 100, defaut: 0 } as const;

export type Rvb = readonly [number, number, number];

/** Mode de mélange d'un aplat (valeurs de `globalCompositeOperation`). */
export type ModeLavis = "soft-light" | "multiply" | "screen" | "source-over" | "overlay";

export interface Lavis {
	mode: ModeLavis;
	couleur: Rvb;
	/** Opacité de l'aplat, 0…1. */
	force: number;
}

/** Recette d'un préréglage, à pleine intensité. Facteurs multiplicatifs : 1 = neutre. */
export interface Recette {
	niveaux?: number; // grayscale 0…1
	sepia?: number; // 0…1
	saturation?: number;
	contraste?: number;
	luminosite?: number; // brightness
	rotation?: number; // hue-rotate, degrés
	lavis?: Lavis[];
	vignette?: number; // −1…1
}

export interface Filtre {
	id: string;
	nom: string;
	/** Texte court pour la rangée de la barre. */
	court: string;
	recette: Recette;
}

const BLANC: Rvb = [255, 255, 255];
const ORANGE: Rvb = [255, 140, 40];
const BLEU: Rvb = [40, 130, 255];
const MAGENTA: Rvb = [255, 40, 200];
const VERT: Rvb = [40, 220, 90];

/** Préréglages originaux (noms du plan, puis deux de plus). */
export const FILTRES: readonly Filtre[] = [
	{ id: "noir-et-blanc", nom: "Noir et blanc", court: "N&B", recette: { niveaux: 1, contraste: 1.12 } },
	{ id: "sepia", nom: "Sépia", court: "Sépia", recette: { sepia: 0.9, contraste: 1.05, luminosite: 1.03 } },
	{
		id: "chaud",
		nom: "Chaud",
		court: "Chaud",
		recette: { saturation: 1.08, lavis: [{ mode: "soft-light", couleur: ORANGE, force: 0.5 }] },
	},
	{
		id: "froid",
		nom: "Froid",
		court: "Froid",
		recette: { saturation: 0.95, lavis: [{ mode: "soft-light", couleur: BLEU, force: 0.5 }] },
	},
	{
		id: "vintage",
		nom: "Vintage",
		court: "Vintage",
		recette: {
			sepia: 0.35,
			contraste: 0.88,
			saturation: 0.85,
			lavis: [
				{ mode: "soft-light", couleur: [255, 190, 120], force: 0.3 },
				{ mode: "screen", couleur: [60, 40, 30], force: 0.5 },
			],
			vignette: 0.45,
		},
	},
	{ id: "vif", nom: "Vif", court: "Vif", recette: { saturation: 1.55, contraste: 1.12 } },
	{
		id: "doux",
		nom: "Doux",
		court: "Doux",
		recette: {
			contraste: 0.85,
			luminosite: 1.05,
			saturation: 0.9,
			lavis: [{ mode: "screen", couleur: BLANC, force: 0.08 }],
		},
	},
	{
		id: "nuit",
		nom: "Nuit",
		court: "Nuit",
		recette: {
			luminosite: 0.72,
			saturation: 0.55,
			contraste: 1.1,
			lavis: [{ mode: "multiply", couleur: [110, 140, 255], force: 0.5 }],
			vignette: 0.4,
		},
	},
	{
		id: "cine",
		nom: "Ciné",
		court: "Ciné",
		recette: {
			contraste: 1.2,
			saturation: 0.85,
			lavis: [{ mode: "soft-light", couleur: [0, 140, 150], force: 0.4 }],
			vignette: 0.35,
		},
	},
	{
		id: "pastel",
		nom: "Pastel",
		court: "Pastel",
		recette: {
			saturation: 0.6,
			contraste: 0.85,
			luminosite: 1.06,
			lavis: [
				{ mode: "screen", couleur: BLANC, force: 0.12 },
				{ mode: "soft-light", couleur: [255, 170, 210], force: 0.35 },
			],
		},
	},
	{ id: "contraste-fort", nom: "Contraste fort", court: "Fort", recette: { contraste: 1.55, saturation: 1.1 } },
	{
		id: "delave",
		nom: "Délavé",
		court: "Délavé",
		recette: { contraste: 0.75, saturation: 0.5, lavis: [{ mode: "screen", couleur: [70, 70, 70], force: 1 }] },
	},
	{
		id: "dore",
		nom: "Doré",
		court: "Doré",
		recette: {
			sepia: 0.25,
			saturation: 1.25,
			luminosite: 1.04,
			lavis: [{ mode: "soft-light", couleur: [255, 190, 60], force: 0.45 }],
		},
	},
	{
		id: "bleute",
		nom: "Mono bleuté",
		court: "Bleuté",
		recette: { niveaux: 1, contraste: 1.1, lavis: [{ mode: "soft-light", couleur: [60, 120, 255], force: 0.65 }] },
	},
];

const PAR_ID = new Map(FILTRES.map((f) => [f.id, f]));

export function filtreParId(id: string | null | undefined): Filtre | null {
	return (id && PAR_ID.get(id)) || null;
}

// ── Réglages « Ajuster » ──

export type IdReglage = "luminosite" | "contraste" | "saturation" | "exposition" | "temperature" | "teinte" | "vignette";

export interface Reglage {
	id: IdReglage;
	nom: string;
	cle: string;
}

export const REGLAGES: readonly Reglage[] = [
	{ id: "luminosite", nom: "Luminosité", cle: "pinceAjusterLuminosite" },
	{ id: "contraste", nom: "Contraste", cle: "pinceAjusterContraste" },
	{ id: "saturation", nom: "Saturation", cle: "pinceAjusterSaturation" },
	{ id: "exposition", nom: "Exposition", cle: "pinceAjusterExposition" },
	{ id: "temperature", nom: "Température", cle: "pinceAjusterTemperature" },
	{ id: "teinte", nom: "Teinte", cle: "pinceAjusterTeinte" },
	{ id: "vignette", nom: "Vignette", cle: "pinceAjusterVignette" },
];

export type ValeursAjuster = Record<IdReglage, number>;

export interface ReglagesClip {
	filtre: string; // identifiant, ou AUCUN
	intensite: number; // 0…100
	ajuster: ValeursAjuster;
}

const borner = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function nombre(v: unknown, defaut: number): number {
	const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
	return Number.isFinite(n) ? n : defaut;
}

/** Réglages lus dans `params` (valeurs inconnues ou hors bornes corrigées). */
export function lireReglages(params: Readonly<Record<string, unknown>> | undefined): ReglagesClip {
	const p = params ?? {};
	const brut = p[CLE_FILTRE];
	const filtre = typeof brut === "string" && PAR_ID.has(brut) ? brut : AUCUN;
	const intensite = Math.round(borner(nombre(p[CLE_INTENSITE], INTENSITE.defaut), INTENSITE.min, INTENSITE.max));
	const ajuster = {} as ValeursAjuster;
	for (const r of REGLAGES) {
		ajuster[r.id] = Math.round(borner(nombre(p[r.cle], 0), BORNES_REGLAGE.min, BORNES_REGLAGE.max));
	}
	return { filtre, intensite, ajuster };
}

export function ajusterNeutre(a: ValeursAjuster): boolean {
	return REGLAGES.every((r) => a[r.id] === 0);
}

// ── Plan de dessin ──

export interface Plan {
	/** Chaîne de `ctx.filter` ("none" si rien). */
	filtre: string;
	lavis: Lavis[];
	/** −1…1 ; 0 = pas de vignette. */
	vignette: number;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const melange = (m: number | undefined, k: number) => 1 + ((m ?? 1) - 1) * k;

function fonctionsCss(f: {
	niveaux?: number;
	sepia?: number;
	saturation?: number;
	contraste?: number;
	luminosite?: number;
	rotation?: number;
}): string[] {
	const out: string[] = [];
	if (f.niveaux && r3(f.niveaux) > 0) out.push(`grayscale(${r3(f.niveaux)})`);
	if (f.sepia && r3(f.sepia) > 0) out.push(`sepia(${r3(f.sepia)})`);
	if (f.saturation !== undefined && r3(f.saturation) !== 1) out.push(`saturate(${r3(Math.max(0, f.saturation))})`);
	if (f.contraste !== undefined && r3(f.contraste) !== 1) out.push(`contrast(${r3(Math.max(0, f.contraste))})`);
	if (f.luminosite !== undefined && r3(f.luminosite) !== 1) out.push(`brightness(${r3(Math.max(0, f.luminosite))})`);
	if (f.rotation && Math.round(f.rotation) !== 0) out.push(`hue-rotate(${Math.round(f.rotation)}deg)`);
	return out;
}

/** Recette d'un préréglage à l'intensité `k` (0…1) : tout glisse du neutre vers la recette. */
export function recetteA(recette: Recette, k: number): Recette {
	const q = borner(k, 0, 1);
	return {
		niveaux: (recette.niveaux ?? 0) * q,
		sepia: (recette.sepia ?? 0) * q,
		saturation: melange(recette.saturation, q),
		contraste: melange(recette.contraste, q),
		luminosite: melange(recette.luminosite, q),
		rotation: (recette.rotation ?? 0) * q,
		lavis: (recette.lavis ?? []).map((l) => ({ ...l, force: l.force * q })),
		vignette: (recette.vignette ?? 0) * q,
	};
}

/**
 * Plan des réglages Ajuster (t = valeur / 100) :
 * - luminosité : brightness(1 + 0,3 t) et un voile (blanc en « screen » si t > 0, noir sinon)
 *   de force 0,12 |t|, qui éclaircit d'abord les ombres (différent de l'exposition) ;
 * - contraste : contrast(1 + 0,6 t) ; saturation : saturate(1 + t) (0 = gris, 2 = double) ;
 * - exposition : brightness(2^t) (± 1 diaphragme) ;
 * - température : aplat orange (chaud) ou bleu (froid) en soft-light, force 0,5 |t| ;
 * - teinte : magenta (t > 0) ou vert (t < 0) en soft-light, force 0,4 |t| ;
 * - vignette : t (bords sombres si positif, clairs si négatif).
 */
function planAjuster(a: ValeursAjuster): { css: string[]; lavis: Lavis[]; vignette: number } {
	const t = (id: IdReglage) => a[id] / 100;
	const css = fonctionsCss({ luminosite: 1 + 0.3 * t("luminosite") });
	css.push(
		...fonctionsCss({
			contraste: 1 + 0.6 * t("contraste"),
			saturation: 1 + t("saturation"),
			luminosite: 2 ** t("exposition"),
		}),
	);
	const lavis: Lavis[] = [];
	const lu = t("luminosite");
	if (lu !== 0) lavis.push({ mode: lu > 0 ? "screen" : "source-over", couleur: lu > 0 ? BLANC : [0, 0, 0], force: 0.12 * Math.abs(lu) });
	const te = t("temperature");
	if (te !== 0) lavis.push({ mode: "soft-light", couleur: te > 0 ? ORANGE : BLEU, force: 0.5 * Math.abs(te) });
	const ti = t("teinte");
	if (ti !== 0) lavis.push({ mode: "soft-light", couleur: ti > 0 ? MAGENTA : VERT, force: 0.4 * Math.abs(ti) });
	return { css, lavis, vignette: t("vignette") };
}

/** Plan de dessin de ces réglages, ou null s'ils ne changent rien. */
export function planDe(reglages: ReglagesClip): Plan | null {
	const filtre = filtreParId(reglages.filtre);
	const k = reglages.intensite / 100;
	const css: string[] = [];
	const lavis: Lavis[] = [];
	let vignette = 0;
	if (filtre && k > 0) {
		const r = recetteA(filtre.recette, k);
		css.push(...fonctionsCss(r));
		lavis.push(...(r.lavis ?? []));
		vignette += r.vignette ?? 0;
	}
	const aj = planAjuster(reglages.ajuster);
	css.push(...aj.css);
	lavis.push(...aj.lavis);
	vignette = r3(borner(vignette + aj.vignette, -1, 1));
	const utiles = lavis.filter((l) => r3(l.force) > 0).map((l) => ({ ...l, force: r3(borner(l.force, 0, 1)) }));
	if (css.length === 0 && utiles.length === 0 && vignette === 0) return null;
	return { filtre: css.length ? css.join(" ") : "none", lavis: utiles, vignette };
}

/** Clé stable d'un plan (le même plan donne la même image : sert au cache du rendu). */
export function clePlan(plan: Plan): string {
	return `${plan.filtre}|${plan.lavis.map((l) => `${l.mode}:${l.couleur.join(",")}:${l.force}`).join(";")}|${plan.vignette}`;
}

// ── Écriture (patches de `params`) ──

export function patchFiltre(id: string, intensite: number): Record<string, unknown> {
	if (!PAR_ID.has(id)) return { [CLE_FILTRE]: AUCUN };
	return { [CLE_FILTRE]: id, [CLE_INTENSITE]: Math.round(borner(intensite, INTENSITE.min, INTENSITE.max)) };
}

export function patchReglage(id: IdReglage, valeur: number): Record<string, unknown> {
	const r = REGLAGES.find((x) => x.id === id);
	if (!r) return {};
	return { [r.cle]: Math.round(borner(valeur, BORNES_REGLAGE.min, BORNES_REGLAGE.max)) };
}

/** Tous les réglages Ajuster remis à 0 (une seule étape). */
export function patchAjusterNeutre(): Record<string, unknown> {
	return Object.fromEntries(REGLAGES.map((r) => [r.cle, 0]));
}

// ── Textes de la barre ──

export function formatSigne(v: number): string {
	const n = Math.round(v);
	return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

/** Rangée de la barre, outil Filtres : nom court du filtre posé, ou null. */
export function resumeFiltre(r: ReglagesClip): string | null {
	const f = filtreParId(r.filtre);
	return f && r.intensite > 0 ? f.court : null;
}

/** Rangée de la barre, outil Ajuster : la valeur si un seul réglage est posé, sinon leur nombre. */
export function resumeAjuster(a: ValeursAjuster): string | null {
	const poses = REGLAGES.filter((r) => a[r.id] !== 0);
	if (poses.length === 0) return null;
	if (poses.length === 1) return formatSigne(a[poses[0].id]);
	return `${poses.length} rég.`;
}
