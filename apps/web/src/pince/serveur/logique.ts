/**
 * Logique pure de la sauvegarde des montages sur le serveur pince (sans navigateur ni
 * OpenCut) : programmation des envois, table `pinceMedias`, fusion des listes, empreinte.
 */

/** Un montage tel que `GET /api/montages/projets` le décrit. */
export interface ProjetServeur {
	id: string;
	nom: string;
	duree: number | null;
	version: number;
	maj_le: string;
	cree_le: string | null;
	miniature: string | null;
}

/** Forme commune avec `TProjectMetadata` d'OpenCut (assignable dans les deux sens). */
export interface MetaProjet {
	id: string;
	name: string;
	thumbnail?: string;
	duration: number;
	createdAt: Date;
	updatedAt: Date;
}

export type TypeMedia = "image" | "video" | "audio";

/** Une ligne de `pinceMedias` : le média OpenCut du projet correspond au média pince `media`. */
export interface MediaPince {
	media: number;
	nom: string;
	type: TypeMedia;
}

export type TableMedias = Record<string, MediaPince>;

type Stockage = Pick<Storage, "getItem" | "setItem">;

/** Identifiant de montage admis par le serveur (uuid d'OpenCut, ou lettres, chiffres, -). */
export const ID_MONTAGE = /^[A-Za-z0-9-]{1,64}$/;

// --- Programmation des envois ---

export interface Minuteur {
	poser: (f: () => void, ms: number) => unknown;
	retirer: (id: unknown) => void;
}

const minuteurNavigateur: Minuteur = {
	poser: (f, ms) => setTimeout(f, ms),
	retirer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

/**
 * Envoi après `delaiMs` sans nouvelle valeur ; une seule requête à la fois ; la dernière
 * valeur gagne (une valeur arrivée pendant l'envoi part juste après, les intermédiaires
 * sont oubliées).
 */
export class Programmateur<T> {
	private attente: { valeur: T } | null = null;
	private minuterie: unknown = null;
	private enCours: Promise<void> | null = null;

	constructor(
		private readonly envoyer: (valeur: T) => Promise<void>,
		private readonly delaiMs = 2000,
		private readonly minuteur: Minuteur = minuteurNavigateur,
	) {}

	programmer(valeur: T): void {
		this.attente = { valeur };
		if (this.minuterie !== null) this.minuteur.retirer(this.minuterie);
		this.minuterie = this.minuteur.poser(() => {
			this.minuterie = null;
			void this.lancer();
		}, this.delaiMs);
	}

	occupe(): boolean {
		return this.enCours !== null || this.minuterie !== null;
	}

	private async lancer(): Promise<void> {
		if (this.enCours || !this.attente) return;
		const { valeur } = this.attente;
		this.attente = null;
		this.enCours = (async () => {
			try {
				await this.envoyer(valeur);
			} catch {
				/* l'envoyeur rend compte de ses erreurs lui-même */
			}
		})();
		await this.enCours;
		this.enCours = null;
		// Une valeur arrivée pendant l'envoi, dont le délai est déjà écoulé : elle part.
		if (this.attente && this.minuterie === null) await this.lancer();
	}
}

// --- Table pinceMedias (média du projet -> média pince) ---

const cleTable = (projetId: string) => `pince-medias:${projetId}`;

function estMediaPince(v: unknown): v is MediaPince {
	if (!v || typeof v !== "object") return false;
	const m = v as Record<string, unknown>;
	return (
		typeof m.media === "number" &&
		Number.isInteger(m.media) &&
		m.media > 0 &&
		(m.type === "image" || m.type === "video" || m.type === "audio")
	);
}

/** Garde les entrées bien formées seulement. */
export function nettoyerTable(brut: unknown): TableMedias {
	const table: TableMedias = {};
	if (!brut || typeof brut !== "object") return table;
	for (const [cle, v] of Object.entries(brut as Record<string, unknown>)) {
		if (estMediaPince(v)) {
			table[cle] = { media: v.media, nom: typeof v.nom === "string" ? v.nom : "", type: v.type };
		}
	}
	return table;
}

export function lireTable(stockage: Stockage, projetId: string): TableMedias {
	try {
		const brut = stockage.getItem(cleTable(projetId));
		return nettoyerTable(brut ? JSON.parse(brut) : {});
	} catch {
		return {};
	}
}

export function ecrireTable(stockage: Stockage, projetId: string, table: TableMedias): void {
	try {
		stockage.setItem(cleTable(projetId), JSON.stringify(table));
	} catch {
		/* stockage plein ou privé : au pire, un média renvoyé (le studio le reconnaît) */
	}
}

/** Relie un média du projet à un média pince (après import d'une création ou envoi). */
export function relier(stockage: Stockage, projetId: string, mediaId: string, entree: MediaPince): void {
	const table = lireTable(stockage, projetId);
	table[mediaId] = entree;
	ecrireTable(stockage, projetId, table);
}

/** Médias du projet encore sans média pince, dans l'ordre donné. */
export function mediasSansLien(ids: readonly string[], table: TableMedias): string[] {
	return ids.filter((id) => !table[id]);
}

/**
 * La table réduite aux médias du projet : ceux du stockage local (`ids`) et ceux qu'un clip
 * utilise encore (`references`), même absents d'ici (média non récupéré à la restauration) :
 * leur lien ne doit pas disparaître du serveur.
 */
export function tablePourProjet(
	ids: readonly string[],
	table: TableMedias,
	references: Iterable<string> = [],
): TableMedias {
	const r: TableMedias = {};
	for (const id of [...ids, ...references]) if (table[id]) r[id] = table[id];
	return r;
}

/** Identifiants des médias utilisés par les clips du projet (`mediaId`, à toute profondeur). */
export function mediasReferences(projet: unknown): Set<string> {
	const r = new Set<string>();
	const parcourir = (v: unknown): void => {
		if (Array.isArray(v)) {
			for (const x of v) parcourir(x);
		} else if (v && typeof v === "object") {
			for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
				if (k === "mediaId" && typeof x === "string") r.add(x);
				else parcourir(x);
			}
		}
	};
	parcourir(projet);
	return r;
}

