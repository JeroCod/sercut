/**
 * Créer un son par le studio depuis l'onglet Audio : demande (`POST /api/generations`), attente
 * (lecture de la galerie), prix (`GET /api/prix`) et catalogue (`GET /api/modeles`). Chaque
 * création lancée ici est une génération ordinaire : elle apparaît aussi dans la Galerie pince.
 * Le calage d'une voix et la coupe d'une musique sont des calculs purs (secondes).
 */
import { lireJson } from "../api/client";
import { type Generation, listerGenerations } from "../api/generations";

export type SorteCreee = "voix" | "musique" | "bruitage";
/** Sortes que `creerGeneration` sait demander : les trois sons, plus les sous-titres. */
export type SorteDemandee = SorteCreee | "transcription";

export interface DemandeCreation {
	sorte: SorteDemandee;
	modele: string;
	prompt: string;
	reglages: Record<string, unknown>;
	/** Médias d'entrée {nom: identifiant de média} (sous-titres : `source`). */
	entrees?: Record<string, number>;
	/** Identifiant d'intention (8 à 64 caractères [A-Za-z0-9_-]) : une demande répétée n'est lancée qu'une fois. */
	intention: string;
	/** Plafond (prix de `GET /api/prix`), jamais le prix annoncé : le studio refuse au-delà. */
	prixMax?: string;
}

export function creerGeneration(d: DemandeCreation): Promise<{ id: number }> {
	const corps: Record<string, unknown> = {
		sorte: d.sorte,
		modele: d.modele,
		prompt: d.prompt,
		reglages: d.reglages,
		intention: d.intention,
	};
	if (d.entrees) corps.entrees = d.entrees;
	if (d.prixMax) corps.prix_max = d.prixMax;
	return lireJson<{ id: number }>("/api/generations", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(corps),
	});
}

const ETATS_FINAUX = new Set(["faite", "echec"]);
/**
 * Lectures ratées d'affilée tolérées (réseau, redémarrage du studio) avant d'abandonner
 * l'attente : avec la reprise bornée (`delaiReprise`, 2 s doublées jusqu'à 30 s), environ 11 min.
 */
export const RATES_MAX = 25;
/** Lectures d'affilée sans la création (retirée de la galerie) avant d'abandonner l'attente. */
const ABSENCES_MAX = 5;

function abandon(): DOMException {
	return new DOMException("attente arrêtée", "AbortError");
}

/** Délai avant la lecture suivante après `rates` lectures ratées d'affilée : doublé, au plus 15 intervalles. */
export function delaiReprise(rates: number, intervalle: number): number {
	return intervalle * Math.min(15, 2 ** Math.max(0, rates - 1));
}

/** La création a échoué au studio, ou a été retirée de la galerie : rien n'est posé. */
export class EchecGeneration extends Error {
	constructor(message: string) {
		super(message);
		this.name = "EchecGeneration";
	}
}

/** Studio injoignable trop longtemps : l'attente s'arrête, la création payée continue. */
export class AttentePerdue extends Error {
	constructor(readonly id: number) {
		super(`Studio injoignable : la création n° ${id} continue et arrivera dans la Galerie pince.`);
		this.name = "AttentePerdue";
	}
}

const messageDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Ce que le panneau affiche quand l'attente ou la pose de la création `id` (demande déjà
 * acceptée, donc payée) s'arrête sur `e`. Jamais d'invitation à relancer : ce serait payer deux fois.
 */
export function issueApresDemande(e: unknown, id: number): { erreur: string } | { info: string } {
	if (e instanceof DOMException && e.name === "AbortError") {
		return { info: `Attente arrêtée. La création n° ${id} continue au studio : elle arrivera dans la Galerie pince.` };
	}
	if (e instanceof EchecGeneration) return { erreur: `Rien n'est posé : ${e.message}` };
	if (e instanceof AttentePerdue) return { erreur: e.message };
	return { erreur: `Création n° ${id} faite mais non posée (${messageDe(e)}) : elle est dans la Galerie pince.` };
}

/**
 * Lit la galerie toutes les `intervalle` ms (2 s) jusqu'à ce que la création `id` soit faite
 * (rendue) ou en échec (rejet `EchecGeneration` avec le message du studio). Une lecture ratée
 * (réseau coupé, studio redémarré) est retentée avec un délai doublé et borné (`delaiReprise`) ;
 * `surReseau(true)` à la première, `surReseau(false)` au retour. Après `RATES_MAX` lectures
 * ratées d'affilée : rejet `AttentePerdue`. `signal` arrête l'attente, pas la génération : elle
 * continue au studio et arrive dans la galerie.
 */
