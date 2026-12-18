/**
 * Animations d'un clip (entrée, sortie, générale) : logique pure (sans éditeur, sans wasm).
 *
 * Données dans `element.params` (étude REA Videoleap, sans en reprendre noms ni visuels) :
 * - `pinceAnimEntree` (type) et `pinceAnimEntreeDuree` (s, 0,2 à 3, défaut 0,5) ;
 * - `pinceAnimSortie` et `pinceAnimSortieDuree` (mêmes bornes) ;
 * - `pinceAnimGenerale` (type, en boucle sur tout le clip) et `pinceAnimGeneraleDuree`
 *   (période, s, 0,5 à 4, défaut 1,5).
 * Absent ou « aucune » = pas d'animation. Aucune image clé n'est créée : l'effet est calculé
 * au rendu, au temps local du clip, puis appliqué APRÈS les images clés (opacité multipliée,
 * décalage ajouté, échelle multipliée, rotation ajoutée).
 *
 * Sens des noms : celui du mouvement vu à l'écran. En entrée, « Glisser à gauche » arrive par
 * la droite en allant vers la gauche ; en sortie, il part vers la gauche. Une sortie est
 * l'entrée du sens opposé jouée à l'envers (sortie « Zoom arrière » = entrée « Zoom avant »
 * à rebours).
 *
 * Unités : temps en secondes ; décalages en fraction de l'image (dx × largeur, dy × hauteur du
 * projet) ; rotation en degrés ; flou sur l'échelle de l'effet « Flou » d'OpenCut (0 à 100).
 */

export const CLE_ENTREE = "pinceAnimEntree";
export const CLE_ENTREE_DUREE = "pinceAnimEntreeDuree";
export const CLE_SORTIE = "pinceAnimSortie";
export const CLE_SORTIE_DUREE = "pinceAnimSortieDuree";
export const CLE_GENERALE = "pinceAnimGenerale";
export const CLE_GENERALE_DUREE = "pinceAnimGeneraleDuree";
export const AUCUNE = "aucune";

export type Sens = "entree" | "generale" | "sortie";

export const CLES: Record<Sens, { type: string; duree: string }> = {
	entree: { type: CLE_ENTREE, duree: CLE_ENTREE_DUREE },
	generale: { type: CLE_GENERALE, duree: CLE_GENERALE_DUREE },
	sortie: { type: CLE_SORTIE, duree: CLE_SORTIE_DUREE },
};

export interface Bornes {
	min: number;
	max: number;
	defaut: number;
}

export const BORNES: Record<Sens, Bornes> = {
	entree: { min: 0.2, max: 3, defaut: 0.5 },
	sortie: { min: 0.2, max: 3, defaut: 0.5 },
	generale: { min: 0.5, max: 4, defaut: 1.5 },
};

/** Intensité de flou au départ d'une entrée « Flou » (échelle de l'effet Flou d'OpenCut). */
export const FLOU_MAX = 60;

export interface DefinitionAnimation {
	id: string;
	nom: string;
}

/** Entrée et sortie : même liste (« Aucune » vient avant, à part). */
export const ANIMATIONS_ES: readonly DefinitionAnimation[] = [
	{ id: "fondu", nom: "Fondu" },
	{ id: "zoom-avant", nom: "Zoom avant" },
	{ id: "zoom-arriere", nom: "Zoom arrière" },
	{ id: "glisser-gauche", nom: "Glisser à gauche" },
	{ id: "glisser-droite", nom: "Glisser à droite" },
	{ id: "glisser-haut", nom: "Glisser en haut" },
	{ id: "glisser-bas", nom: "Glisser en bas" },
	{ id: "rotation", nom: "Rotation" },
	{ id: "rebond", nom: "Rebond" },
	{ id: "flou", nom: "Flou" },
];

export const ANIMATIONS_GENERALES: readonly DefinitionAnimation[] = [
	{ id: "pulsation", nom: "Pulsation" },
	{ id: "balancement", nom: "Balancement" },
	{ id: "flottement", nom: "Flottement" },
	{ id: "rotation-lente", nom: "Rotation lente" },
	{ id: "battement", nom: "Battement" },
];