// --- Envoi d'un média au studio ---

/**
 * Issue de `PUT /api/medias` selon le statut (null : requête rejetée, réseau coupé).
 * Seuls le réseau et les passerelles (502, 503, 504) valent « hors ligne » ; une autre erreur
 * du studio (disque plein, sonde en échec) écarte le média un temps, sans bloquer le montage.
 */
export function issueEnvoiMedia(statut: number | null): "ok" | "hors-ligne" | "refus-temporaire" | "refus" {
	if (statut === null || statut === 502 || statut === 503 || statut === 504) return "hors-ligne";
	if (statut === 201) return "ok";
	if (statut >= 500) return "refus-temporaire";
	return "refus";
}

/** Délai avant de réessayer un média refusé par une erreur du studio. */
export const DELAI_REFUS_MS = 10 * 60_000;

/** Médias refusés par le studio, par projet ; temporaires (erreur du studio) ou pour la session. */
export class RegistreRefus {
	private refus = new Map<string, { nom: string; message: string; jusqua: number }>();

	refuser(
		projetId: string,
		mediaId: string,
		r: { nom: string; message: string; temporaire: boolean },
		maintenant: number,
	): void {
		this.refus.set(`${projetId}:${mediaId}`, {
			nom: r.nom,
			message: r.message,
			jusqua: r.temporaire ? maintenant + DELAI_REFUS_MS : Number.POSITIVE_INFINITY,
		});
	}

	estRefuse(projetId: string, mediaId: string, maintenant: number): boolean {
		const r = this.refus.get(`${projetId}:${mediaId}`);
		return r !== undefined && maintenant < r.jusqua;
	}

	/** Refus en cours pour ce projet (nom et raison), pour l'indicateur. */
	duProjet(projetId: string, maintenant: number): { nom: string; message: string }[] {
		const r: { nom: string; message: string }[] = [];
		for (const [cle, v] of this.refus) {
			if (cle.startsWith(`${projetId}:`) && maintenant < v.jusqua) r.push({ nom: v.nom, message: v.message });
		}
		return r;
	}
}

// --- Ouverture d'un montage ---

