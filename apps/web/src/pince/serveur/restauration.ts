/**
 * Restauration d'un montage du serveur dans ce navigateur : chaque média pince est téléchargé
 * (`GET /media/<id>`), passé par l'import natif d'OpenCut (`processMediaAssets` : miniature,
 * dimensions, durée) et rangé sous le même identifiant de média OpenCut ; puis le projet est
 * enregistré localement tel quel. Aucun envoi au serveur pendant ce temps.
 */
import { processMediaAssets } from "@/media/processing";
import { storageService } from "@/services/storage/service";
import type { SerializedProject } from "@/services/storage/types";
import { ErreurPince, messageErreur } from "../api/client";
import { etatDe, etatEnregistre, poserEtat, reprendre, suspendre } from "./envoi";
import {
	ID_MONTAGE,
	type Manquants,
	ecrireManquants,
	ecrireSynchro,
	ecrireTable,
	empreinteMontage,
	lireTable,
	nettoyerTable,
	type TableMedias,
} from "./logique";
import { adaptateurMedias, adaptateurProjets } from "./stockage-local";

export interface MontageServeur {
	id: string;
	nom: string;
	version: number;
	maj_le: string;
	donnees: SerializedProject & { pinceMedias?: unknown };
}

/** Le montage du serveur, ou null s'il n'y est pas (ou plus). */
export async function telecharger(id: string, signal?: AbortSignal): Promise<MontageServeur | null> {
	const r = await fetch(`/api/montages/projets/${encodeURIComponent(id)}`, { credentials: "same-origin", signal });
	if (r.status === 404) return null;
	if (!r.ok) throw new ErreurPince(await messageErreur(r), r.status);
	return (await r.json()) as MontageServeur;
}

type MediaTraite = Awaited<ReturnType<typeof processMediaAssets>>[number];

/**
 * Montage du serveur téléchargé avec ses médias, gardé en mémoire : rien n'est écrit ici
 * avant `ecrireRestauration` (l'empreinte de la copie locale ne bouge pas pendant les
 * téléchargements).
 */
export interface RestaurationPreparee {
	montage: MontageServeur;
	projet: SerializedProject;
	table: TableMedias;
	manquants: Manquants;
	medias: { id: string; traite: MediaTraite }[];
}

/**
 * Premier temps : télécharge le montage et ses médias absents d'ici, passés par l'import
 * natif d'OpenCut, en mémoire seulement. `signal` : « Annuler », sortie de l'éditeur.
 * Null s'il n'est pas sur le serveur. `progres` : (médias faits, médias à faire).
 */
export async function preparerRestauration(
	id: string,
	progres?: (fait: number, total: number) => void,
	signal?: AbortSignal,
): Promise<RestaurationPreparee | null> {
	const montage = await telecharger(id, signal);
	if (!montage) return null;
	const { pinceMedias, ...projet } = montage.donnees;
	const table = nettoyerTable(pinceMedias);
	const presents = new Set(await adaptateurMedias(id).list());
	const aFaire = Object.entries(table).filter(([mid]) => !presents.has(mid));
	let fait = 0;
	const manquants: Manquants = {};
	const medias: RestaurationPreparee["medias"] = [];
	progres?.(fait, aFaire.length);
	for (const [mid, m] of aFaire) {
		signal?.throwIfAborted();
		const r = await fetch(`/media/${m.media}`, { credentials: "same-origin", signal });
		if (!r.ok) {
			console.warn(`[pince] média ${m.media} du montage absent du studio : ${r.status}`);
			manquants[mid] = m.nom || `média ${m.media}`;
			continue;
		}
		const blob = await r.blob();
		const fichier = new File([blob], m.nom || `media-${m.media}`, {
			type: blob.type || r.headers.get("Content-Type") || "",
		});
		const [traite] = await processMediaAssets({ files: [fichier] });
		if (!traite) {
			console.warn(`[pince] média ${m.media} illisible par le montage`);
			manquants[mid] = m.nom || `média ${m.media}`;
			continue;
		}
		medias.push({ id: mid, traite });
		fait += 1;
		progres?.(fait, aFaire.length);
	}
	signal?.throwIfAborted();
	return { montage, projet: projet as SerializedProject, table, manquants, medias };
}