export function catalogue(sens: Sens): readonly DefinitionAnimation[] {
	return sens === "generale" ? ANIMATIONS_GENERALES : ANIMATIONS_ES;
}

export function nomAnimation(sens: Sens, id: string): string | null {
	return catalogue(sens).find((a) => a.id === id)?.nom ?? null;
}

const borner = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ── Lecture des params ──

export interface AnimationPosee {
	type: string;
	/** Entrée, sortie : durée effective (s). Générale : période (s). */
	duree: number;
}

export interface AnimationsClip {
	entree: AnimationPosee | null;
	sortie: AnimationPosee | null;
	generale: AnimationPosee | null;
}

function lireUne(params: Readonly<Record<string, unknown>> | undefined, sens: Sens): AnimationPosee | null {
	const type = params?.[CLES[sens].type];
	if (typeof type !== "string" || type === AUCUNE || !nomAnimation(sens, type)) return null;
	const b = BORNES[sens];
	const brut = Number(params?.[CLES[sens].duree]);
	return { type, duree: Number.isFinite(brut) && brut > 0 ? borner(brut, b.min, b.max) : b.defaut };
}

/**
 * Animations portées par un clip, ou null s'il n'en a aucune. Avec `dureeClip` (s), l'entrée
 * et la sortie sont bornées : leur somme ne dépasse pas la durée du clip (réduites dans la
 * même proportion).
 */
export function lireAnimations(
	params: Readonly<Record<string, unknown>> | undefined,
	dureeClip?: number,
): AnimationsClip | null {
	const entree = lireUne(params, "entree");
	const sortie = lireUne(params, "sortie");
	const generale = lireUne(params, "generale");
	if (!entree && !sortie && !generale) return null;
	if (dureeClip !== undefined && Number.isFinite(dureeClip)) {
		const D = Math.max(0, dureeClip);
		const somme = (entree?.duree ?? 0) + (sortie?.duree ?? 0);
		if (somme > D) {
			const k = somme > 0 ? D / somme : 0;
			if (entree) entree.duree *= k;
			if (sortie) sortie.duree *= k;
		}
	}
	return { entree, sortie, generale };
}

/** Durée la plus longue du curseur pour un sens (s, au dixième inférieur), selon le clip et l'autre bord. */
export function dureeMaxCurseur(sens: Sens, dureeClip: number, autreBord: number): number {
	const b = BORNES[sens];
	if (sens === "generale") return b.max;
	const max = Math.min(b.max, dureeClip - autreBord);
	return Math.max(b.min, Math.floor(max * 10 + 1e-6) / 10);
}

// ── Effet ──

export interface Effet {
	/** Décalage, en fraction de la largeur et de la hauteur de l'image. */
	dx: number;
	dy: number;
	echelle: number;
	/** Degrés, sens horaire. */
	rotation: number;
	opacite: number;
	/** 0 à 100, échelle de l'effet Flou d'OpenCut. */
	flou: number;
}

export const NEUTRE: Readonly<Effet> = Object.freeze({ dx: 0, dy: 0, echelle: 1, rotation: 0, opacite: 1, flou: 0 });

/** Composition de deux effets (décalages et rotations ajoutés, échelles et opacités multipliées). */
export function composer(a: Effet, b: Effet): Effet {
	return {
		dx: a.dx + b.dx,
		dy: a.dy + b.dy,
		echelle: a.echelle * b.echelle,
		rotation: a.rotation + b.rotation,
		opacite: a.opacite * b.opacite,
		flou: Math.max(a.flou, b.flou),
	};
}

export function estNeutre(e: Effet): boolean {
	return (
		Math.abs(e.dx) < 1e-9 &&
		Math.abs(e.dy) < 1e-9 &&
		Math.abs(e.echelle - 1) < 1e-9 &&
		Math.abs(e.rotation) < 1e-9 &&
		Math.abs(e.opacite - 1) < 1e-9 &&
		e.flou < 1e-9
	);
}

