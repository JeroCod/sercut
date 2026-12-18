/**
 * Sous-titres par pince, hors de tout composant (comme `micro-controleur.ts`) : changer
 * d'onglet pendant « Transcription en cours… » ne perd pas l'attente, et le bouton revenu
 * montre toujours l'attente en cours. Le composant (`sous-titres-panneau.tsx`) ne fait
 * qu'afficher `useSousTitres`.
 *
 * Argent :
 * - une seule transcription à la fois (un second clic est ignoré) ;
 * - réponse du studio incertaine (réseau, 5xx) : intention et son déjà envoyé gardés, un nouvel
 *   essai ne relance pas de seconde demande ;
 * - studio injoignable après l'acceptation : un nouveau clic reprend l'attente de la même
 *   transcription (déjà payée) ;
 * - montage changé avant la pose : rien n'est posé, la transcription est dans la galerie.
 */
import { create } from "zustand";
import type { EditorCore } from "@/core";
import { reponseIncertaine } from "../api/client";
import { AttentePerdue, EchecGeneration, nouvelleIntention } from "./creer";
import { type DepsSousTitres, MontageChange, type SuiviSousTitres, sousTitresParPince } from "./sous-titres";

export interface EtatSousTitres {
	/** Texte de l'étape en cours, ou null au repos. */
	etat: string | null;
	erreur: string | null;
	info: string | null;
	/** Transcription acceptée (payée) dont l'attente a été perdue : un clic la reprend. */
	reprise: number | null;
}

export const ETAT_SOUS_TITRES_VIDE: EtatSousTitres = { etat: null, erreur: null, info: null, reprise: null };
export const useSousTitres = create<EtatSousTitres>()(() => ETAT_SOUS_TITRES_VIDE);

export interface ReglagesSousTitres {
	modele: string;
	langue: string;
	/** Prix annoncé (`GET /api/prix`), envoyé en `prix_max`. */
	plafond: string;
}

export interface DepsControleurSousTitres {
	editeur(): EditorCore;
	projetCourant(): string | null;
	deps?: DepsSousTitres;
}

const messageDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function creerControleurSousTitres(d: DepsControleurSousTitres, magasin = useSousTitres) {
	const maj = (p: Partial<EtatSousTitres>) => magasin.setState(p);
	let controleur: AbortController | null = null;
	/** Transcription en suspens (réponse incertaine ou attente perdue), pour ces réglages et ce montage. */
	let suspens: { cle: string; suivi: SuiviSousTitres } | null = null;

	const cleDe = (r: ReglagesSousTitres, projet: string | null) =>
		JSON.stringify([r.modele, r.langue, r.plafond, projet]);

	/** Transcription déjà payée qu'un clic reprendrait avec ces réglages, ou null. */
	function reprisePour(r: ReglagesSousTitres): number | null {
		const s = suspens;
		return s && s.suivi.id !== undefined && s.cle === cleDe(r, d.projetCourant()) ? s.suivi.id : null;
	}

	async function lancer(r: ReglagesSousTitres): Promise<void> {
		if (magasin.getState().etat !== null) return;
		const projet = d.projetCourant();
		const cle = cleDe(r, projet);
		if (!suspens || suspens.cle !== cle) suspens = { cle, suivi: { intention: nouvelleIntention() } };
		const suivi = suspens.suivi;
		const c = new AbortController();
		controleur = c;
		maj({
			etat: suivi.id !== undefined ? `Reprise de la transcription n° ${suivi.id}…` : "Préparation…",
			erreur: null,
			info: null,
			reprise: null,
		});
		try {
			const n = await sousTitresParPince(
				d.editeur(),
				{ ...r, signal: c.signal, surEtat: (etat) => maj({ etat }), suivi, projet },
				{ projetCourant: d.projetCourant, ...d.deps },
			);
			suspens = null;
			maj({ etat: null, info: `${n} sous-titre${n > 1 ? "s" : ""} posé${n > 1 ? "s" : ""} sur une nouvelle piste.` });
		} catch (e) {
			const id = suivi.id;
			if (id === undefined) {
				// Rien n'est accepté par le studio. Réponse incertaine à la demande : tout est gardé
				// pour le nouvel essai. Sinon (son, envoi, refus net), on repartira de zéro.
				const demandee = suivi.media !== undefined;
				if (demandee && reponseIncertaine(e)) {
					maj({
						etat: null,
						erreur: `Réponse du studio incertaine (${messageDe(e)}). Réessaie : la même demande ne sera lancée qu'une fois.`,
					});
				} else {
					suspens = null;
					maj({
						etat: null,
						erreur: demandee ? `Refusé par le studio : ${messageDe(e)}` : `Rien n'est posé : ${messageDe(e)}`,
					});
				}
			} else if (e instanceof MontageChange) {
				suspens = null;
				maj({ etat: null, info: e.message });
			} else if (e instanceof DOMException && e.name === "AbortError") {
				suspens = null;
				maj({ etat: null, info: "Attente arrêtée. La transcription continue au studio : elle arrivera dans la Galerie pince." });
			} else if (e instanceof EchecGeneration) {
				suspens = null;
				maj({ etat: null, erreur: `Rien n'est posé : ${e.message}` });
			} else if (e instanceof AttentePerdue || reponseIncertaine(e)) {
				// Acceptée et payée, studio injoignable : un nouveau clic reprend la même transcription.
				const debut =
					e instanceof AttentePerdue
						? `Studio injoignable : la transcription n° ${id} continue et arrivera dans la Galerie pince.`
						: `Transcription n° ${id} non posée (${messageDe(e)}) : elle est dans la Galerie pince.`;
				maj({ etat: null, erreur: `${debut} Un nouveau clic la reprend sans payer à nouveau.`, reprise: id });
			} else {
				suspens = null;
				maj({ etat: null, erreur: `Transcription n° ${id} non posée (${messageDe(e)}) : elle est dans la Galerie pince.` });
			}
		} finally {
			if (controleur === c) controleur = null;
		}
	}

	function annuler(): void {
		controleur?.abort();
	}

	return { lancer, annuler, reprisePour };
}
