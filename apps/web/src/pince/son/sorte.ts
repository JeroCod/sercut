// Sorte pince d'un clip audio posé depuis la galerie : `params.pinceSorte`.
// Sert à repérer les voix (atténuation) et à proposer les bons outils.
export const SORTES_AUDIO = ["voix", "micro", "musique", "bruitage"] as const;
export type SorteAudio = (typeof SORTES_AUDIO)[number];

export function estSorteAudio(v: unknown): v is SorteAudio {
	return typeof v === "string" && (SORTES_AUDIO as readonly string[]).includes(v);
}

/** Copie de l'élément marquée de sa sorte, si c'est un clip audio d'une sorte de son. */
export function avecSorte<T extends { type: string; params?: Record<string, unknown> }>(
	element: T,
	sorte: string,
): T {
	if (element.type !== "audio" || !estSorteAudio(sorte)) return element;
	return { ...element, params: { ...element.params, pinceSorte: sorte } };
}