// ── Courbes ──

export const douce = (q: number) => q * q * (3 - 2 * q);
export const sortieCubique = (q: number) => 1 - (1 - q) ** 3;
export const entreeCubique = (q: number) => q ** 3;
/** Arrivée avec rebonds (retombe trois fois, de moins en moins haut). */
export function rebondi(q: number): number {
	const n = 7.5625;
	const d = 2.75;
	if (q < 1 / d) return n * q * q;
	if (q < 2 / d) return n * (q - 1.5 / d) ** 2 + 0.75;
	if (q < 2.5 / d) return n * (q - 2.25 / d) ** 2 + 0.9375;
	return n * (q - 2.625 / d) ** 2 + 0.984375;
}
/** Départ avec un petit élan dans l'autre sens (valeurs négatives au début). */
export function elan(q: number): number {
	const c1 = 1.70158;
	return (c1 + 1) * q ** 3 - c1 * q * q;
}

/**
 * État « loin » d'une animation (quantité 1) : à t = 0 pour une entrée, à la fin pour une
 * sortie. Entre les deux, l'effet est interpolé depuis le neutre par la quantité a.
 */
function etatLoin(sens: "entree" | "sortie", type: string): Partial<Effet> {
	const s = sens === "entree" ? 1 : -1;
	switch (type) {
		case "fondu":
			return { opacite: 0 };
		case "zoom-avant":
			return sens === "entree" ? { echelle: 0.3 } : { echelle: 1.8, opacite: 0 };
		case "zoom-arriere":
			return sens === "entree" ? { echelle: 1.8, opacite: 0 } : { echelle: 0.3 };
		case "glisser-gauche":
			return { dx: s };
		case "glisser-droite":
			return { dx: -s };
		case "glisser-haut":
			return { dy: s };
		case "glisser-bas":
			return { dy: -s };
		case "rotation":
			return { rotation: -180 * s, echelle: 0.5, opacite: 0 };
		case "rebond":
			// Entrée : tombe d'en haut et rebondit. Sortie : petit élan, puis tombe en bas.
			return sens === "entree" ? { dy: -0.6 } : { dy: 1 };
		case "flou":
			return { flou: FLOU_MAX, opacite: 0 };
		default:
			return {};
	}
}

function interpoler(loin: Partial<Effet>, a: number): Effet {
	const e = loin.echelle ?? 1;
	return {
		dx: (loin.dx ?? 0) * a,
		dy: (loin.dy ?? 0) * a,
		echelle: Math.max(0, 1 + (e - 1) * a),
		rotation: (loin.rotation ?? 0) * a,
		opacite: borner(1 - (1 - (loin.opacite ?? 1)) * a, 0, 1),
		flou: Math.max(0, (loin.flou ?? 0) * a),
	};
}

/** Quantité restante d'une entrée à la progression q ∈ [0, 1] (1 au début, 0 à la fin). */
export function quantiteEntree(type: string, q: number): number {
	const x = borner(q, 0, 1);
	if (type === "rebond") return 1 - rebondi(x);
	if (type === "fondu" || type === "flou") return 1 - douce(x);
	return 1 - sortieCubique(x);
}

/** Quantité d'une sortie à la progression q ∈ [0, 1] (0 au début, 1 à la fin). */
export function quantiteSortie(type: string, q: number): number {
	const x = borner(q, 0, 1);
	if (type === "rebond") return elan(x);
	if (type === "fondu" || type === "flou") return douce(x);
	return entreeCubique(x);
}

export function effetEntree(type: string, q: number): Effet {
	return interpoler(etatLoin("entree", type), quantiteEntree(type, q));
}

export function effetSortie(type: string, q: number): Effet {
	return interpoler(etatLoin("sortie", type), quantiteSortie(type, q));
}

const bosse = (x: number, debut: number, largeur: number) =>
	x >= debut && x <= debut + largeur ? Math.sin((Math.PI * (x - debut)) / largeur) ** 2 : 0;

