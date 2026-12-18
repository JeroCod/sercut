/**
 * Lien « création pince -> média du projet OpenCut », pour ne pas importer deux fois la même
 * création dans un projet. Gardé dans le navigateur, par projet, hors du format de projet
 * d'OpenCut (qui n'est pas modifié).
 */
type Stockage = Pick<Storage, "getItem" | "setItem">;

const cle = (projetId: string) => `pince-liens:${projetId}`;

function lire(stockage: Stockage, projetId: string): Record<string, string> {
	try {
		const brut = stockage.getItem(cle(projetId));
		const d = brut ? JSON.parse(brut) : {};
		return d && typeof d === "object" ? d : {};
	} catch {
		return {};
	}
}

/** Média déjà importé pour cette création, s'il existe encore dans le projet. */
export function mediaLie({
	stockage,
	projetId,
	generationId,
	mediasExistants,
}: {
	stockage: Stockage;
	projetId: string;
	generationId: number;
	mediasExistants: ReadonlySet<string>;
}): string | null {
	const id = lire(stockage, projetId)[String(generationId)];
	return id && mediasExistants.has(id) ? id : null;
}

export function lier({
	stockage,
	projetId,
	generationId,
	mediaId,
}: {
	stockage: Stockage;
	projetId: string;
	generationId: number;
	mediaId: string;
}): void {
	const d = lire(stockage, projetId);
	d[String(generationId)] = mediaId;
	try {
		stockage.setItem(cle(projetId), JSON.stringify(d));
	} catch {
		/* stockage plein ou privé : le lien est perdu, au pire un second import */
	}
}
