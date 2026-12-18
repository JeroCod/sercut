/**
 * Envoi d'un film rendu par l'éditeur au studio pince (`PUT /api/montages/exports`). Le studio
 * le range au magasin et dans `~/uploads/pince/montage/<projet>/`. Un renvoi du même fichier
 * pour le même projet rend la même réponse (pas de doublon).
 */
export interface ExportPince {
	id: number;
	numero: number;
	chemin: string | null;
}

export function urlExport({ projet, nom }: { projet: string; nom: string }): string {
	const q = new URLSearchParams({ projet, nom });
	return `/api/montages/exports?${q.toString()}`;
}

/** Message d'erreur d'une réponse du studio (corps `{"erreur": ...}`), sinon générique. */
export function lireErreur(statut: number, corps: string): string {
	try {
		const d = JSON.parse(corps);
		if (d && typeof d.erreur === "string") return d.erreur;
	} catch {
		/* corps non JSON */
	}
	return statut ? `le studio a répondu ${statut}` : "studio injoignable (réseau ou VPN coupé)";
}

export function envoyerExport({
	buffer,
	projet,
	nom,
	mime,
	onProgress,
}: {
	buffer: ArrayBuffer;
	projet: string;
	nom: string;
	mime: string;
	onProgress?: (fraction: number) => void;
}): Promise<ExportPince> {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open("PUT", urlExport({ projet, nom }));
		xhr.setRequestHeader("Content-Type", mime);
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
		};
		xhr.onload = () => {
			if (xhr.status === 201) {
				try {
					resolve(JSON.parse(xhr.responseText) as ExportPince);
				} catch {
					reject(new Error("réponse du studio illisible"));
				}
			} else {
				reject(new Error(lireErreur(xhr.status, xhr.responseText)));
			}
		};
		xhr.onerror = () => reject(new Error(lireErreur(0, "")));
		xhr.send(buffer);
	});
}