/** Effet général au temps t (s) du clip, période P (s). Neutre à t = 0 pour chaque type. */
export function effetGeneral(type: string, t: number, periode: number): Effet {
	const P = Math.max(1e-3, periode);
	const phase = (((t / P) % 1) + 1) % 1;
	const onde = Math.sin(2 * Math.PI * phase);
	switch (type) {
		case "pulsation":
			return { ...NEUTRE, echelle: 1 + 0.08 * ((1 - Math.cos(2 * Math.PI * phase)) / 2) };
		case "balancement":
			return { ...NEUTRE, rotation: 5 * onde };
		case "flottement":
			return { ...NEUTRE, dy: -0.025 * onde, dx: 0.008 * Math.sin(4 * Math.PI * phase) };
		case "rotation-lente":
			// Un huitième de tour par période (un tour en 12 s à la période par défaut).
			return { ...NEUTRE, rotation: (45 * t) / P };
		case "battement":
			// Deux battements rapprochés puis un repos, comme un cœur.
			return { ...NEUTRE, echelle: 1 + 0.07 * (bosse(phase, 0, 0.14) + 0.6 * bosse(phase, 0.22, 0.14)) };
		default:
			return { ...NEUTRE };
	}
}

/**
 * Effet total d'un clip à son temps local t (s), durée D (s). `anims` vient de
 * `lireAnimations(params, D)` (durées déjà bornées). Entrée, sortie et générale se composent.
 */
export function effetAuTemps(anims: AnimationsClip | null | undefined, t: number, D: number): Effet {
	if (!anims) return { ...NEUTRE };
	let e: Effet = { ...NEUTRE };
	const { entree, sortie, generale } = anims;
	if (entree && entree.duree > 0) e = composer(e, effetEntree(entree.type, t / entree.duree));
	if (sortie && sortie.duree > 0) e = composer(e, effetSortie(sortie.type, (t - (D - sortie.duree)) / sortie.duree));
	if (generale) e = composer(e, effetGeneral(generale.type, t, generale.duree));
	return e;
}

// ── Application à l'état résolu d'OpenCut ──

export interface TransformationPlane {
	position: { x: number; y: number };
	scaleX: number;
	scaleY: number;
	rotate: number;
}

/**
 * Transformation après les images clés + effet : décalage en pixels du projet (fraction ×
 * largeur/hauteur), échelle multipliée, rotation ajoutée.
 */
export function transformer<T extends TransformationPlane>(t: T, e: Effet, projet: { width: number; height: number }): T {
	return {
		...t,
		position: { x: t.position.x + e.dx * projet.width, y: t.position.y + e.dy * projet.height },
		scaleX: t.scaleX * e.echelle,
		scaleY: t.scaleY * e.echelle,
		rotate: t.rotate + e.rotation,
	};
}

/** Patch de params pour poser (ou retirer, type « aucune ») une animation. */
export function patchAnimation(sens: Sens, type: string, duree: number): Record<string, unknown> {
	if (type === AUCUNE) return { [CLES[sens].type]: AUCUNE };
	const b = BORNES[sens];
	return { [CLES[sens].type]: type, [CLES[sens].duree]: Math.round(borner(duree, b.min, b.max) * 100) / 100 };
}

/** Texte court pour la barre : initiales des animations posées (« E·G·S »), ou null. */
export function resumeAnimations(anims: AnimationsClip | null): string | null {
	if (!anims) return null;
	const parts = [anims.entree && "E", anims.generale && "G", anims.sortie && "S"].filter(Boolean);
	return parts.length ? parts.join("·") : null;
}

/** Retire l'animation d'un bord (entrée ou sortie) d'un jeu de params (copie). */
export function sansAnimationBord<P extends Record<string, unknown>>(params: P, sens: "entree" | "sortie"): P {
	const { type, duree } = CLES[sens];
	if (!(type in params) && !(duree in params)) return params;
	const copie = { ...params };
	delete copie[type];
	delete copie[duree];
	return copie;
}
