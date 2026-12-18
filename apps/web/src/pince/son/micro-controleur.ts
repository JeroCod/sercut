/**
 * Session d'enregistrement au micro, hors de tout composant : replier la section ou changer
 * d'onglet ne la perd pas. Les composants ne font qu'afficher `useMicro`. Une prise n'est
 * abandonnée que par « Annuler » ou par un changement de montage.
 */
import { create } from "zustand";

export type PhaseMicro = "repos" | "demande" | "decompte" | "enregistre" | "envoi";

export const MESSAGE_MICRO_REFUSE = "Micro refusé ou absent : autorise le micro pour ce site dans Chrome.";
export const MESSAGE_MONTAGE_CHANGE = "Enregistrement annulé : le montage a changé.";
export const MESSAGE_DUREE_MAX = "Enregistrement arrêté à 10 min.";
export const MESSAGE_MICRO_PERDU =
	"Enregistrement impossible : le micro ne répond plus (débranché ou autorisation retirée). Vérifie le micro dans Chrome puis réessaie.";
/** Durée maximale d'une prise, en secondes. */
export const DUREE_MAX = 600;

export interface EtatMicro {
	phase: PhaseMicro;
	decompte: number;
	ecoule: number;
	niveau: number;
	erreur: string | null;
	info: string | null;
}

export const ETAT_MICRO_VIDE: EtatMicro = { phase: "repos", decompte: 3, ecoule: 0, niveau: 0, erreur: null, info: null };
export const useMicro = create<EtatMicro>()(() => ETAT_MICRO_VIDE);

export interface DepsMicro<T> {
	obtenirMicro(): Promise<MediaStream>;
	nouvelEnregistreur(flux: MediaStream): MediaRecorder;
	/** Jauge de niveau ; rend la fonction qui l'arrête. */
	ouvrirNiveau(flux: MediaStream, surNiveau: (n: number) => void): () => void;
	projetCourant(): string | null;
	/** Encode, envoie et pose la prise ; rend le message à afficher, ou lève une erreur. */
	traiter(morceaux: Blob[], type: string, tete: T, projet: string | null): Promise<string>;
	maintenant(): number;
	/** Minuterie répétée ; rend la fonction qui l'arrête (setInterval par défaut). */
	repeter?(fn: () => void, ms: number): () => void;
}

const repeterParDefaut = (fn: () => void, ms: number) => {
	const t = setInterval(fn, ms);
	return () => clearInterval(t);
};

