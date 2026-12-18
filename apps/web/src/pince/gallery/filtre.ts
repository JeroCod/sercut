/** Filtre de la galerie pince, partagé : la barre rapide ouvre la galerie sur « Sons ». */
import { create } from "zustand";
import type { FiltreGalerie } from "../api/generations";

export const useFiltreGalerie = create<{
	filtre: FiltreGalerie;
	choisir: (filtre: FiltreGalerie) => void;
}>()((set) => ({
	filtre: "tout",
	choisir: (filtre) => set({ filtre }),
}));
