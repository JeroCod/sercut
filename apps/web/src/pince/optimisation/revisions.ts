/**
 * Révision du contenu d'une source de texture.
 *
 * Le décodeur vidéo (CanvasSink de mediabunny, `poolSize: 3`) recycle ses toiles : une même
 * toile porte une autre image trois images plus tard. Le compositeur, qui comparait les
 * sources par identité, pouvait alors garder l'ancienne image (vidéo figée par moments quand
 * l'aperçu saute des images). Chaque image décodée reçoit ici un numéro neuf ; une image
 * affichée deux fois garde le sien (le cache de textures sert toujours).
 */
const revisions = new WeakMap<object, number>();
let compteur = 0;

/** À appeler quand `source` vient de recevoir de nouveaux pixels. */
export function marquerRevision(source: object): void {
	revisions.set(source, ++compteur);
}

/** Révision courante de `source` ; `undefined` pour une source jamais marquée (image fixe). */
export function revisionDe(source: object): number | undefined {
	return revisions.get(source);
}
