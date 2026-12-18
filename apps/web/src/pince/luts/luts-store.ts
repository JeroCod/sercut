/**
 * Store Zustand pour les LUT importees (.cube).
 *
 * Stocke uniquement les metadonnees (id, nom, taille) ; les canvas HALD
 * vivent dans registreLut (memoire) et IndexedDB (tache 2).
 *
 * Persiste en localStorage sous la cle "pince-luts".
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface LutImportee {
	/** Identifiant unique (ex. uuid ou hash). */
	id: string;
	/** Nom d'affichage (nom du fichier .cube sans extension). */
	nom: string;
	/** Dimension N de la LUT (N niveaux par canal). */
	taille: number;
}

interface LutsStoreEtat {
	luts: LutImportee[];
	ajouterLut: (lut: LutImportee) => void;
	supprimerLut: (id: string) => void;
}

export const useLutsStore = create<LutsStoreEtat>()(
	persist(
		(set) => ({
			luts: [],

			ajouterLut: (lut: LutImportee) =>
				set((etat) => {
					// Evite les doublons d'id
					if (etat.luts.some((l) => l.id === lut.id)) {
						return etat;
					}
					return { luts: [...etat.luts, lut] };
				}),

			supprimerLut: (id: string) =>
				set((etat) => ({
					luts: etat.luts.filter((l) => l.id !== id),
				})),
		}),
		{
			name: "pince-luts",
			partialize: (etat) => ({ luts: etat.luts }),
		},
	),
);
