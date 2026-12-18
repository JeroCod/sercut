/**
 * Accès direct aux bases d'OpenCut, sous les mêmes noms que `StorageService` (projets dans
 * `video-editor-projects`, métadonnées des médias dans `video-editor-media-<projet>`). Lecture
 * de la liste des médias sans ouvrir leurs fichiers ; écriture d'un projet reçu du serveur
 * tel qu'OpenCut le range (sans déclencher de nouvel envoi).
 */
import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import type { MediaAssetData, SerializedProject } from "@/services/storage/types";

const VERSION = 1;

export function adaptateurProjets(): IndexedDBAdapter<SerializedProject> {
	return new IndexedDBAdapter<SerializedProject>({
		dbName: "video-editor-projects",
		storeName: "projects",
		version: VERSION,
	});
}

export function adaptateurMedias(projetId: string): IndexedDBAdapter<MediaAssetData> {
	return new IndexedDBAdapter<MediaAssetData>({
		dbName: `video-editor-media-${projetId}`,
		storeName: "media-metadata",
		version: VERSION,
	});
}
