/**
 * Transitions entre deux clips de la piste principale : logique pure (sans éditeur, sans wasm).
 *
 * Modèle (étude REA Videoleap § 3.7, sans en reprendre noms ni visuels) : la transition est
 * portée par le clip SORTANT, dans `params.pinceTransition` (identifiant du type ; absent ou
 * « aucune » = coupe franche) et `params.pinceTransitionDuree` (secondes, 0,2 à 2, défaut 0,5).
 *
 * Rendu sans décaler la timeline : la fenêtre est centrée sur la jonction t, de t − d/2 à
 * t + d/2. Pendant la fenêtre, le clip sortant A continue au-delà de sa fin (matière source
 * suivante si `trimEnd` > 0, sinon figé sur sa dernière image) et le clip entrant B commence
 * en avance (matière précédente si `trimStart` > 0, sinon figé sur sa première image). Le
 * mélange de A et B suit le type et la progression p ∈ [0, 1], adoucie.
 *
 * Les temps sont en ticks (MediaTime d'OpenCut) ; `tps` = ticks par seconde, passé en
 * paramètre pour rester testable hors du navigateur.
 */

export const CLE_TYPE = "pinceTransition";
export const CLE_DUREE = "pinceTransitionDuree";
export const AUCUNE = "aucune";
export const DUREE_MIN = 0.2;
export const DUREE_MAX = 2;
export const DUREE_DEFAUT = 0.5;
/** Deux clips sont jointifs si l'écart est sous ce seuil (secondes). */
export const TOLERANCE_JONCTION = 0.01;
/** Intensité de flou maximale (échelle de l'effet « Flou » d'OpenCut, 0 à 100). */
export const FLOU_MAX = 60;

export type FamilleTransition = "fondu" | "glisser" | "pousser" | "balayage" | "zoom" | "camera" | "autre";

export interface DefinitionTransition {
	id: string;
	nom: string;
	famille: FamilleTransition;
}

/** Catalogue, dans l'ordre des tuiles (« Aucune » vient avant, à part). */
export const TRANSITIONS: readonly DefinitionTransition[] = [
	{ id: "fondu-enchaine", nom: "Fondu enchaîné", famille: "fondu" },
	{ id: "fondu-noir", nom: "Fondu au noir", famille: "fondu" },
	{ id: "fondu-blanc", nom: "Fondu au blanc", famille: "fondu" },
	{ id: "glisser-gauche", nom: "Glisser à gauche", famille: "glisser" },
	{ id: "glisser-droite", nom: "Glisser à droite", famille: "glisser" },
	{ id: "glisser-haut", nom: "Glisser en haut", famille: "glisser" },
	{ id: "glisser-bas", nom: "Glisser en bas", famille: "glisser" },
	{ id: "pousser-gauche", nom: "Pousser à gauche", famille: "pousser" },
	{ id: "pousser-droite", nom: "Pousser à droite", famille: "pousser" },
	{ id: "balayage-gauche", nom: "Balayage à gauche", famille: "balayage" },
	{ id: "balayage-droite", nom: "Balayage à droite", famille: "balayage" },
	{ id: "balayage-haut", nom: "Balayage en haut", famille: "balayage" },
	{ id: "balayage-bas", nom: "Balayage en bas", famille: "balayage" },
	{ id: "zoom-avant", nom: "Zoom avant", famille: "zoom" },
	{ id: "zoom-arriere", nom: "Zoom arrière", famille: "zoom" },
	{ id: "rotation", nom: "Rotation", famille: "autre" },
	{ id: "flou", nom: "Flou", famille: "autre" },
	{ id: "iris", nom: "Iris", famille: "autre" },
	{ id: "camera-file-gauche", nom: "Filé à gauche", famille: "camera" },
	{ id: "camera-file-droite", nom: "Filé à droite", famille: "camera" },
	{ id: "camera-zoom-punch", nom: "Zoom punch", famille: "camera" },
	{ id: "camera-dezoom", nom: "Dézoom", famille: "camera" },
	{ id: "camera-roulis", nom: "Roulis", famille: "camera" },
	{ id: "camera-impact", nom: "Impact", famille: "camera" },
];

const PAR_ID = new Map(TRANSITIONS.map((t) => [t.id, t]));

