/**
 * Envoi des montages au serveur pince (`PUT /api/montages/projets/<id>`) après chaque
 * sauvegarde locale : 2 s sans nouveau changement, une requête à la fois, la dernière version
 * gagne. Avant l'envoi, chaque média du projet encore sans média pince est relié : création de
 * la galerie (lien de l'import) ou fichier envoyé une fois au studio (`PUT /api/medias`).
 * L'état de chaque montage (envoi, enregistré, hors ligne, conflit) est observable.
 */
import { storageService } from "@/services/storage/service";
import type { MediaAssetData, SerializedProject } from "@/services/storage/types";
import { messageErreur } from "../api/client";
import { listerGenerations } from "../api/generations";
import { estSupprime } from "./accroche";
import {
	Programmateur,
	RegistreRefus,
	type TableMedias,
	decisionOuverture,
	ecrireManquants,
	ecrireSynchro,
	empreinteMontage,
	etatEnregistreDe,
	generationLiee,
	issueEnvoiMedia,
	issueEnvoiSansChangement,
	lireManquants,
	lireSynchro,
	lireTable,
	manquantsRestants,
	mediasReferences,
	mediasSansLien,
	peutRenvoyer,
	relanceHorsLigne,
	relier,
	roleImport,
	tablePourProjet,
} from "./logique";
import { adaptateurMedias, adaptateurProjets } from "./stockage-local";

export type Etat = "inconnu" | "envoi" | "enregistre" | "incomplet" | "hors-ligne" | "conflit" | "erreur";

export interface EtatServeur {
	etat: Etat;
	/** Version du serveur en cas de conflit. */
	versionServeur?: number;
	message?: string;
}

const INCONNU: EtatServeur = { etat: "inconnu" };
const RELANCE_MS = 15_000;
const PAGES_GALERIE = 5;

const etats = new Map<string, EtatServeur>();
const ecouteurs = new Set<() => void>();
const derniers = new Map<string, SerializedProject>();
const programmateurs = new Map<string, Programmateur<SerializedProject>>();
const suspendus = new Set<string>();
const refuses = new RegistreRefus();
const relances = new Map<string, ReturnType<typeof setTimeout>>();
/** Vérification d'ouverture à refaire après la relance « hors ligne » (éditeur ouvert). */
const reverifications = new Map<string, () => void>();
/** Vérification d'ouverture à refaire après l'envoi en route (serveur plus récent vu, M-b). */
const apresEnvoi = new Map<string, () => void>();

/**
 * L'éditeur de ce montage se ferme (ou un autre montage s'ouvre) : plus aucune vérification
 * ni restauration pour lui. Les envois de ses retouches, eux, continuent.
 */
export function arreterVerification(id: string): void {
	reverifications.delete(id);
	apresEnvoi.delete(id);
}

export function etatDe(id: string): EtatServeur {
	return etats.get(id) ?? INCONNU;
}

export function ecouter(f: () => void): () => void {
	ecouteurs.add(f);
	return () => {
		ecouteurs.delete(f);
	};
}

export function poserEtat(id: string, e: EtatServeur): void {
	etats.set(id, e);
	for (const f of ecouteurs) f();
}

/** Pendant une restauration : aucun envoi pour ce montage. */
export function suspendre(id: string): void {
	suspendus.add(id);
}

export function reprendre(id: string): void {
	suspendus.delete(id);
}

function programmateur(id: string): Programmateur<SerializedProject> {
	let p = programmateurs.get(id);
	if (!p) {
		p = new Programmateur<SerializedProject>((v) => envoyer(v, false));
		programmateurs.set(id, p);
	}
	return p;
}

export function programmerEnvoi(projet: SerializedProject): void {
	const id = projet.metadata.id;
	if (suspendus.has(id) || estSupprime(id)) return;
	derniers.set(id, projet);
	// En conflit, rien ne part avant le choix (garder celle du serveur, ou écraser). Depuis
	// « erreur » (4xx hors 409), au contraire, la retouche repart : l'état est récupérable.
	if (!peutRenvoyer(etatDe(id).etat)) return;
	programmateur(id).programmer(projet);
}

/**
 * État « hors ligne », relancé dans RELANCE_MS : la dernière retouche repart ; sans retouche,
 * `reverifier` (vérification d'ouverture en échec, montage seulement ouvert) est refait.
 */
function horsLigne(id: string, message: string, reverifier?: () => void): void {
	poserEtat(id, { etat: "hors-ligne", message });
	if (reverifier) reverifications.set(id, reverifier);
	const avant = relances.get(id);
	if (avant) clearTimeout(avant);
	relances.set(
		id,
		setTimeout(() => {
			relances.delete(id);
			const p = derniers.get(id);
			const refaire = reverifications.get(id);
			const action = relanceHorsLigne({ etat: etatDe(id).etat, retouche: !!p, verification: !!refaire });
			if (action === "envoyer" && p) programmateur(id).programmer(p);
			else if (action === "verifier" && refaire) {
				reverifications.delete(id);
				refaire();
			}
		}, RELANCE_MS),
	);
}

