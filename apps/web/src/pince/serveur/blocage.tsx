"use client";
/**
 * Voile posé sur l'éditeur pendant une restauration : « Récupération de la version du
 * serveur… », avec la progression et « Annuler ». Il prend tous les clics (il couvre la page,
 * au-dessus des fenêtres), toutes les touches et tous les dépôts de fichiers (écouteurs en
 * capture sur `window`) : aucune retouche possible, donc ni sauvegarde ni envoi. Après
 * l'écriture, il reste pendant le rechargement (« Recharger » si le chargement est arrêté).
 */
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { rechargerSansQuestion } from "./rechargement";
import type { Blocage } from "./restauration-auto";

interface EtatVoile {
	id: string;
	phase: "telechargement" | "rechargement";
	fait: number;
	total: number;
	annuler: () => void;
}

let voile: EtatVoile | null = null;
const ecouteurs = new Set<() => void>();
const abandons = new Map<string, () => void>();

function poser(v: EtatVoile | null): void {
	voile = v;
	for (const f of ecouteurs) f();
}

const DANS_LE_VOILE = "[data-pince-restauration]";
const GESTES = [
	"keydown",
	"keyup",
	"keypress",
	"pointerdown",
	"pointerup",
	"mousedown",
	"mouseup",
	"click",
	"dblclick",
	"contextmenu",
	"wheel",
	"touchstart",
	"drop",
	"dragover",
	"dragenter",
	"paste",
	"cut",
];

/** Arrête un geste qui ne vise pas le voile lui-même. */
function avaler(e: Event): void {
	const cible = e.target;
	if (cible instanceof Element && cible.closest(DANS_LE_VOILE)) return;
	e.preventDefault();
	e.stopImmediatePropagation();
}

/** Pose le voile sur l'éditeur du montage `id` ; rend la poignée de la restauration. */
export function bloquerEditeur(id: string): Blocage {
	const controle = new AbortController();
	let annule = false;
	let retire = false;
	for (const g of GESTES) window.addEventListener(g, avaler, { capture: true, passive: false });
	const annuler = () => {
		annule = true;
		controle.abort();
	};
	poser({ id, phase: "telechargement", fait: 0, total: 0, annuler });
	const retirer = () => {
		if (retire) return;
		retire = true;
		for (const g of GESTES) window.removeEventListener(g, avaler, { capture: true });
		abandons.delete(id);
		if (voile?.id === id) poser(null);
	};
	// Éditeur quitté : téléchargements coupés, voile retiré (sans « Annuler »).
	abandons.set(id, () => controle.abort());
	return {
		signal: controle.signal,
		annule: () => annule,
		progres: (fait, total) => {
			if (voile?.id === id && voile.phase === "telechargement") poser({ ...voile, fait, total });
		},
		rechargement: () => {
			abandons.delete(id);
			if (voile?.id === id) poser({ ...voile, phase: "rechargement" });
		},
		retirer,
	};
}

/** Sortie de l'éditeur du montage : coupe sa restauration en cours (le voile est retiré par elle). */
export function abandonnerBlocage(id: string): void {
	abandons.get(id)?.();
}

function ecouter(f: () => void): () => void {
	ecouteurs.add(f);
	return () => {
		ecouteurs.delete(f);
	};
}

export function VoileRestauration() {
	const v = useSyncExternalStore(
		ecouter,
		() => voile,
		() => null,
	);
	if (!v || typeof document === "undefined") return null;
	const texte =
		v.phase === "rechargement"
			? "Version du serveur récupérée. Rechargement…"
			: v.total > 0
				? `Médias : ${v.fait} sur ${v.total}`
				: "Lecture du montage…";
	return createPortal(
		<div
			data-pince-restauration={v.phase}
			role="alertdialog"
			aria-modal="true"
			aria-label="Récupération de la version du serveur"
			className="bg-background/85 fixed inset-0 flex items-center justify-center backdrop-blur-sm"
			style={{ zIndex: 2147483000, pointerEvents: "auto" }}
			onPointerDown={(e) => e.stopPropagation()}
		>
			<div className="bg-card flex min-w-72 flex-col items-center gap-3 rounded-lg border p-6 shadow-lg">
				<p className="text-sm font-medium">Récupération de la version du serveur…</p>
				<p className="text-muted-foreground text-xs">{texte}</p>
				{v.phase === "telechargement" ? (
					<Button variant="outline" size="sm" onClick={v.annuler}>
						Annuler
					</Button>
				) : (
					<Button variant="outline" size="sm" onClick={rechargerSansQuestion}>
						Recharger
					</Button>
				)}
			</div>
		</div>,
		document.body,
	);
}
