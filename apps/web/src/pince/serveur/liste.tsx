"use client";
/**
 * Liste des montages : ceux du serveur absents de ce navigateur s'ajoutent à la liste
 * d'OpenCut, avec la pastille « Sur le serveur ». Les ouvrir les restaure (accroche de
 * `ProjectManager.loadProject`).
 *
 * En mode local, la synchro serveur est entierement ignoree : seul l'IndexedDB est utilise.
 */
import { useEffect, useState } from "react";
import { appMode } from "@/env/mode";
import { lireJson } from "../api/client";
import { ecouterSuppressions, supprimesDeLaSession } from "./accroche";
import { type ProjetServeur, fusionnerProjets, type MetaProjet } from "./logique";

export function useMontagesServeur(): ProjetServeur[] {
	const [serveur, setServeur] = useState<ProjetServeur[]>([]);
	const [tour, setTour] = useState(0);
	useEffect(() => ecouterSuppressions(() => setTour((n) => n + 1)), []);
	useEffect(() => {
		// Mode local : pas de serveur pince, liste locale seule.
		if (appMode() !== "server") return;
		let vivant = true;
		lireJson<{ projets: ProjetServeur[] }>("/api/montages/projets")
			.then((d) => {
				if (vivant) setServeur(d.projets);
			})
			.catch(() => {
				/* studio injoignable : la liste locale seule */
			});
		return () => {
			vivant = false;
		};
	}, [tour]);
	return serveur;
}

/** La liste d'OpenCut complétée par les montages du serveur. */
export function useListeFusionnee<M extends MetaProjet>({
	locaux,
	tousLesLocaux,
	recherche,
}: {
	locaux: readonly M[];
	tousLesLocaux: readonly { id: string }[];
	recherche: string;
}) {
	const serveur = useMontagesServeur();
	// Montages locaux dont un changement n'est jamais parti (onglet fermé, hors ligne).
	// En mode local, le rattrapage des envois est desactive (pas de serveur).
	const ids = tousLesLocaux.map((p) => p.id).join(",");
	useEffect(() => {
		if (!ids || appMode() !== "server") return;
		void import("./envoi")
			.then((m) => m.rattraperEnvois(ids.split(",")))
			.catch((e) => console.warn("[pince] rattrapage des envois impossible", e));
	}, [ids]);
	return fusionnerProjets({
		locaux,
		tousLesLocaux: new Set(tousLesLocaux.map((p) => p.id)),
		serveur,
		recherche,
		retires: supprimesDeLaSession(),
	});
}

export function PastilleServeur({ className = "" }: { className?: string }) {
	return (
		<span
			className={`inline-flex items-center rounded-sm bg-sky-500/15 px-1.5 py-0.5 text-[11px] font-medium text-sky-300 ${className}`}
			title="Ce montage est sur le serveur, pas encore dans ce navigateur. L'ouvrir le télécharge."
		>
			Sur le serveur
		</span>
	);
}