export function definitionTransition(id: string): DefinitionTransition | null {
	return PAR_ID.get(id) ?? null;
}

const borner = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ── Données du clip sortant ──

export interface TransitionDemandee {
	type: string;
	/** Durée demandée (secondes), bornée à 0,2 … 2. */
	duree: number;
}

/** Transition portée par un clip (params), ou null (absente, « aucune », type inconnu). */
export function lireTransition(params: Readonly<Record<string, unknown>> | undefined): TransitionDemandee | null {
	const type = params?.[CLE_TYPE];
	if (typeof type !== "string" || type === AUCUNE || !PAR_ID.has(type)) return null;
	const brut = Number(params?.[CLE_DUREE]);
	const duree = Number.isFinite(brut) && brut > 0 ? borner(brut, DUREE_MIN, DUREE_MAX) : DUREE_DEFAUT;
	return { type, duree };
}

/** Durée la plus longue permise à une jonction : la moitié du plus court des deux clips, et 2 s. */
export function dureeMaxJonction(dureeA: number, dureeB: number): number {
	return Math.min(DUREE_MAX, Math.min(dureeA, dureeB) / 2);
}

/** Durée réellement rendue (secondes) : demandée, bornée à 0,2 … 2 puis à la moitié du plus court. */
export function dureeEffective(demandee: number, dureeA: number, dureeB: number): number {
	return Math.min(borner(demandee, DUREE_MIN, DUREE_MAX), dureeMaxJonction(dureeA, dureeB));
}

/** Retire la transition d'un jeu de params (copie). */
export function sansTransition<P extends Record<string, unknown>>(params: P): P {
	if (!(CLE_TYPE in params) && !(CLE_DUREE in params)) return params;
	const copie = { ...params };
	delete copie[CLE_TYPE];
	delete copie[CLE_DUREE];
	return copie;
}

// ── Jonctions d'une piste ──

/** Ce qu'il faut d'un élément de la timeline (VideoElement, ImageElement…). */
export interface ClipPiste {
	id: string;
	type: string;
	startTime: number;
	duration: number;
	trimStart: number;
	trimEnd: number;
	retime?: { rate: number };
	hidden?: boolean;
	params: Readonly<Record<string, unknown>>;
}

export interface Jonction<C extends ClipPiste = ClipPiste> {
	sortant: C;
	entrant: C;
	/** Instant de la jonction (ticks) = fin du sortant. */
	temps: number;
}

const VISUELS = new Set(["video", "image"]);

/** Paires de clips visuels jointifs (dans l'ordre), éléments masqués ignorés. */
export function jonctions<C extends ClipPiste>(elements: readonly C[], tps: number): Jonction<C>[] {
	const visibles = elements
		.filter((e) => !e.hidden)
		.slice()
		.sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));
	const resultat: Jonction<C>[] = [];
	for (let i = 0; i + 1 < visibles.length; i++) {
		const a = visibles[i];
		const b = visibles[i + 1];
		if (!VISUELS.has(a.type) || !VISUELS.has(b.type)) continue;
		const fin = a.startTime + a.duration;
		if (Math.abs(b.startTime - fin) > TOLERANCE_JONCTION * tps) continue;
		resultat.push({ sortant: a, entrant: b, temps: fin });
	}
	return resultat;
}

/** Le clip qui suit `id`, jointif, sur cette piste (ou null). */
export function jonctionApres<C extends ClipPiste>(elements: readonly C[], id: string, tps: number): Jonction<C> | null {
	return jonctions(elements, tps).find((j) => j.sortant.id === id) ?? null;
}

// ── Fenêtre et progression ──

export interface Fenetre {
	/** Début et fin de la fenêtre (ticks), centrée sur la jonction. */
	debut: number;
	fin: number;
}

export function fenetre(tempsJonction: number, dureeSecondes: number, tps: number): Fenetre {
	const demi = (dureeSecondes * tps) / 2;
	return { debut: tempsJonction - demi, fin: tempsJonction + demi };
}

/** Progression brute (0 au début de la fenêtre, 1 à la fin), bornée. */
export function progression(temps: number, f: Fenetre): number {
	if (f.fin <= f.debut) return temps < f.debut ? 0 : 1;
	return borner((temps - f.debut) / (f.fin - f.debut), 0, 1);
}

