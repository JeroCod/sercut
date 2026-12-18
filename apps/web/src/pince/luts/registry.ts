/**
 * Registre memoire des OffscreenCanvas HALD produits a partir de fichiers .cube
 * importes. Vit dans le module (singleton), non persiste.
 *
 * Les metadonnees (id, nom, taille) sont gerees separement dans luts-store.ts.
 */

const _map = new Map<string, OffscreenCanvas>();

export const registreLut = {
	/** Enregistre ou remplace un canvas HALD sous un identifiant. */
	set(id: string, canvas: OffscreenCanvas): void {
		_map.set(id, canvas);
	},

	/** Retourne le canvas HALD associe a cet id, ou undefined. */
	get(id: string): OffscreenCanvas | undefined {
		return _map.get(id);
	},

	/** Supprime l'entree du registre. */
	supprimer(id: string): void {
		_map.delete(id);
	},

	/** Indique si un canvas est enregistre pour cet id. */
	a(id: string): boolean {
		return _map.has(id);
	},
} as const;
