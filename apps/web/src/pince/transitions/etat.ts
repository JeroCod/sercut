/** Jonction choisie (identifiant du clip sortant) : marqueur agrandi pendant que le panneau est ouvert. */
import { create } from "zustand";

export const useJonctionChoisie = create<{
	id: string | null;
	choisir: (id: string | null) => void;
}>()((set) => ({
	id: null,
	choisir: (id) => set({ id }),
}));