export function dansFenetre(temps: number, f: Fenetre): boolean {
	return temps >= f.debut && temps < f.fin;
}

/** Courbe douce (départ et arrivée lents). */
export function adoucir(p: number): number {
	const x = borner(p, 0, 1);
	return x * x * (3 - 2 * x);
}

/** Rôle d'un clip dans une transition rendue (rangé sur son nœud de rendu). */
export interface RoleTransition extends Fenetre {
	role: "sortant" | "entrant";
	type: string;
}

export interface TransitionRendue extends Fenetre {
	type: string;
	sortantId: string;
	entrantId: string;
	temps: number;
	/** Durée rendue (secondes), après bornes. */
	duree: number;
}

/**
 * Transitions à rendre sur une piste : une par jonction dont le clip sortant porte un type,
 * durée bornée à la moitié du plus court des deux clips. Rôles par identifiant de clip (un
 * clip peut être entrant d'une jonction et sortant de la suivante).
 */
export function transitionsDePiste(
	elements: readonly ClipPiste[],
	tps: number,
): { transitions: TransitionRendue[]; roles: Map<string, RoleTransition[]> } {
	const transitions: TransitionRendue[] = [];
	const roles = new Map<string, RoleTransition[]>();
	const ajouter = (id: string, r: RoleTransition) => {
		const liste = roles.get(id);
		if (liste) liste.push(r);
		else roles.set(id, [r]);
	};
	for (const j of jonctions(elements, tps)) {
		const demande = lireTransition(j.sortant.params);
		if (!demande) continue;
		const duree = dureeEffective(demande.duree, j.sortant.duration / tps, j.entrant.duration / tps);
		// Moins d'une demi-image à 60 i/s : rien à rendre.
		if (duree * tps < tps / 120) continue;
		const f = fenetre(j.temps, duree, tps);
		transitions.push({ ...f, type: demande.type, sortantId: j.sortant.id, entrantId: j.entrant.id, temps: j.temps, duree });
		ajouter(j.sortant.id, { ...f, role: "sortant", type: demande.type });
		ajouter(j.entrant.id, { ...f, role: "entrant", type: demande.type });
	}
	return { transitions, roles };
}

/** Rôle actif à cet instant (au plus un : les fenêtres d'un clip ne se chevauchent pas). */
export function roleActif(roles: readonly RoleTransition[] | undefined, temps: number): RoleTransition | null {
	if (!roles) return null;
	return roles.find((r) => dansFenetre(temps, r)) ?? null;
}

// ── Temps source pendant la fenêtre ──

export interface ClipSource {
	startTime: number;
	duration: number;
	trimStart: number;
	trimEnd: number;
	/** Vitesse (retime), 1 par défaut. */
	vitesse?: number;
}

/**
 * Temps source (ticks) du clip à l'instant `temps` de la timeline, y compris hors du clip :
 * - dans le clip : comme OpenCut (trimStart + temps du clip × vitesse) ;
 * - après la fin : la matière suit tant qu'il en reste (trimEnd), puis l'image se fige sur la
 *   dernière ; sans matière, figée sur la dernière image affichée (fin − une image) ;
 * - avant le début : la matière précède tant qu'il y en a (trimStart), sinon première image.
 * `image` = durée d'une image de la timeline (ticks), pour ne jamais viser la fin exacte.
 */
export function tempsSource(clip: ClipSource, temps: number, image: number): number {
	const v = clip.vitesse && clip.vitesse > 0 ? clip.vitesse : 1;
	const tClip = temps - clip.startTime;
	const brut = clip.trimStart + tClip * v;
	if (tClip < 0) return Math.max(0, brut);
	if (tClip >= clip.duration) {
		const dernier = clip.trimStart + clip.duration * v + Math.max(0, clip.trimEnd) - image * v;
		const figeFin = clip.trimStart + Math.max(0, clip.duration - image) * v;
		return Math.min(brut, Math.max(dernier, figeFin));
	}
	return brut;
}

/** Instant (ticks) borné à l'intérieur du clip, pour ses animations et images clés. */
export function tempsDansClip(clip: { startTime: number; duration: number }, temps: number): number {
	const fin = clip.startTime + clip.duration;
	return borner(temps, clip.startTime, Math.max(clip.startTime, fin - 1));
}

// ── Mélange ──