/**
 * Que faire à l'ouverture, selon la version du serveur (null : absent du serveur), la synchro
 * connue et l'empreinte de la copie locale (null : illisible).
 * - `enregistre` : rien à faire ;
 * - `envoyer` : la copie locale a un changement que le serveur n'a pas ;
 * - `restaurer` : le serveur est plus récent et rien n'a changé ici : on prend sa version ;
 * - `conflit` : les deux côtés ont changé ;
 * - `remettre` : supprimé ailleurs, encore ici : renvoyé (jamais de travail perdu), en le disant.
 */
export function decisionOuverture({
	versionServeur,
	synchro,
	empreinteLocale,
}: {
	versionServeur: number | null;
	synchro: Synchro;
	empreinteLocale: string | null;
}): "enregistre" | "envoyer" | "restaurer" | "conflit" | "remettre" {
	const inchangee = empreinteLocale !== null && empreinteLocale === synchro.empreinte;
	if (versionServeur === null) return synchro.version > 0 ? "remettre" : "envoyer";
	if (versionServeur === synchro.version) return inchangee ? "enregistre" : "envoyer";
	if (versionServeur > synchro.version) return inchangee && synchro.version > 0 ? "restaurer" : "conflit";
	return "envoyer";
}

/**
 * Empreinte d'un montage pour la synchro (envoyé, reçu, copie locale). Sans ce qu'OpenCut
 * range sans retouche : clé `id` d'IndexedDB, vue de la frise, date et miniature du projet
 * (sauvegardées à la fermeture de l'onglet, jamais envoyées). Sinon toute réouverture voyait
 * un changement local : envoi inutile, ou conflit au lieu de prendre la version du serveur.
 */
export function empreinteMontage(donnees: object): string {
	const { id: _id, timelineViewState: _vue, ...reste } = donnees as Record<string, unknown>;
	const meta = reste.metadata;
	if (meta && typeof meta === "object") {
		const { updatedAt: _maj, thumbnail: _miniature, ...m } = meta as Record<string, unknown>;
		reste.metadata = m;
	}
	return empreinte(reste);
}

/**
 * Empreinte du contenu d'un projet sérialisé : clips (scènes), réglages, nom. Ni la vue de la
 * frise ni les dates du projet : elles bougent sans retouche.
 */
export function empreinteContenu(p: {
	metadata?: { name?: unknown };
	scenes?: unknown;
	settings?: unknown;
}): string {
	return empreinte({ nom: p.metadata?.name ?? null, scenes: p.scenes ?? null, reglages: p.settings ?? null });
}

/**
 * Restauration automatique, juste avant de remplacer la copie locale (sauvegarde d'OpenCut
 * en pause) :
 * - `ignorer` : un envoi attend ou part ; il porte une retouche, le serveur répondra par un
 *   conflit ;
 * - `conflit` : le projet en mémoire a changé depuis la décision (retouche pas encore
 *   enregistrée) ;
 * - `restaurer` : rien n'a bougé (ou aucun projet en mémoire).
 */
export function decisionRestauration({
	envoiOccupe,
	contenuDecision,
	contenuMemoire,
}: {
	envoiOccupe: boolean;
	contenuDecision: string;
	contenuMemoire: string | null;
}): "restaurer" | "ignorer" | "conflit" {
	if (envoiOccupe) return "ignorer";
	if (contenuMemoire !== null && contenuMemoire !== contenuDecision) return "conflit";
	return "restaurer";
}

/**
 * À l'échéance de la relance « hors ligne » : renvoyer la dernière retouche, ou refaire la
 * vérification d'ouverture si elle avait échoué sans retouche (montage seulement ouvert).
 */
export function relanceHorsLigne({
	etat,
	retouche,
	verification,
}: {
	etat: string;
	retouche: boolean;
	verification: boolean;
}): "envoyer" | "verifier" | null {
	if (etat !== "hors-ligne") return null;
	if (retouche) return "envoyer";
	return verification ? "verifier" : null;
}

/**
 * Envoi qui trouve la copie identique à la synchro (aucune requête). Si l'ouverture a vu un
 * serveur plus récent sans pouvoir le prendre (envoi en route), la vérification est refaite :
 * « Enregistré » serait faux.
 */