/** Libère les adresses temporaires des médias préparés (abandon). */
export function oublierRestauration(p: RestaurationPreparee): void {
	for (const { traite } of p.medias) if (traite.url) URL.revokeObjectURL(traite.url);
}

/**
 * Second temps, d'un bloc : range les médias, puis la table, le registre des médias
 * manquants, le projet du serveur et sa synchro. Aucun envoi pendant ce temps. En cas
 * d'erreur, tout est remis comme avant (médias rangés retirés) puis l'erreur repart : jamais
 * une copie à moitié écrite. Rend de quoi tout remettre comme avant (retouche arrivée
 * pendant l'écriture).
 */
export async function ecrireRestauration(id: string, p: RestaurationPreparee): Promise<() => Promise<void>> {
	const cles = [`pince-serveur:${id}`, `pince-medias:${id}`, `pince-manquants:${id}`];
	const avantCles = cles.map((k) => localStorage.getItem(k));
	const avantProjet = await adaptateurProjets().get(id);
	const avantEtat = etatDe(id);
	const ranges: string[] = [];
	const remettre = async () => {
		// Projet d'abord, liens ensuite : une coupure entre les deux laisse au pire des liens
		// de trop, jamais une copie du serveur avec la synchro d'avant.
		if (avantProjet) await adaptateurProjets().set({ key: id, value: avantProjet });
		cles.forEach((k, i) => {
			const v = avantCles[i];
			if (v === null) localStorage.removeItem(k);
			else localStorage.setItem(k, v);
		});
		for (const mid of ranges) await storageService.deleteMediaAsset({ projectId: id, id: mid }).catch(() => {});
		poserEtat(id, avantEtat);
	};
	suspendre(id);
	try {
		for (const { id: mid, traite } of p.medias) {
			await storageService.saveMediaAsset({ projectId: id, mediaAsset: { ...traite, id: mid } });
			ranges.push(mid);
		}
		// La table garde aussi les médias non récupérés, et le registre `pince-manquants` les
		// nomme : leur lien reste sur le serveur aux envois suivants, et l'état dit « un média
		// manque » jusqu'à leur récupération (`etatEnregistre`).
		ecrireTable(localStorage, id, { ...lireTable(localStorage, id), ...p.table });
		ecrireManquants(localStorage, id, p.manquants);
		await adaptateurProjets().set({ key: id, value: p.projet });
		ecrireSynchro(localStorage, id, { version: p.montage.version, empreinte: empreinteMontage(p.montage.donnees) });
		poserEtat(id, etatEnregistre(id));
	} catch (e) {
		await remettre().catch(() => {});
		throw e;
	} finally {
		oublierRestauration(p);
		reprendre(id);
	}
	return async () => {
		suspendre(id);
		try {
			await remettre();
		} finally {
			reprendre(id);
		}
	};
}

/**
 * Range le montage du serveur dans ce navigateur (remplace la copie locale du projet ; les
 * médias déjà présents sous le même identifiant sont gardés). Rend false s'il n'est pas sur
 * le serveur. `progres` : (médias faits, médias à faire).
 */
export async function restaurer(
	id: string,
	progres?: (fait: number, total: number) => void,
): Promise<boolean> {
	const p = await preparerRestauration(id, progres);
	if (!p) return false;
	await ecrireRestauration(id, p);
	return true;
}

/**
 * Accroche de `ProjectManager.loadProject` : le montage n'est pas dans ce navigateur ; s'il est
 * sur le serveur, il est restauré. Rend true si la copie locale existe maintenant.
 * En mode local, ne tente aucune restauration serveur.
 */
export async function restaurerSiAbsent({ id }: { id: string }): Promise<boolean> {
	const { appMode } = await import("@/env/mode");
	if (typeof window === "undefined" || !ID_MONTAGE.test(id) || appMode() !== "server") return false;
	const { toast } = await import("sonner");
	const t = toast.loading("Récupération du montage sur le serveur…");
	try {
		const ok = await restaurer(id, (fait, total) => {
			if (total > 0) toast.loading(`Récupération des médias : ${fait} sur ${total}`, { id: t });
		});
		return ok;
	} catch (e) {
		console.warn("[pince] restauration impossible", e);
		toast.error("Montage non récupéré sur le serveur", {
			description: e instanceof Error ? e.message : String(e),
		});
		return false;
	} finally {
		toast.dismiss(t);
	}
}