export type MasqueTransition =
	/** Rectangle visible, en fractions de l'image (0…1). */
	| { forme: "rect"; x0: number; y0: number; x1: number; y1: number }
	/** Disque visible centré en (cx, cy) ; r = 1 couvre toute l'image (demi-diagonale). */
	| { forme: "cercle"; cx: number; cy: number; r: number };

export interface Melange {
	visible: boolean;
	/** Multiplie l'opacité du clip. */
	opacite: number;
	/** Décalage, en fraction de la largeur (dx) et de la hauteur (dy) de l'image ; y vers le bas. */
	dx: number;
	dy: number;
	/** Multiplie l'échelle. */
	echelle: number;
	/** Ajoutée à la rotation (degrés). */
	rotation: number;
	/** Flou ajouté (intensité 0…100 de l'effet « Flou »). */
	flou: number;
	masque: MasqueTransition | null;
}

export const NEUTRE: Melange = Object.freeze({
	visible: true,
	opacite: 1,
	dx: 0,
	dy: 0,
	echelle: 1,
	rotation: 0,
	flou: 0,
	masque: null,
}) as Melange;

const avec = (m: Partial<Melange>): Melange => ({ ...NEUTRE, ...m });

/**
 * Fondu : B (au-dessus) apparaît de 0 à 1 ; A reste plein jusqu'au milieu puis s'efface, pour
 * que rien de A ne reste visible à la fin, même si les deux clips n'ont pas le même cadre.
 */
const opaciteFondu = (role: "sortant" | "entrant", e: number) =>
	role === "entrant" ? e : Math.min(1, 2 * (1 - e));

/**
 * Paramètres de mélange d'un clip pour un type, son rôle et la progression brute p. Le clip
 * entrant est dessiné au-dessus du sortant (ordre de la piste).
 */