export function issueEnvoiSansChangement({
	verificationEnAttente,
}: {
	verificationEnAttente: boolean;
}): "enregistre" | "reverifier" {
	return verificationEnAttente ? "reverifier" : "enregistre";
}

/**
 * À l'ouverture de l'éditeur d'un montage : vérifier (état inconnu), ou relancer la
 * vérification s'il est resté « Hors ligne » (rouvert dans le même onglet : la relance de
 * l'éditeur précédent a été arrêtée avec lui). Sinon rien.
 */
export function verificationAOuverture(etat: string): "verifier" | "relancer" | null {
	if (etat === "inconnu") return "verifier";
	if (etat === "hors-ligne") return "relancer";
	return null;
}

/**
 * Un renvoi (retouche suivante, ou bouton « Réessayer ») peut-il partir ? Oui depuis tout état,
 * SAUF « conflit » : là, rien ne part avant un choix explicite (garder le serveur, ou écraser).
 * L'état « erreur » (un 4xx autre que 409) est donc récupérable, comme « hors-ligne ».
 */
export function peutRenvoyer(etat: string): boolean {
	return etat !== "conflit";
}

// --- Médias non récupérés à la restauration ---

/** Média du projet -> nom, pour les médias que la restauration n'a pas pu récupérer. */
export type Manquants = Record<string, string>;

const cleManquants = (projetId: string) => `pince-manquants:${projetId}`;

export function lireManquants(stockage: Stockage, projetId: string): Manquants {
	try {
		const d = JSON.parse(stockage.getItem(cleManquants(projetId)) || "{}");
		if (!d || typeof d !== "object" || Array.isArray(d)) return {};
		const r: Manquants = {};
		for (const [k, v] of Object.entries(d)) if (typeof v === "string") r[k] = v;
		return r;
	} catch {
		return {};
	}
}

export function ecrireManquants(stockage: Stockage, projetId: string, m: Manquants): void {
	try {
		stockage.setItem(cleManquants(projetId), JSON.stringify(m));
	} catch {
		/* rien : l'état reviendra à « Enregistré » plus tôt */
	}
}

/** Le registre sans les médias présents maintenant dans ce navigateur (récupérés depuis). */
export function manquantsRestants(m: Manquants, presents: Iterable<string>): Manquants {
	const ici = new Set(presents);
	const r: Manquants = {};
	for (const [k, v] of Object.entries(m)) if (!ici.has(k)) r[k] = v;
	return r;
}

/** « Enregistré », ou « incomplet » si un média est refusé par le studio ou pas récupéré. */
export function etatEnregistreDe(
	refus: readonly { nom: string; message: string }[],
	manquants: Manquants,
): { etat: "enregistre" | "incomplet"; message?: string } {
	const lignes = refus.map((r) => `Média « ${r.nom} » non envoyé au studio : ${r.message}`);
	const noms = Object.values(manquants);
	if (noms.length > 0) lignes.push(`Non récupéré du studio : ${noms.join(", ")}. Son lien reste sur le serveur.`);
	return lignes.length === 0 ? { etat: "enregistre" } : { etat: "incomplet", message: lignes.join("\n") };
}

// --- Restauration suivie d'un rechargement ---

const cleRestauree = (projetId: string) => `pince-restaure:${projetId}`;

/** Avant de recharger : la page suivante dira « Version plus récente du serveur chargée ». */
export function marquerRestauration(stockage: Stockage, projetId: string): void {
	try {
		stockage.setItem(cleRestauree(projetId), "1");
	} catch {
		/* rien : pas de message */
	}
}

/** Après le rechargement : vrai une seule fois si la marque était posée. */
export function prendreMarqueRestauration(stockage: Stockage & Pick<Storage, "removeItem">, projetId: string): boolean {
	try {
		const ok = stockage.getItem(cleRestauree(projetId)) === "1";
		if (ok) stockage.removeItem(cleRestauree(projetId));
		return ok;
	} catch {
		return false;
	}
}

/** Rôle d'import du studio (`PUT /api/medias`) selon le type de média OpenCut. */
export function roleImport(type: TypeMedia): "original" | "image" | "musique" {
	if (type === "image") return "image";
	if (type === "audio") return "musique";
	return "original";
}