class HorsLigne extends Error {}

async function envoyer(projet: SerializedProject, force: boolean): Promise<void> {
	const id = projet.metadata.id;
	if (suspendus.has(id) || estSupprime(id)) return;
	if (!force && etatDe(id).etat === "conflit") return;
	poserEtat(id, { etat: "envoi" });
	try {
		const pinceMedias = await relierMedias(id, projet);
		const donnees = { ...projet, pinceMedias };
		const synchro = lireSynchro(localStorage, id);
		const e = empreinteMontage(donnees);
		if (!force && synchro.version > 0 && e === synchro.empreinte) {
			const refaire = apresEnvoi.get(id);
			apresEnvoi.delete(id);
			if (issueEnvoiSansChangement({ verificationEnAttente: !!refaire }) === "reverifier" && refaire) {
				poserEtat(id, INCONNU);
				refaire();
			} else poserEtat(id, etatEnregistre(id));
			return;
		}
		apresEnvoi.delete(id); // une vraie retouche part : le serveur tranchera (409 s'il est en avance)
		const r = await fetch(`/api/montages/projets/${encodeURIComponent(id)}`, {
			method: "PUT",
			credentials: "same-origin",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ donnees, version_base: synchro.version, ...(force ? { force: true } : {}) }),
		});
		if (r.ok) {
			const d = (await r.json()) as { version: number };
			ecrireSynchro(localStorage, id, { version: d.version, empreinte: e });
			if (estSupprime(id)) return;
			poserEtat(id, etatEnregistre(id));
		} else if (r.status === 409) {
			const d = (await r.json().catch(() => ({}))) as { version?: number };
			poserEtat(id, { etat: "conflit", versionServeur: d.version });
		} else if (r.status >= 500) {
			horsLigne(id, await messageErreur(r));
		} else {
			poserEtat(id, { etat: "erreur", message: await messageErreur(r) });
		}
	} catch (err) {
		horsLigne(id, err instanceof HorsLigne ? err.message : "studio injoignable (réseau ou VPN coupé)");
	}
}

/**
 * « Enregistré », ou « incomplet » si un média du projet est refusé par le studio ou n'a pas
 * été récupéré à la restauration (registre `pince-manquants`, jusqu'à sa récupération).
 */
export function etatEnregistre(id: string): EtatServeur {
	return etatEnregistreDe(refuses.duProjet(id, Date.now()), lireManquants(localStorage, id));
}

/** Un envoi de ce montage attend son délai ou est en cours. */
export function envoiOccupe(id: string): boolean {
	return programmateurs.get(id)?.occupe() ?? false;
}

/**
 * Médias dont le lien reste sur le serveur même absents d'ici : ceux qu'un clip utilise, et
 * ceux que la restauration n'a pas récupérés (registre élagué des médias présents depuis).
 */
function referencesGardees(projetId: string, ids: readonly string[], projet: SerializedProject): Set<string> {
	const avant = lireManquants(localStorage, projetId);
	const manquants = manquantsRestants(avant, ids);
	if (Object.keys(manquants).length !== Object.keys(avant).length) ecrireManquants(localStorage, projetId, manquants);
	return new Set([...mediasReferences(projet), ...Object.keys(manquants)]);
}

/** Table `pinceMedias` de la copie locale telle quelle (sans rien envoyer). */
async function tableLocale(projetId: string, projet: SerializedProject): Promise<TableMedias> {
	const ids = (await adaptateurMedias(projetId).getAll()).map((m) => m.id);
	return tablePourProjet(ids, lireTable(localStorage, projetId), referencesGardees(projetId, ids, projet));
}

/** Empreinte de la copie locale, comme à l'envoi ; null si elle est illisible. */
async function empreinteLocale(id: string): Promise<{ projet: SerializedProject; empreinte: string } | null> {
	try {
		const projet = derniers.get(id) ?? (await adaptateurProjets().get(id));
		if (!projet) return null;
		return { projet, empreinte: empreinteMontage({ ...projet, pinceMedias: await tableLocale(id, projet) }) };
	} catch {
		return null;
	}
}