export function attendreGeneration(
	id: number,
	signal: AbortSignal,
	surEtat: (g: Generation) => void,
	intervalle = 2000,
	surReseau?: (perdu: boolean) => void,
): Promise<Generation> {
	return new Promise<Generation>((resoudre, rejeter) => {
		let minuterie: ReturnType<typeof setTimeout> | null = null;
		let rates = 0;
		let absences = 0;
		const finir = () => {
			if (minuterie) clearTimeout(minuterie);
			signal.removeEventListener("abort", surAbandon);
		};
		const surAbandon = () => {
			finir();
			rejeter(abandon());
		};
		if (signal.aborted) {
			rejeter(abandon());
			return;
		}
		signal.addEventListener("abort", surAbandon);

		const lire = async () => {
			minuterie = null;
			let g: Generation | undefined;
			try {
				// Page qui commence à la création, comme la page Générer : elle est en tête.
				g = (await listerGenerations({ avant: id + 1 })).generations.find((x) => x.id === id);
				if (rates > 0 && !signal.aborted) surReseau?.(false);
				rates = 0;
				absences = g ? 0 : absences + 1;
				if (absences >= ABSENCES_MAX && !signal.aborted) {
					finir();
					rejeter(new EchecGeneration("Création introuvable dans la galerie (retirée ?)."));
					return;
				}
			} catch {
				rates += 1;
				if (signal.aborted) return;
				if (rates === 1) surReseau?.(true);
				if (rates >= RATES_MAX) {
					finir();
					rejeter(new AttentePerdue(id));
					return;
				}
				minuterie = setTimeout(() => void lire(), delaiReprise(rates, intervalle));
				return;
			}
			if (signal.aborted) return;
			if (g) {
				surEtat(g);
				if (ETATS_FINAUX.has(g.etat)) {
					finir();
					if (g.etat === "faite") resoudre(g);
					else rejeter(new EchecGeneration(g.message || `la création n° ${id} a échoué`));
					return;
				}
			}
			minuterie = setTimeout(() => void lire(), intervalle);
		};
		minuterie = setTimeout(() => void lire(), intervalle);
	});
}

/**
 * Vitesse qui cale une voix de `dureeSource` secondes sur `dureeCible` secondes, si elle reste
 * entre 0,5× et 2× (au-delà la voix devient inécoutable) ; sinon null (posée sans calage).
 */
export function rapportCalage(dureeSource: number, dureeCible: number): number | null {
	if (!(dureeSource > 0) || !(dureeCible > 0) || !Number.isFinite(dureeSource) || !Number.isFinite(dureeCible)) {
		return null;
	}
	const r = dureeSource / dureeCible;
	return r >= 0.5 && r <= 2 ? r : null;
}

/**
 * Durée posée d'une musique : coupée à la fin du film s'il en reste au moins 1 s après la tête
 * de lecture, sinon entière.
 */
export function dureeMusique(tete: number, finFilm: number, dureeSource: number): number {
	const reste = finFilm - tete;
	return reste >= 1 ? Math.min(dureeSource, reste) : dureeSource;
}

// ── Catalogue et prix ───────────────────────────────────────────────────────

/** Fiche d'un modèle audio (`GET /api/modeles?sorte=`). */
export interface ModeleAudio {
	id: string;
	nom: string;
	/** Plafond par défaut (texte décimal). */
	prix: string;
	plafonds: string[];
	/** Musique : prix habituel d'un morceau. */
	indicatif?: string;
	/** Voix : voix proposées, plage de vitesse [min, max] ou null. */
	voix?: string[];
	vitesse?: [number | null, number | null] | null;
}

export async function chargerModelesAudio(sorte: SorteDemandee): Promise<ModeleAudio[]> {
	const d = await lireJson<{ modeles: ModeleAudio[] }>(`/api/modeles?sorte=${encodeURIComponent(sorte)}`);
	return d.modeles;
}

/** Prix annoncé (`GET /api/prix`) : pour l'audio, le plafond choisi. Texte décimal. */
export async function lirePrix(sorte: SorteDemandee, modele: string, plafond: string): Promise<string> {
	const q = new URLSearchParams({ sorte, modele });
	if (plafond) q.set("plafond", plafond);
	const d = await lireJson<{ prix: string }>(`/api/prix?${q}`);
	return d.prix;
}

/** Centimes d'une borne haute, arrondis au centime supérieur, en décimal exact (comme le studio). */
function centimesSup(p: string): number {
	const m = /^(\d+)(?:\.(\d+))?$/.exec(String(p).trim());
	if (!m) return Math.ceil(Number(p) * 100 - 1e-9);
	const dec = m[2] || "";
	return Number(m[1]) * 100 + Number(`${dec}00`.slice(0, 2)) + (/[1-9]/.test(dec.slice(2)) ? 1 : 0);
}

/** « 0,25 $ » (borne haute : centime supérieur). */
export function montant(p: string): string {
	const c = centimesSup(p);
	return `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")} $`;
}

/** « 0,04 $ » : prix annoncé, arrondi au centime (comme `dollars` de la page Générer). */
export function dollars(p: string): string {
	return `${Number(p).toFixed(2).replace(".", ",")} $`;
}

/**
 * Texte du bouton Générer et ligne en dessous. Prix annoncé (musique) : « ≈ » dans le bouton,
 * plafond dessous ; sinon le plafond dans le bouton. Le plafond reste ce qui est envoyé en `prix_max`.
 */
export function libellePrix(prix: string, indicatif?: string): { bouton: string; sous: string | null } {
	if (indicatif) return { bouton: `Générer · ≈ ${dollars(indicatif)}`, sous: `au plus ${montant(prix)}` };
	return { bouton: `Générer · ${montant(prix)}`, sous: null };
}

/** Identifiant d'intention : 8 à 64 caractères [A-Za-z0-9_-]. */
export function nouvelleIntention(): string {
	const c = globalThis.crypto;
	if (c && typeof c.randomUUID === "function") return c.randomUUID();
	return (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 40);
}
