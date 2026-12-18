/**
 * Restauration d'un montage dans l'éditeur ouvert, puis rechargement. Logique pure : l'éditeur,
 * le stockage et la page sont passés en dépendances.
 *
 * L'éditeur est bloqué pendant toute la restauration (`bloquer` : un voile qui prend clics,
 * touches et dépôts, avec « Annuler ») : aucune retouche, donc aucune sauvegarde, aucun envoi,
 * aucun changement d'état venu de cet onglet.
 * 1. Tout est téléchargé d'abord, en mémoire seulement (`preparer`) : la copie locale et son
 *    empreinte ne bougent pas.
 * 2. Puis tout est écrit d'un bloc (`ecrire`) : médias, liens, projet du serveur, synchro.
 * 3. Puis la sauvegarde d'OpenCut est arrêtée et la page recharge, sans question (`recharger`).
 *    Le voile reste : si le rechargement est arrêté, on ne retouche pas une page périmée.
 * Toute sortie avant le rechargement (« Annuler », erreur, éditeur quitté, VPN coupé) retire
 * le voile et ne laisse rien d'écrit ; la sauvegarde n'a jamais été mise en pause.
 * Garde-fous : un export qui part n'est jamais coupé ; une restauration à la fois par montage
 * (`VerrousRestauration`) ; abandon sur un vrai signe seulement (synchro changée, conflit
 * ouvert) ; projet changé en mémoire sans geste (fin d'une inversion) : conflit, rien écrit.
 */
import { decisionRestauration } from "./logique";

/** Le voile posé sur l'éditeur pendant une restauration. */
export interface Blocage {
	/** Coupé par « Annuler » ou à la sortie de l'éditeur. */
	signal: AbortSignal;
	annule: () => boolean;
	progres: (fait: number, total: number) => void;
	/** Passe au message « Rechargement… » (le voile reste). */
	rechargement: () => void;
	retirer: () => void;
}

export interface DependancesRestauration<P> {
	/** Montage à restaurer. */
	id: string;
	/** Faux pour « Garder la version du serveur » choisi par l'utilisateur. */
	automatique: boolean;
	/** Contenu de la copie jugée inchangée à la décision (au clic pour le choix). */
	contenuDecision: string;
	/** Une restauration à la fois par montage. */
	verrous: VerrousRestauration;
	/** Projet ouvert dans l'éditeur (null : aucun). */
	projetActif: () => string | null;
	/** Contenu du projet en mémoire (`empreinteContenu`). */
	contenuMemoire: () => string | null;
	/** L'éditeur de ce montage est encore là (pas démonté). */
	vivant: () => boolean;
	envoiOccupe: () => boolean;
	/** Une sauvegarde d'OpenCut attend ou tourne. */
	sauvegardeEnAttente: () => boolean;
	/** Un export part vers le studio, ou un rendu raté est gardé : la page ne doit pas partir. */
	exportGarde: () => boolean;
	/** Version de la synchro locale (`pince-serveur`). */
	versionSynchro: () => number;
	/** L'état du montage est « Conflit ». */
	enConflit: () => boolean;
	bloquer: () => Blocage;
	preparer: (signal: AbortSignal, progres: (fait: number, total: number) => void) => Promise<P | null>;
	/** Libère ce qui a été préparé sans être écrit. */
	oublier: (p: P) => void;
	/** Écrit tout d'un bloc ; rend de quoi tout remettre comme avant. */
	ecrire: (p: P) => Promise<() => Promise<void>>;
	/** Enregistre le projet en mémoire (après une écriture défaite). */
	marquerSale: () => void;
	/** Arrête la sauvegarde d'OpenCut : la page s'en va, plus rien ne doit réécrire la copie. */
	arreterSauvegarde: () => void;
	/** Relance la sauvegarde d'OpenCut après une écriture défaite ou en échec. */
	reprendreSauvegarde: () => void;
	/** Pose la marque du toast et recharge, sans question « Quitter le site ? ». */
	recharger: () => void;
	conflit: () => void;
}

