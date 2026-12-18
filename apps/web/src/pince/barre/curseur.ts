/**
 * Curseur unique de la barre rapide : logique pure (sans React ni éditeur).
 *
 * Une échelle décrit un réglage : bornes, valeur par défaut, pas, et sa forme.
 * - unipolaire : remplissage depuis la gauche (opacité, volume, intensité) ;
 * - bipolaire : neutre au centre, remplissage depuis le centre (vitesse, réglages −100…100).
 * La position du curseur va de 0 (gauche) à 1 (droite).
 */

export type FormeEchelle = "unipolaire" | "bipolaire";

export interface Echelle {
	forme: FormeEchelle;
	min: number;
	max: number;
	/** Valeur du double-clic (et du centre pour une échelle bipolaire). */
	defaut: number;
	/** Pas d'arrondi de la valeur et d'une flèche du clavier. */
	pas: number;
	/** Bipolaire seulement : chaque moitié suit une échelle logarithmique (vitesse 0,25× · 1× · 4×). */
	log?: boolean;
}

const borner = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function arrondirAuPas(valeur: number, pas: number): number {
	if (!(pas > 0)) return valeur;
	const n = Math.round(valeur / pas) * pas;
	// Corrige les 0,30000000000000004 de l'arithmétique flottante.
	const decimales = Math.max(0, Math.ceil(-Math.log10(pas)));
	return Number(n.toFixed(decimales));
}

/** Valeur → position (0…1). */
export function valeurVersPosition(e: Echelle, valeur: number): number {
	const v = borner(valeur, e.min, e.max);
	if (e.forme === "unipolaire") {
		return e.max === e.min ? 0 : (v - e.min) / (e.max - e.min);
	}
	const c = e.defaut;
	if (v === c) return 0.5;
	if (v < c) {
		const t = e.log ? Math.log(v / e.min) / Math.log(c / e.min) : (v - e.min) / (c - e.min);
		return 0.5 * borner(t, 0, 1);
	}
	const t = e.log ? Math.log(v / c) / Math.log(e.max / c) : (v - c) / (e.max - c);
	return 0.5 + 0.5 * borner(t, 0, 1);
}

/** Position (0…1) → valeur arrondie au pas, bornée. */
export function positionVersValeur(e: Echelle, position: number): number {
	const p = borner(position, 0, 1);
	let v: number;
	if (e.forme === "unipolaire") {
		v = e.min + p * (e.max - e.min);
	} else {
		const c = e.defaut;
		if (p === 0.5) {
			v = c;
		} else if (p < 0.5) {
			const t = p / 0.5;
			v = e.log ? e.min * (c / e.min) ** t : e.min + t * (c - e.min);
		} else {
			const t = (p - 0.5) / 0.5;
			v = e.log ? c * (e.max / c) ** t : c + t * (e.max - c);
		}
	}
	return borner(arrondirAuPas(v, e.pas), e.min, e.max);
}

/** Zone remplie du rail, en fractions de la largeur : depuis la gauche ou depuis le centre. */
export function remplissage(e: Echelle, position: number): { debut: number; fin: number } {
	const p = borner(position, 0, 1);
	if (e.forme === "unipolaire") return { debut: 0, fin: p };
	return p < 0.5 ? { debut: p, fin: 0.5 } : { debut: 0.5, fin: p };
}

/**
 * Aimantation : près du neutre (±3 %) ou des bouts (±1 %), la position colle au repère.
 * Le neutre est le centre d'une échelle bipolaire, ou la position de la valeur par défaut.
 */
export function aimanter(e: Echelle, position: number): number {
	const p = borner(position, 0, 1);
	const neutre = e.forme === "bipolaire" ? 0.5 : valeurVersPosition(e, e.defaut);
	if (Math.abs(p - neutre) <= 0.03) return neutre;
	if (p <= 0.01) return 0;
	if (p >= 0.99) return 1;
	return p;
}

/**
 * Valeur après une touche du clavier (flèches : un pas ; Pg préc./suiv. : dix pas ;
 * Début/Fin : bornes). null si la touche ne concerne pas le curseur.
 * Une échelle logarithmique avance d'un pas de position (1 %) pour rester régulière.
 */
export function valeurApresTouche(e: Echelle, valeur: number, touche: string): number | null {
	const grand = touche === "PageUp" || touche === "PageDown";
	const sens =
		touche === "ArrowRight" || touche === "ArrowUp" || touche === "PageUp"
			? 1
			: touche === "ArrowLeft" || touche === "ArrowDown" || touche === "PageDown"
				? -1
				: 0;
	if (touche === "Home") return e.min;
	if (touche === "End") return e.max;
	if (sens === 0) return null;
	const n = grand ? 10 : 1;
	if (e.log) {
		const p = valeurVersPosition(e, valeur) + sens * n * 0.01;
		const v = positionVersValeur(e, p);
		// Toujours bouger d'au moins un pas, même là où l'arrondi écrase le déplacement.
		if (v === valeur) return borner(arrondirAuPas(valeur + sens * e.pas, e.pas), e.min, e.max);
		return v;
	}
	return borner(arrondirAuPas(valeur + sens * n * e.pas, e.pas), e.min, e.max);
}

// ── Affichage ─────────────────────────────────────────────────────────────

const nombreFr = (v: number, decimales: number) =>
	v.toLocaleString("fr-FR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

/** « 100 », « 50 ». */
export function formatEntier(v: number): string {
	return nombreFr(Math.round(v), 0);
}

/** « 1× », « 0,25× », « 2,5× ». */
export function formatVitesse(v: number): string {
	const arrondi = Math.round(v * 100) / 100;
	const decimales = Number.isInteger(arrondi) ? 0 : Number.isInteger(arrondi * 10) ? 1 : 2;
	return `${nombreFr(arrondi, decimales)}×`;
}

// ── Volume : pourcentage affiché ↔ décibels du moteur ──────────────────────

/** Bornes du moteur d'OpenCut (timeline/audio-constants.ts), recopiées pour rester pur. */
export const VOLUME_DB_MIN = -60;
export const VOLUME_DB_MAX = 20;

/** 100 % = 0 dB ; 200 % ≈ +6 dB ; 0 % = le plancher du moteur (silence). */
export function pourcentVersDb(pourcent: number): number {
	if (!(pourcent > 0)) return VOLUME_DB_MIN;
	const db = 20 * Math.log10(pourcent / 100);
	return borner(db, VOLUME_DB_MIN, VOLUME_DB_MAX);
}

export function dbVersPourcent(db: number): number {
	if (!Number.isFinite(db) || db <= VOLUME_DB_MIN) return 0;
	return Math.round(100 * 10 ** (db / 20));
}

// ── Échelles des outils de base ────────────────────────────────────────────

export const ECHELLE_OPACITE: Echelle = { forme: "unipolaire", min: 0, max: 100, defaut: 100, pas: 1 };
export const ECHELLE_VOLUME: Echelle = { forme: "unipolaire", min: 0, max: 200, defaut: 100, pas: 1 };
export const ECHELLE_VITESSE: Echelle = {
	forme: "bipolaire",
	min: 0.25,
	max: 4,
	defaut: 1,
	pas: 0.01,
	log: true,
};
/** Pour les réglages des tâches suivantes (Ajuster : −100…100, neutre 0). */
export const ECHELLE_REGLAGE: Echelle = { forme: "bipolaire", min: -100, max: 100, defaut: 0, pas: 1 };
