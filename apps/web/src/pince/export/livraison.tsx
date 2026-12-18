"use client";

/**
 * Où va le film exporté : dans pince (défaut), sur le Mac, ou les deux. Si l'envoi vers pince
 * échoue, le rendu est gardé : « Réessayer l'envoi » ou « Télécharger », sans refaire le rendu.
 *
 * SerCut v0.1 : en mode local, seul le téléchargement local est disponible. L'envoi vers pince
 * et les options de destination sont masqués. Le code d'envoi est intact pour v0.2.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { downloadBuffer } from "@/export";
import { appMode } from "@/env/mode";
import { envoyerExport, type ExportPince } from "../bridge/export";

export type Destination = "pince" | "mac" | "les-deux";
const CLE = "pince-export-destination";

function destinationMemorisee(): Destination {
	try {
		const v = localStorage.getItem(CLE);
		if (v === "pince" || v === "mac" || v === "les-deux") return v;
	} catch {
		/* privé */
	}
	return "pince";
}

interface Rendu {
	buffer: ArrayBuffer;
	projet: string;
	nomFichier: string;
	mime: string;
}

interface EtatLivraison {
	destination: Destination;
	envoi: number | null;
	echec: { rendu: Rendu; message: string } | null;
	reussi: ExportPince | null;
}

/**
 * État de livraison hors des composants : il survit à la fermeture de la fenêtre d'export et à
 * la navigation interne de l'éditeur. Tant qu'un envoi est en cours ou qu'un rendu raté est
 * gardé, quitter la page demande confirmation.
 */
const useEtat = create<EtatLivraison>(() => ({
	destination: destinationMemorisee(),
	envoi: null,
	echec: null,
	reussi: null,
}));

/** Un envoi vers pince est en cours, ou un rendu raté est gardé : la page ne doit pas partir. */
export function exportGarde(): boolean {
	const { envoi, echec } = useEtat.getState();
	return envoi !== null || echec !== null;
}

function proteger(e: BeforeUnloadEvent) {
	if (exportGarde()) {
		e.preventDefault();
		e.returnValue = "";
	}
}
if (typeof window !== "undefined") window.addEventListener("beforeunload", proteger);

async function envoyer(rendu: Rendu): Promise<boolean> {
	if (useEtat.getState().envoi !== null) return false;
	useEtat.setState({ echec: null, envoi: 0, reussi: null });
	try {
		const nom = rendu.nomFichier.replace(/\.[a-z0-9]+$/i, "");
		const r = await envoyerExport({
			buffer: rendu.buffer,
			projet: rendu.projet,
			nom,
			mime: rendu.mime,
			onProgress: (f) => useEtat.setState({ envoi: f }),
		});
		useEtat.setState({ reussi: r, envoi: null });
		return true;
	} catch (e) {
		useEtat.setState({ echec: { rendu, message: e instanceof Error ? e.message : String(e) }, envoi: null });
		return false;
	}
}

export function useLivraison() {
	const etat = useEtat();
	// Le module est aussi évalué côté serveur (sans localStorage) : relire le choix au montage.
	useEffect(() => useEtat.setState({ destination: destinationMemorisee() }), []);

	const setDestination = (d: Destination) => {
		useEtat.setState({ destination: d });
		try {
			localStorage.setItem(CLE, d);
		} catch {
			/* privé */
		}
	};

	/** Livre un rendu ; rend vrai si tout est fait (la fenêtre peut se fermer). */
	const livrer = async (rendu: Rendu): Promise<boolean> => {
		useEtat.setState({ reussi: null });
		// SerCut v0.1 : en mode local, téléchargement direct sans envoi au studio.
		if (appMode() === "local") {
			downloadBuffer({ buffer: rendu.buffer, filename: rendu.nomFichier, mimeType: rendu.mime });
			return true;
		}
		const { destination } = useEtat.getState();
		if (destination !== "pince") {
			downloadBuffer({ buffer: rendu.buffer, filename: rendu.nomFichier, mimeType: rendu.mime });
		}
		if (destination === "mac") return true;
		return envoyer(rendu);
	};

	return {
		...etat,
		setDestination,
		livrer,
		envoyer,
		oublierEchec: () => useEtat.setState({ echec: null }),
	};
}

export function ChoixDestination({
	value,
	onChange,
}: {
	value: Destination;
	onChange: (d: Destination) => void;
}) {
	return (
		<RadioGroup
			value={value}
			onValueChange={(v) => {
				if (v === "pince" || v === "mac" || v === "les-deux") onChange(v);
			}}
		>
			<div className="flex items-center space-x-2">
				<RadioGroupItem value="pince" id="dest-pince" />
				<Label htmlFor="dest-pince">Enregistrer dans pince</Label>
			</div>
			<div className="flex items-center space-x-2">
				<RadioGroupItem value="mac" id="dest-mac" />
				<Label htmlFor="dest-mac">Télécharger sur le Mac</Label>
			</div>
			<div className="flex items-center space-x-2">
				<RadioGroupItem value="les-deux" id="dest-deux" />
				<Label htmlFor="dest-deux">Les deux</Label>
			</div>
		</RadioGroup>
	);
}

export function EnvoiEnCours({ fraction }: { fraction: number }) {
	return (
		<div className="space-y-2 p-3">
			<p className="text-muted-foreground text-sm">
				{fraction < 1
					? `Envoi vers pince… ${Math.round(fraction * 100)} %`
					: "Rangement dans pince… (vérification du film)"}
			</p>
			<Progress value={fraction * 100} className="w-full" />
		</div>
	);
}

export function EchecEnvoi({
	message,
	rendu,
	onReessayer,
	onFermer,
}: {
	message: string;
	rendu: Rendu;
	onReessayer: () => void;
	onFermer: () => void;
}) {
	return (
		<div className="space-y-3 p-3" role="alert">
			<div className="flex flex-col gap-1">
				<p className="text-destructive text-sm font-medium">Le film n'a pas pu être envoyé à pince</p>
				<p className="text-muted-foreground text-xs">{message}</p>
				<p className="text-muted-foreground text-xs">Le rendu est gardé : pas besoin de le refaire.</p>
			</div>
			<div className="flex gap-2">
				<Button size="sm" className="h-8 flex-1 text-xs" onClick={onReessayer}>
					Réessayer l'envoi
				</Button>
				<Button
					variant="outline"
					size="sm"
					className="h-8 flex-1 text-xs"
					onClick={() => downloadBuffer({ buffer: rendu.buffer, filename: rendu.nomFichier, mimeType: rendu.mime })}
				>
					Télécharger
				</Button>
			</div>
			<button type="button" className="text-muted-foreground w-full text-xs underline" onClick={onFermer}>
				Abandonner ce rendu
			</button>
		</div>
	);
}

export function EnvoiReussi({ r }: { r: ExportPince }) {
	return (
		<div className="border-b p-3 text-xs" role="status">
			<p className="font-medium text-[#d7ff3a]">Enregistré dans pince</p>
			{r.chemin && <p className="text-muted-foreground break-all">~/uploads/pince/{r.chemin}</p>}
		</div>
	);
}