/** Relie chaque média du projet à un média pince ; rend la table réduite au projet. */
async function relierMedias(projetId: string, projet: SerializedProject): Promise<TableMedias> {
	const metas = await adaptateurMedias(projetId).getAll();
	const ids = metas.map((m) => m.id);
	const maintenant = Date.now();
	const manquants = mediasSansLien(ids, lireTable(localStorage, projetId)).filter(
		(m) => !refuses.estRefuse(projetId, m, maintenant),
	);
	if (manquants.length > 0) {
		const liens = lireLiens(projetId);
		const galerie: { table: Map<number, number> | null } = { table: null };
		for (const mid of manquants) {
			const meta = metas.find((m) => m.id === mid);
			if (meta) await relierUn(projetId, meta, liens, galerie);
		}
	}
	return tablePourProjet(ids, lireTable(localStorage, projetId), referencesGardees(projetId, ids, projet));
}

/** Relie un média du projet : création de la galerie, sinon fichier envoyé. Rend le média pince. */
async function relierUn(
	projetId: string,
	meta: MediaAssetData,
	liens: Record<string, string>,
	galerie: { table: Map<number, number> | null },
): Promise<number | null> {
	let media: number | null = null;
	const g = generationLiee(liens, meta.id);
	if (g !== null) {
		galerie.table ??= await mediasDeLaGalerie();
		media = galerie.table.get(g) ?? null;
	}
	media ??= await televerser(projetId, meta);
	if (media !== null) relier(localStorage, projetId, meta.id, { media, nom: meta.name, type: meta.type });
	return media;
}

/**
 * Média pince d'un média du projet (outil Inverser…) : celui de la table, sinon relié comme à
 * la sauvegarde (création de la galerie, ou fichier envoyé une fois). Null si le studio le
 * refuse ; une erreur si le studio est injoignable.
 */
export async function mediaPinceDe(projetId: string, mediaId: string): Promise<number | null> {
	const deja = lireTable(localStorage, projetId)[mediaId];
	if (deja) return deja.media;
	const meta = (await adaptateurMedias(projetId).getAll()).find((m) => m.id === mediaId);
	if (!meta) return null;
	return relierUn(projetId, meta, lireLiens(projetId), { table: null });
}

function lireLiens(projetId: string): Record<string, string> {
	try {
		const d = JSON.parse(localStorage.getItem(`pince-liens:${projetId}`) || "{}");
		return d && typeof d === "object" ? d : {};
	} catch {
		return {};
	}
}

/** Création -> média pince, sur les premières pages de la galerie (liens anciens). */
async function mediasDeLaGalerie(): Promise<Map<number, number>> {
	const r = new Map<number, number>();
	let avant: number | undefined;
	try {
		for (let i = 0; i < PAGES_GALERIE; i++) {
			const page = await listerGenerations({ avant });
			for (const g of page.generations) if (g.media_id != null) r.set(g.id, g.media_id);
			if (!page.suite || page.generations.length === 0) break;
			avant = page.generations[page.generations.length - 1].id;
		}
	} catch {
		/* galerie illisible : les fichiers seront envoyés */
	}
	return r;
}

/** Envoie le fichier du média au studio ; rend le média pince, ou null s'il est refusé. */
async function televerser(projetId: string, meta: MediaAssetData): Promise<number | null> {
	const asset = await storageService.loadMediaAsset({ projectId: projetId, id: meta.id });
	if (!asset) return null;
	if (asset.url) URL.revokeObjectURL(asset.url);
	const nom = (meta.name || "media").replace(/\p{Cc}/gu, " ").slice(0, 200);
	const q = new URLSearchParams({ role: roleImport(meta.type), nom });
	let r: Response | null = null;
	try {
		r = await fetch(`/api/medias?${q.toString()}`, {
			method: "PUT",
			credentials: "same-origin",
			headers: { "Content-Type": asset.file.type || "application/octet-stream" },
			body: asset.file,
		});
	} catch {
		/* réseau coupé : r reste null */
	}
	const issue = issueEnvoiMedia(r?.status ?? null);
	if (issue === "ok" && r) return ((await r.json()) as { id: number }).id;
	if (issue === "hors-ligne" || !r) {
		throw new HorsLigne(r ? await messageErreur(r) : "studio injoignable pendant l'envoi d'un média");
	}
	// Refus : le montage part sans ce média (réessayé dans 10 min si le studio était en faute).
	const message = await messageErreur(r);
	refuses.refuser(projetId, meta.id, { nom, message, temporaire: issue === "refus-temporaire" }, Date.now());
	console.warn(`[pince] média « ${meta.name} » refusé par le studio : ${message}`);
	return null;
}

/** Version du serveur d'un montage ; null s'il n'y est pas (route sans 404 : montage neuf). */
async function versionServeur(id: string): Promise<number | null> {
	const r = await fetch(`/api/montages/projets/${encodeURIComponent(id)}/etat`, { credentials: "same-origin" });
	if (!r.ok) throw new HorsLigne(await messageErreur(r));
	const d = (await r.json()) as { version: number | null };
	return typeof d.version === "number" ? d.version : null;
}