export function melange(type: string, role: "sortant" | "entrant", p: number): Melange {
	const e = adoucir(p);
	const entrant = role === "entrant";
	switch (type) {
		case "fondu-enchaine":
			return avec({ opacite: opaciteFondu(role, e) });
		case "fondu-noir":
		case "fondu-blanc":
			// A jusqu'au milieu, B ensuite ; le voile de couleur fait le reste (voile()).
			return avec({ visible: entrant ? e >= 0.5 : e < 0.5 });
		case "glisser-gauche":
			return entrant ? avec({ dx: 1 - e }) : NEUTRE;
		case "glisser-droite":
			return entrant ? avec({ dx: -(1 - e) }) : NEUTRE;
		case "glisser-haut":
			return entrant ? avec({ dy: 1 - e }) : NEUTRE;
		case "glisser-bas":
			return entrant ? avec({ dy: -(1 - e) }) : NEUTRE;
		case "pousser-gauche":
			return avec({ dx: entrant ? 1 - e : -e });
		case "pousser-droite":
			return avec({ dx: entrant ? -(1 - e) : e });
		case "balayage-droite":
			return entrant ? avec({ masque: { forme: "rect", x0: 0, y0: 0, x1: e, y1: 1 } }) : NEUTRE;
		case "balayage-gauche":
			return entrant ? avec({ masque: { forme: "rect", x0: 1 - e, y0: 0, x1: 1, y1: 1 } }) : NEUTRE;
		case "balayage-bas":
			return entrant ? avec({ masque: { forme: "rect", x0: 0, y0: 0, x1: 1, y1: e } }) : NEUTRE;
		case "balayage-haut":
			return entrant ? avec({ masque: { forme: "rect", x0: 0, y0: 1 - e, x1: 1, y1: 1 } }) : NEUTRE;
		case "zoom-avant":
			// Tout grandit : A grossit en partant, B arrive de plus petit.
			return avec({ echelle: entrant ? 0.5 + 0.5 * e : 1 + e, opacite: opaciteFondu(role, e) });
		case "zoom-arriere":
			// Tout rapetisse : A recule, B arrive de plus grand.
			return avec({ echelle: entrant ? 2 - e : 1 - 0.5 * e, opacite: opaciteFondu(role, e) });
		case "rotation":
			return entrant
				? avec({ rotation: -180 * (1 - e), echelle: 0.4 + 0.6 * e, opacite: opaciteFondu(role, e) })
				: avec({ rotation: 180 * e, echelle: 1 - 0.6 * e, opacite: opaciteFondu(role, e) });
		case "flou":
			return avec({ flou: FLOU_MAX * (entrant ? 1 - e : e), opacite: opaciteFondu(role, e) });
		case "iris":
			return entrant ? avec({ masque: { forme: "cercle", cx: 0.5, cy: 0.5, r: e } }) : NEUTRE;
		case "camera-file-gauche": {
			// Whip pan vers la gauche : sortant file à gauche (dx négatif croissant), entrant arrive de droite.
			const flou = FLOU_MAX * 0.6 * Math.abs(Math.sin(Math.PI * e));
			return entrant
				? avec({ dx: 0.4 * (1 - e), flou, opacite: opaciteFondu(role, e) })
				: avec({ dx: -e, flou, opacite: opaciteFondu(role, e) });
		}
		case "camera-file-droite": {
			// Whip pan vers la droite : sens inversé.
			const flou = FLOU_MAX * 0.6 * Math.abs(Math.sin(Math.PI * e));
			return entrant
				? avec({ dx: -0.4 * (1 - e), flou, opacite: opaciteFondu(role, e) })
				: avec({ dx: e, flou, opacite: opaciteFondu(role, e) });
		}
		case "camera-zoom-punch": {
			// Sortant grossit en s'effaçant, entrant part zoomé et revient à 1 ; flou fort au début.
			const flou = FLOU_MAX * 0.8 * (1 - e);
			return entrant
				? avec({ echelle: 1.3 - 0.3 * e, flou, opacite: opaciteFondu(role, e) })
				: avec({ echelle: 1 + 0.3 * e, flou, opacite: opaciteFondu(role, e) });
		}
		case "camera-dezoom": {
			// Sortant rétrécit, entrant arrive de grand (1.3) vers 1 ; léger flou.
			const flou = FLOU_MAX * 0.3 * Math.abs(Math.sin(Math.PI * e));
			return entrant
				? avec({ echelle: 1.3 - 0.3 * e, flou, opacite: opaciteFondu(role, e) })
				: avec({ echelle: 1 - 0.3 * e, flou, opacite: opaciteFondu(role, e) });
		}
		case "camera-roulis": {
			// Roulis sinusoïdal : part de 0, pointe ~15°, revient à 0 ; léger flou au pic.
			const rot = 15 * Math.sin(Math.PI * e);
			const flou = FLOU_MAX * 0.3 * Math.abs(Math.sin(Math.PI * e));
			return avec({ rotation: rot, flou, opacite: opaciteFondu(role, e) });
		}
		case "camera-impact": {
			// Secousse oscillante dont l'amplitude décroît ; bref flou.
			const amp = 0.03 * (1 - e) * Math.sin(e * 25);
			const flou = FLOU_MAX * 0.4 * (1 - e);
			return avec({ dx: amp, dy: amp * 0.5, flou, opacite: opaciteFondu(role, e) });
		}
		default:
			return NEUTRE;
	}
}

/** Voile de couleur au-dessus des deux clips (fondus au noir et au blanc), ou null. */
export function voile(type: string, p: number): { couleur: string; opacite: number } | null {
	if (type !== "fondu-noir" && type !== "fondu-blanc") return null;
	const e = adoucir(p);
	return { couleur: type === "fondu-noir" ? "#000000" : "#ffffff", opacite: e < 0.5 ? 2 * e : 2 * (1 - e) };
}

// ── Suppression d'un clip entrant ──

/**
 * Après une suppression sur une piste : un clip qui portait une transition vers un clip
 * supprimé la perd (sinon elle se reporterait sur le clip suivant si la piste se resserre).
 * Rend la nouvelle liste (mêmes objets si rien ne change).
 */
export function oublierTransitionsOrphelines<C extends ClipPiste>(avant: readonly C[], apres: readonly C[], tps: number): C[] {
	const restants = new Set(apres.map((e) => e.id));
	const aOublier = new Set(
		jonctions(avant, tps)
			.filter((j) => restants.has(j.sortant.id) && !restants.has(j.entrant.id) && lireTransition(j.sortant.params))
			.map((j) => j.sortant.id),
	);
	if (aOublier.size === 0) return apres as C[];
	return apres.map((e) => (aOublier.has(e.id) ? { ...e, params: sansTransition({ ...e.params }) } : e));
}
