/**
 * Aperçu allégé : taille à laquelle le décodeur livre les images vidéo à l'aperçu.
 *
 * Mesuré sur le Mac de Jérôme (2016, Intel HD 400) : envoyer une image 1080p à la carte
 * graphique prend 54 ms, l'aperçu se figeait. Le moteur ne se sert de la taille de la source
 * que pour ses proportions (il l'agrandit à sa place) : une image décodée plus petite s'affiche
 * au même endroit, seulement moins détaillée. L'export, lui, décode toujours en pleine taille.
 *
 * « Auto » : le plus petit palier qui couvre la taille réelle de l'aperçu à l'écran, puis un
 * palier de moins à chaque fois que la lecture n'arrive pas à suivre (2 s de suite sous 75 %
 * de la cadence du projet).
 */

export type Choix = "auto" | "max" | "1080" | "720" | "540" | "360";
export const CLE_APERCU = "pince.apercu";
/** Grand côté décodé de chaque palier, du plus léger au plus fin. */
export const PALIERS = [640, 960, 1280, 1920] as const;
const COTE_DU_CHOIX: Record<Exclude<Choix, "auto" | "max">, number> = {
	"360": 640,
	"540": 960,
	"720": 1280,
	"1080": 1920,
};
export const LIBELLES: Record<Choix, string> = {
	auto: "Auto",
	max: "Pleine taille",
	"1080": "1080p",
	"720": "720p",
	"540": "540p",
	"360": "360p",
};
const SEUIL_LENT = 0.75;
const SECONDES_LENTES = 2;

let choix: Choix | null = null;
let exports = 0;
let palierEcran = 2; // avant la première mesure de l'écran : 720p
let plafond = PALIERS.length - 1;
let lentes = 0;
const abonnes = new Set<() => void>();

function prevenir() {
	for (const f of abonnes) f();
}

export function surChangement(f: () => void): () => void {
	abonnes.add(f);
	return () => abonnes.delete(f);
}

export function lireChoix(): Choix {
	if (choix === null) {
		try {
			const v = localStorage.getItem(CLE_APERCU);
			choix = v && v in LIBELLES ? (v as Choix) : "auto";
		} catch {
			choix = "auto";
		}
	}
	return choix;
}

export function ecrireChoix(c: Choix): void {
	choix = c;
	plafond = PALIERS.length - 1;
	lentes = 0;
	try {
		localStorage.setItem(CLE_APERCU, c);
	} catch {}
	prevenir();
}

export function debutExport(): void {
	exports++;
}

export function finExport(): void {
	exports = Math.max(0, exports - 1);
}

export function exportEnCours(): boolean {
	return exports > 0;
}

/** Grand côté auquel décoder la vidéo ; `null` : pleine taille (export, ou choix « Pleine »). */
export function coteDecodage(): number | null {
	if (exports > 0) return null;
	const c = lireChoix();
	if (c === "max") return null;
	if (c !== "auto") return COTE_DU_CHOIX[c];
	return PALIERS[Math.min(palierEcran, plafond)];
}

/** Taille de l'aperçu à l'écran, en pixels réels (CSS × densité). */
export function regleEcran(grandCotePx: number): void {
	let i = PALIERS.findIndex((p) => p >= grandCotePx);
	if (i < 0) i = PALIERS.length - 1;
	if (i !== palierEcran) {
		palierEcran = i;
		if (lireChoix() === "auto") prevenir();
	}
}

/** Une seconde de lecture : `images` composées, pour un projet à `ipsProjet` images/s. */
export function signalerSeconde(images: number, ipsProjet: number): void {
	if (lireChoix() !== "auto" || ipsProjet <= 0) return;
	if (images < SEUIL_LENT * ipsProjet) {
		lentes++;
		const actuel = Math.min(palierEcran, plafond);
		if (lentes >= SECONDES_LENTES && actuel > 0) {
			plafond = actuel - 1;
			lentes = 0;
			prevenir();
		}
	} else {
		lentes = 0;
	}
}

/** Libellé de ce que l'aperçu utilise vraiment (« Auto · 540p »). */
export function libelleEffectif(): string {
	const c = lireChoix();
	if (c !== "auto") return LIBELLES[c];
	const cote = coteDecodage();
	const nom = Object.entries(COTE_DU_CHOIX).find(([, v]) => v === cote)?.[0];
	return `Auto · ${nom ? `${nom}p` : "pleine"}`;
}

/** Pour les tests. */
export function _reinitialiser(): void {
	choix = null;
	exports = 0;
	palierEcran = 2;
	plafond = PALIERS.length - 1;
	lentes = 0;
	abonnes.clear();
}