export function creerControleurMicro<T>(deps: DepsMicro<T>, magasin = useMicro) {
	const maj = (p: Partial<EtatMicro>) => magasin.setState(p);
	let session = 0;
	let flux: MediaStream | null = null;
	let enregistreur: MediaRecorder | null = null;
	let intervalle: (() => void) | null = null;
	const repeter = deps.repeter ?? repeterParDefaut;
	let arretNiveau: (() => void) | null = null;
	let finDecompte: (() => void) | null = null;
	let avertissement = "";

	const surDechargement = (e: BeforeUnloadEvent) => {
		e.preventDefault();
		e.returnValue = "";
	};
	const garde = (actif: boolean) => {
		if (typeof window === "undefined") return;
		if (actif) window.addEventListener("beforeunload", surDechargement);
		else window.removeEventListener("beforeunload", surDechargement);
	};

	/** Tout arrêter : minuterie, décompte, enregistreur, jauge, pistes du micro. */
	function liberer() {
		garde(false);
		intervalle?.();
		intervalle = null;
		finDecompte?.();
		finDecompte = null;
		arretNiveau?.();
		arretNiveau = null;
		const r = enregistreur;
		enregistreur = null;
		if (r && r.state !== "inactive") {
			r.ondataavailable = null;
			r.onstop = null;
			try {
				r.stop();
			} catch {
				/* déjà arrêté */
			}
		}
		for (const p of flux?.getTracks() ?? []) p.stop();
		flux = null;
	}

	function annuler(message = "Enregistrement annulé, rien n'est posé.") {
		if (magasin.getState().phase === "repos") return;
		session++;
		liberer();
		maj({ phase: "repos", niveau: 0, erreur: null, info: message });
	}

	async function demarrer(tete: T): Promise<void> {
		if (magasin.getState().phase !== "repos") return;
		const moi = ++session;
		const actuel = () => session === moi;
		const projet = deps.projetCourant();
		avertissement = "";
		maj({ ...ETAT_MICRO_VIDE, phase: "demande" });
		let micro: MediaStream;
		try {
			micro = await deps.obtenirMicro();
		} catch {
			if (actuel()) maj({ phase: "repos", erreur: MESSAGE_MICRO_REFUSE });
			return;
		}
		if (!actuel()) {
			for (const p of micro.getTracks()) p.stop();
			return;
		}
		flux = micro;
		garde(true);
		try {
			arretNiveau = deps.ouvrirNiveau(micro, (n) => actuel() && maj({ niveau: n }));
		} catch {
			/* sans jauge, l'enregistrement marche quand même */
		}

		maj({ phase: "decompte", decompte: 3 });
		await new Promise<void>((fin) => {
			finDecompte = fin;
			let n = 3;
			intervalle = repeter(() => {
				if (deps.projetCourant() !== projet) return fin();
				n--;
				if (n <= 0) fin();
				else maj({ decompte: n });
			}, 1000);
		});
		intervalle?.();
		intervalle = null;
		finDecompte = null;
		if (!actuel()) return;
		if (deps.projetCourant() !== projet) return annuler(MESSAGE_MONTAGE_CHANGE);

		const morceaux: Blob[] = [];
		// Micro débranché ou autorisation retirée pendant le décompte : `new MediaRecorder` ou
		// `start` lève. Tout est lâché (pistes, garde), message en français, bouton utilisable.
		try {
			const rec = deps.nouvelEnregistreur(micro);
			enregistreur = rec;
			rec.ondataavailable = (ev) => {
				if (ev.data.size > 0) morceaux.push(ev.data);
			};
			rec.onstop = () => void terminer(morceaux, rec.mimeType, tete, projet, actuel);
			rec.start(250);
		} catch {
			session++;
			liberer();
			maj({ phase: "repos", niveau: 0, erreur: MESSAGE_MICRO_PERDU });
			return;
		}
		const debut = deps.maintenant();
		maj({ phase: "enregistre", ecoule: 0 });
		intervalle = repeter(() => {
			if (deps.projetCourant() !== projet) return annuler(MESSAGE_MONTAGE_CHANGE);
			const s = Math.floor((deps.maintenant() - debut) / 1000);
			maj({ ecoule: s });
			if (s >= DUREE_MAX) {
				avertissement = `${MESSAGE_DUREE_MAX} `;
				arreter();
			}
		}, 250);
	}

	/** « Arrêter » : la prise est traitée puis posée à la tête de lecture du clic de départ. */
	function arreter() {
		const r = enregistreur;
		if (r && r.state !== "inactive" && magasin.getState().phase === "enregistre") r.stop();
	}

	async function terminer(morceaux: Blob[], type: string, tete: T, projet: string | null, actuel: () => boolean) {
		// Le micro est lâché tout de suite : le voyant de Chrome s'éteint avant l'envoi. La garde
		// « Quitter la page ? » reste jusqu'à la fin de l'envoi : fermer perdrait la prise.
		liberer();
		if (!actuel()) return;
		garde(true);
		const prefixe = avertissement;
		maj({ phase: "envoi", niveau: 0 });
		try {
			const message = await deps.traiter(morceaux, type, tete, projet);
			maj({ info: prefixe + message, erreur: null });
		} catch (e) {
			maj({ erreur: `Rien n'est posé : ${e instanceof Error ? e.message : e}`, info: prefixe || null });
		} finally {
			garde(false);
			maj({ phase: "repos" });
		}
	}

	return { demarrer, arreter, annuler };
}
