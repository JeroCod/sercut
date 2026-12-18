// Gain pince d'un clip : fondus d'entrée/sortie et atténuation (ducking).
// Pur : multiplie le gain linéaire calculé par OpenCut (aperçu, forme d'onde et export
// passent tous par `resolveEffectiveAudioGain`, donc restent identiques).
// Les temps sont en secondes locales au clip : 0 = début du clip sur la timeline,
// même référence que `element.duration`. C'est le temps de la timeline (après retime), pas
// le temps source : les fondus suivent la longueur du clip sur la timeline et les plages
// d'atténuation suivent la place des voix sur la timeline.
import type { ParamValues } from "@/params";

export const CLE_FONDU_ENTREE = "pinceFonduEntree";
export const CLE_FONDU_SORTIE = "pinceFonduSortie";
export const CLE_ATTENUATION = "pinceAttenuation";

export interface Attenuation {
	db: number;
	rampe: number;
	plages: [number, number][];
}

export function fonduMax(dureeClip: number): number {
	return Math.min(5, Math.max(0, dureeClip));
}

function nombre(v: unknown): number {
	return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/** Lecture d'un texte d'atténuation. */
function decoderAttenuation(brut: string): Attenuation | null {
	try {
		const a = JSON.parse(brut) as Partial<Attenuation> | null;
		if (!a || typeof a !== "object") return null;
		if (typeof a.db !== "number" || !Number.isFinite(a.db)) return null;
		if (!Array.isArray(a.plages)) return null;
		const plages: [number, number][] = [];
		for (const p of a.plages) {
			if (
				Array.isArray(p) &&
				p.length === 2 &&
				Number.isFinite(p[0]) &&
				Number.isFinite(p[1]) &&
				p[1] > p[0]
			) {
				plages.push([p[0], p[1]]);
			}
		}
		const rampe =
			typeof a.rampe === "number" && Number.isFinite(a.rampe) && a.rampe >= 0
				? a.rampe
				: 0.3;
		if (plages.length === 0) return null;
		return { db: Math.min(0, a.db), rampe, plages };
	} catch {
		return null;
	}
}

// L'export et le mixage des sous-titres lisent le gain à chaque échantillon : le texte est
// décodé une fois par valeur, pas une fois par échantillon (revue finale du lot son, I4). La
// lecture est partagée : ne jamais la modifier (copier ses plages, comme `recalerPlages`). La
// fonction reste pure : même texte, même résultat.
const CACHE_MAX = 64;
/** Lecture et niveau linéaire (10^(db/20)), calculés une fois par texte. */
interface Lue {
	a: Attenuation;
	niveau: number;
}
const cacheAttenuation = new Map<string, Lue | null>();

function lire(params: ParamValues): Lue | null {
	const brut = params[CLE_ATTENUATION];
	if (typeof brut !== "string" || brut === "") return null;
	const connue = cacheAttenuation.get(brut);
	if (connue !== undefined) return connue;
	const a = decoderAttenuation(brut);
	const lue = a ? { a, niveau: 10 ** (a.db / 20) } : null;
	if (cacheAttenuation.size >= CACHE_MAX) cacheAttenuation.clear();
	cacheAttenuation.set(brut, lue);
	return lue;
}

export function lireAttenuation(params: ParamValues): Attenuation | null {
	return lire(params)?.a ?? null;
}

export function ecrireAttenuation(a: Attenuation): string {
	return JSON.stringify({ db: a.db, rampe: a.rampe, plages: a.plages });
}

/**
 * Plages d'atténuation après une coupe : décalées de `-decalage` secondes (le nouveau début du
 * clip), rognées à `[0, duree]`, vides retirées.
 */
export function recalerPlages(
	plages: readonly (readonly [number, number])[],
	decalage: number,
	duree: number,
): [number, number][] {
	const out: [number, number][] = [];
	for (const [debut, fin] of plages) {
		const d = Math.max(0, debut - decalage);
		const f = Math.min(duree, fin - decalage);
		if (f > d) out.push([d, f]);
	}
	return out;
}

/**
 * Params avec l'atténuation recalée (voir `recalerPlages`) ; sans plus aucune plage, le
 * réglage est retiré. Rien à recaler : le même objet.
 */
export function avecAttenuationRecalee<P extends Record<string, unknown>>(
	params: P,
	decalage: number,
	duree: number,
): P {
	const a = lireAttenuation(params as ParamValues);
	if (!a) return params;
	const plages = recalerPlages(a.plages, decalage, duree);
	const out: Record<string, unknown> = { ...params };
	if (plages.length === 0) delete out[CLE_ATTENUATION];
	else out[CLE_ATTENUATION] = ecrireAttenuation({ ...a, plages });
	return out as P;
}

/**
 * Gain pince des deux parties d'un clip scindé (`gauche`, `droite` : secondes de timeline de
 * chaque partie) :
 * - partie gauche : garde le fondu d'entrée, perd le fondu de sortie ;
 * - partie droite : perd le fondu d'entrée, garde le fondu de sortie ;
 * - « garder seulement » une partie (trim) : les deux fondus restent ;
 * - chaque fondu gardé est borné par `fonduMax` de sa partie ;
 * - l'atténuation est rognée à la partie ; à droite, recalée de la durée gauche.
 */
export function gainScission<P extends Record<string, unknown>>(
	params: P,
	partie: "gauche" | "droite" | "gauche-seule" | "droite-seule",
	temps: { gauche: number; droite: number },
): P {
	if (!aDesReglagesPince(params as ParamValues)) return params;
	const droite = partie === "droite" || partie === "droite-seule";
	const duree = droite ? temps.droite : temps.gauche;
	const out: Record<string, unknown> = { ...params };
	const garder = (cle: string, gardee: boolean) => {
		const v = nombre(out[cle]);
		if (!gardee || v <= 0) delete out[cle];
		else out[cle] = Math.min(fonduMax(duree), v);
	};
	garder(CLE_FONDU_ENTREE, partie !== "droite");
	garder(CLE_FONDU_SORTIE, partie !== "gauche");
	return avecAttenuationRecalee(out, droite ? temps.gauche : 0, duree) as P;
}

/**
 * Réglages de gain pince valides d'un clip (fondus > 0, atténuation lisible), à recopier
 * tels quels : le son extrait d'une vidéo garde ainsi ses fondus et son atténuation.
 */
export function paramsGainPince(params: ParamValues): Record<string, number | string> {
	const out: Record<string, number | string> = {};
	for (const cle of [CLE_FONDU_ENTREE, CLE_FONDU_SORTIE]) {
		if (nombre(params[cle]) > 0) out[cle] = nombre(params[cle]);
	}
	if (lireAttenuation(params) !== null) out[CLE_ATTENUATION] = params[CLE_ATTENUATION] as string;
	return out;
}

export function aDesReglagesPince(params: ParamValues): boolean {
	return (
		nombre(params[CLE_FONDU_ENTREE]) > 0 ||
		nombre(params[CLE_FONDU_SORTIE]) > 0 ||
		lireAttenuation(params) !== null
	);
}

function facteurAttenuation({ a, niveau }: Lue, t: number): number {
	const { rampe, plages } = a;
	let facteur = 1;
	for (let i = 0; i < plages.length; i++) {
		const debut = plages[i][0];
		const fin = plages[i][1];
		let f: number;
		if (t >= debut && t <= fin) f = niveau;
		else if (rampe > 0 && t >= debut - rampe && t < debut) {
			f = 1 - ((1 - niveau) * (t - (debut - rampe))) / rampe;
		} else if (rampe > 0 && t > fin && t <= fin + rampe) {
			f = niveau + ((1 - niveau) * (t - fin)) / rampe;
		} else f = 1;
		if (f < facteur) facteur = f;
	}
	return facteur;
}

export function facteurPince(
	params: ParamValues,
	tempsLocal: number,
	dureeClip: number,
): number {
	const max = fonduMax(dureeClip);
	const entree = Math.min(max, Math.max(0, nombre(params[CLE_FONDU_ENTREE])));
	const sortie = Math.min(max, Math.max(0, nombre(params[CLE_FONDU_SORTIE])));
	let f = 1;
	if (entree > 0) f = Math.min(f, tempsLocal / entree);
	if (sortie > 0) f = Math.min(f, (dureeClip - tempsLocal) / sortie);
	const lue = lire(params);
	if (lue) f *= facteurAttenuation(lue, tempsLocal);
	return Math.min(1, Math.max(0, f));
}

/**
 * Début d'un clip rogné (accroche du pipeline de mise à jour d'OpenCut) : quand `startTime` et
 * `trimStart` changent ensemble, l'atténuation est recalée sur le nouveau début (décalage =
 * déplacement du début sur la timeline) et rognée à la nouvelle durée. Les fondus restent : un
 * trim garde ses fondus (bornés au calcul par `fonduMax`). Rien à faire : le même élément.
 */
export function paramsTrimDebut<
	E extends { startTime: number; trimStart: number; duration: number; params: Record<string, unknown> },
>({ element, avant, ticksParSeconde }: { element: E; avant: E; ticksParSeconde: number }): E {
	if (element.trimStart === avant.trimStart || element.startTime === avant.startTime) return element;
	const params = avecAttenuationRecalee(
		element.params,
		(element.startTime - avant.startTime) / ticksParSeconde,
		element.duration / ticksParSeconde,
	);
	return params === element.params ? element : { ...element, params };
}