/** Génération pince liée à un média du projet par l'import de la galerie (`pince-liens`). */
export function generationLiee(liens: Record<string, string>, mediaId: string): number | null {
	for (const [g, m] of Object.entries(liens)) {
		if (m === mediaId && /^[0-9]+$/.test(g)) return Number(g);
	}
	return null;
}

// --- État de synchronisation d'un montage ---

export interface Synchro {
	/** Version du serveur sur laquelle repose la copie locale (0 : jamais reçue). */
	version: number;
	/** Empreinte des dernières données envoyées ou reçues. */
	empreinte: string;
}

const cleSynchro = (projetId: string) => `pince-serveur:${projetId}`;

export function lireSynchro(stockage: Stockage, projetId: string): Synchro {
	try {
		const d = JSON.parse(stockage.getItem(cleSynchro(projetId)) || "null");
		if (d && Number.isInteger(d.version) && typeof d.empreinte === "string") return d;
	} catch {
		/* illisible : comme jamais synchronisé */
	}
	return { version: 0, empreinte: "" };
}

export function ecrireSynchro(stockage: Stockage, projetId: string, s: Synchro): void {
	try {
		stockage.setItem(cleSynchro(projetId), JSON.stringify(s));
	} catch {
		/* rien : au pire un envoi de trop */
	}
}

/** JSON aux clés triées : même texte pour un même contenu (le serveur réordonne les clés). */
export function jsonStable(v: unknown): string {
	if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : jsonStable(x))).join(",")}]`;
	if (v && typeof v === "object") {
		const o = v as Record<string, unknown>;
		const cles = Object.keys(o)
			.filter((k) => o[k] !== undefined && typeof o[k] !== "function")
			.sort();
		return `{${cles.map((k) => `${JSON.stringify(k)}:${jsonStable(o[k])}`).join(",")}}`;
	}
	return JSON.stringify(v) ?? "null";
}

/** Empreinte courte (FNV-1a 32 bits, plus la longueur) : détecter un envoi inutile. */
export function empreinte(v: unknown): string {
	const texte = jsonStable(v);
	let h = 0x811c9dc5;
	for (let i = 0; i < texte.length; i++) {
		h ^= texte.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return `${(h >>> 0).toString(16)}-${texte.length}`;
}

// --- Liste des montages ---

/** Un montage du serveur sous la forme d'une entrée de la liste d'OpenCut. */
export function enMeta(p: ProjetServeur): MetaProjet {
	const maj = new Date(p.maj_le);
	const cree = p.cree_le ? new Date(p.cree_le) : maj;
	return {
		id: p.id,
		name: p.nom,
		thumbnail: p.miniature ?? undefined,
		duration: typeof p.duree === "number" && Number.isFinite(p.duree) ? p.duree : 0,
		createdAt: Number.isNaN(cree.getTime()) ? maj : cree,
		updatedAt: maj,
	};
}

/**
 * Montages locaux (déjà filtrés et triés par OpenCut) suivis de ceux du serveur absents de ce
 * navigateur (même id : un seul, le local), filtrés par la recherche, du plus récent au plus
 * ancien. `surServeur` : les ids présents seulement sur le serveur.
 */
export function fusionnerProjets<M extends MetaProjet>({
	locaux,
	tousLesLocaux,
	serveur,
	recherche,
	retires = new Set<string>(),
}: {
	locaux: readonly M[];
	/** Ids de tous les montages locaux, même hors recherche. */
	tousLesLocaux: ReadonlySet<string>;
	serveur: readonly ProjetServeur[];
	recherche: string;
	/** Supprimés pendant la session (la liste du serveur n'est pas encore relue). */
	retires?: ReadonlySet<string>;
}): { projets: (M | MetaProjet)[]; surServeur: Set<string> } {
	const q = recherche.trim().toLowerCase();
	const distants = serveur
		.filter((p) => !tousLesLocaux.has(p.id) && !retires.has(p.id))
		.filter((p) => !q || p.nom.toLowerCase().includes(q))
		.map(enMeta)
		.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
	return {
		projets: [...locaux.filter((p) => !retires.has(p.id)), ...distants],
		surServeur: new Set(distants.map((p) => p.id)),
	};
}