/** Ce que `verifier` passe à `recharger` : la copie locale jugée inchangée, et la version du serveur. */
export interface ARestaurer {
	projet: SerializedProject;
	versionServeur: number;
}

/**
 * À l'ouverture d'un montage : compare avec le serveur (`decisionOuverture`). Envoie un
 * changement local resté en route, prend sans demander une version plus récente du serveur
 * quand rien n'a changé ici (`recharger`, qui revérifie après avoir mis la sauvegarde en
 * pause : `decisionRestauration`), ne signale un conflit que si les deux ont changé.
 */
export async function verifier(
	id: string,
	options: {
		/** Restaure et recharge ; « ignore » : un envoi ou une sauvegarde était en route. */
		recharger?: (r: ARestaurer) => Promise<string | undefined>;
		/** Faux dès que l'éditeur de ce montage n'est plus là : plus rien n'est fait. */
		vivant?: () => boolean;
	} = {},
	relance = false,
): Promise<void> {
	const { recharger } = options;
	const vivant = options.vivant ?? (() => true);
	if (!vivant()) return;
	// Départ : état inconnu (ouverture), ou « hors ligne » posé par une vérification en échec
	// (relance). Tout autre changement d'état en route veut dire qu'un envoi est parti.
	const depart = etatDe(id);
	if (estSupprime(id) || !(depart.etat === "inconnu" || (relance && depart.etat === "hors-ligne"))) return;
	try {
		const version = await versionServeur(id);
		if (etatDe(id) !== depart || !vivant()) return; // un envoi est parti, ou l'éditeur est fermé
		const locale = await empreinteLocale(id);
		const decision = decisionOuverture({
			versionServeur: version,
			synchro: lireSynchro(localStorage, id),
			empreinteLocale: locale?.empreinte ?? null,
		});
		if (etatDe(id) !== depart || !vivant()) return;
		if (decision === "enregistre") poserEtat(id, etatEnregistre(id));
		else if (decision === "conflit" || (decision === "restaurer" && !recharger)) {
			poserEtat(id, { etat: "conflit", versionServeur: version ?? undefined });
		} else if (decision === "restaurer" && recharger && locale && version !== null) {
			// Une retouche part déjà : ne rien remplacer. Le serveur répondra par un conflit, ou,
			// si l'envoi ne portait rien de neuf, la vérification sera refaite après lui (M-b).
			const issue = envoiOccupe(id) ? "ignore" : await recharger({ projet: locale.projet, versionServeur: version });
			if (issue === "ignore" && vivant()) apresEnvoi.set(id, () => void verifier(id, options));
		} else if (locale) {
			if (decision === "remettre") {
				const { toast } = await import("sonner");
				toast.info("Ce montage avait été supprimé sur le serveur. Il y est remis.");
			}
			programmerEnvoi(locale.projet);
		}
	} catch (e) {
		if (etatDe(id) === depart && vivant()) {
			horsLigne(id, e instanceof HorsLigne ? e.message : "studio injoignable (réseau ou VPN coupé)", () => {
				void verifier(id, options, true);
			});
		}
	}
}

/**
 * Liste des montages : renvoie les montages locaux dont la copie a changé depuis le dernier
 * envoi (changement fait juste avant de fermer l'onglet, ou hors ligne).
 */
export async function rattraperEnvois(ids: readonly string[]): Promise<void> {
	for (const id of ids) {
		if (estSupprime(id) || programmateurs.get(id)?.occupe()) continue;
		const synchro = lireSynchro(localStorage, id);
		if (synchro.version === 0) continue; // jamais envoyé : il part à sa prochaine ouverture
		const locale = await empreinteLocale(id);
		if (locale && locale.empreinte !== synchro.empreinte) programmerEnvoi(locale.projet);
	}
}

/** Conflit : renvoie la version de ce navigateur en écrasant celle du serveur. */
export async function ecraser(id: string): Promise<void> {
	const p = derniers.get(id) ?? (await adaptateurProjets().get(id));
	if (!p) return;
	await envoyer(p, true);
}

/**
 * Réessayer après un état « erreur » (un 4xx autre que 409, hors conflit) : renvoie la dernière
 * version connue du montage. La prochaine retouche la renvoie déjà toute seule ; ce bouton rend
 * l'état récupérable sans attendre une retouche. Sans effet si le montage est en conflit.
 */
export async function renvoyer(id: string): Promise<void> {
	if (!peutRenvoyer(etatDe(id).etat)) return;
	const p = derniers.get(id) ?? (await adaptateurProjets().get(id));
	if (!p) return;
	await envoyer(p, false);
}