export type IssueRestauration = "recharge" | "conflit" | "ignore" | "abandon" | "annule" | "echec";

/** Droit de restaurer un montage, rendu à la sortie ; `annule` : un choix de l'utilisateur l'a repris. */
export interface JetonRestauration {
	annule: boolean;
	rendre: () => void;
}

/**
 * Une restauration à la fois par montage. Une restauration automatique ne prend pas un
 * montage déjà tenu ; un choix de l'utilisateur (« Garder la version du serveur ») reprend le
 * droit, et l'automatique en cours abandonne à sa prochaine étape sans rien écrire.
 */
export class VerrousRestauration {
	private tenus = new Map<string, JetonRestauration>();

	prendre(id: string, preempter: boolean): JetonRestauration | null {
		const avant = this.tenus.get(id);
		if (avant && !preempter) return null;
		if (avant) avant.annule = true;
		const jeton: JetonRestauration = {
			annule: false,
			rendre: () => {
				if (this.tenus.get(id) === jeton) this.tenus.delete(id);
			},
		};
		this.tenus.set(id, jeton);
		return jeton;
	}
}

export async function restaurerPuisRecharger<P>(d: DependancesRestauration<P>): Promise<IssueRestauration> {
	const jeton = d.verrous.prendre(d.id, !d.automatique);
	if (!jeton) return "abandon";
	let bloc: Blocage | null = null;
	const fin = <T extends IssueRestauration>(issue: T): T => {
		bloc?.retirer();
		jeton.rendre();
		return issue;
	};
	const ici = () => !jeton.annule && d.vivant() && d.projetActif() === d.id;
	const change = () => d.contenuMemoire() !== d.contenuDecision;

	if (!ici()) return fin("abandon");
	if (d.exportGarde()) return fin("ignore");
	if (d.automatique) {
		const decision = decisionRestauration({
			envoiOccupe: d.envoiOccupe() || d.sauvegardeEnAttente(),
			contenuDecision: d.contenuDecision,
			contenuMemoire: d.contenuMemoire(),
		});
		if (decision === "ignorer") return fin("ignore");
		if (decision === "conflit") {
			d.conflit();
			return fin("conflit");
		}
	}
	const version = d.versionSynchro();
	// Vrai signe que le serveur ou l'utilisateur a tranché entre-temps : envoi accepté,
	// « Écraser », conflit ouvert par un 409 (l'état de départ d'un choix est déjà « Conflit »).
	const signe = () => d.versionSynchro() !== version || (d.automatique && d.enConflit());

	const blocage = d.bloquer();
	bloc = blocage;
	let prepare: P | null;
	try {
		prepare = await d.preparer(blocage.signal, blocage.progres);
	} catch {
		return fin(blocage.annule() ? "annule" : ici() ? "echec" : "abandon");
	}
	if (!prepare) return fin("echec");
	if (blocage.annule() || !ici() || signe() || change()) {
		d.oublier(prepare);
		if (blocage.annule()) return fin("annule");
		if (!ici() || signe()) return fin("abandon");
		// Changé en mémoire sans geste (la fin d'une inversion) alors que le serveur est plus
		// récent : un vrai conflit.
		d.conflit();
		return fin("conflit");
	}

	// Arrêtée avant l'écriture : une sauvegarde d'OpenCut (même de la seule vue) ne peut plus
	// réécrire la copie locale par-dessus la version du serveur (N-3).
	d.arreterSauvegarde();
	let defaire: () => Promise<void>;
	try {
		defaire = await d.ecrire(prepare);
	} catch {
		d.reprendreSauvegarde();
		return fin("echec");
	}
	if (change() || !ici() || blocage.annule()) {
		const memoireChangee = change();
		await defaire().catch(() => {});
		d.reprendreSauvegarde();
		if (memoireChangee) {
			d.marquerSale();
			if (ici()) d.conflit();
			return fin("conflit");
		}
		return fin(blocage.annule() ? "annule" : "abandon");
	}
	blocage.rechargement();
	d.recharger();
	return "recharge";
}
