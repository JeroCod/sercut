"use client";

/**
 * Onglet « Galerie pince » du panneau des médias : les créations du studio, à glisser sur la
 * timeline ou à poser à la tête de lecture (« + »). Seules les vignettes se chargent ici ; le
 * fichier n'est téléchargé qu'au dépôt (bridge/media.ts).
 *
 * SerCut v0.1 : en mode local, la galerie est indisponible (elle liste les créations du studio).
 * L'import local reste par glisser-déposer dans l'onglet Médias.
 */
import { appMode } from "@/env/mode";
import { avecSorte } from "../son/sorte";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { useEditor } from "@/editor/use-editor";
import { MASKABLE_ELEMENT_TYPES } from "@/timeline";
import { DEFAULT_NEW_ELEMENT_DURATION } from "@/timeline/creation";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, type MediaTime } from "@/wasm";
import { cn } from "@/utils/ui";
import { lireJson } from "../api/client";
import {
	type FiltreGalerie,
	type Generation,
	listerGenerations,
	messageGalerieVide,
	nomModeleCourt,
	nomOfficielCourt,
	passeFiltre,
	typeOpenCut,
	urlVignette,
	utilisable,
} from "../api/generations";
import { importerGeneration } from "../bridge/media";
import { useFiltreGalerie } from "./filtre";

const FILTRES: [FiltreGalerie, string][] = [
	["tout", "Tout"],
	["video", "Vidéos"],
	["image", "Images"],
	["son", "Sons"],
];

const ETATS: Record<string, string> = {
	attente: "en cours",
	echec: "échec",
	faite: "prête",
};

/** Noms officiels des modèles (catalogue du studio), chargés une fois. */
let nomsModeles: Promise<Map<string, string>> | null = null;
function chargerNomsModeles(): Promise<Map<string, string>> {
	if (!nomsModeles) {
		nomsModeles = Promise.all(
			["image", "video", "voix", "musique", "bruitage"].map((sorte) =>
				lireJson<{ modeles: { id: string; nom: string }[] }>(`/api/modeles?sorte=${sorte}`)
					.then((d) => d.modeles)
					.catch(() => []),
			),
		).then((listes) => {
			const m = new Map<string, string>();
			for (const x of listes.flat()) m.set(x.id, nomOfficielCourt(x.nom));
			return m;
		});
	}
	return nomsModeles;
}

export function GaleriePince() {
	// SerCut v0.1 : galerie indisponible en mode local.
	if (appMode() === "local") {
		return <GaleriePinceIndisponible />;
	}
	return <GaleriePinceServeur />;
}

function GaleriePinceIndisponible() {
	return (
		<PanelView title="Galerie pince">
			<p className="text-muted-foreground px-1 pt-1 text-sm" data-pince-galerie-indisponible>
				La galerie des créations studio n'est pas disponible en mode local.
				Importe tes médias par glisser-déposer dans l'onglet Médias.
			</p>
		</PanelView>
	);
}

function GaleriePinceServeur() {
	const [generations, setGenerations] = useState<Generation[]>([]);
	const [suite, setSuite] = useState(false);
	const [chargement, setChargement] = useState(true);
	const [erreur, setErreur] = useState<string | null>(null);
	const filtre = useFiltreGalerie((s) => s.filtre);
	const setFiltre = useFiltreGalerie((s) => s.choisir);
	const [noms, setNoms] = useState<Map<string, string>>(new Map());
	const jeton = useRef(0);

	const recharger = useCallback(async () => {
		const j = ++jeton.current;
		setChargement(true);
		setErreur(null);
		try {
			const page = await listerGenerations();
			if (j !== jeton.current) return;
			setGenerations(page.generations);
			setSuite(page.suite);
		} catch (e) {
			if (j === jeton.current) setErreur(e instanceof Error ? e.message : String(e));
		} finally {
			if (j === jeton.current) setChargement(false);
		}
	}, []);

	const plusAnciennes = useCallback(async () => {
		const derniere = generations.at(-1);
		if (!derniere) return;
		const j = ++jeton.current;
		setChargement(true);
		try {
			const page = await listerGenerations({ avant: derniere.id });
			if (j !== jeton.current) return;
			setGenerations((g) => [...g, ...page.generations.filter((x) => !g.some((y) => y.id === x.id))]);
			setSuite(page.suite);
		} catch (e) {
			if (j === jeton.current) setErreur(e instanceof Error ? e.message : String(e));
		} finally {
			if (j === jeton.current) setChargement(false);
		}
	}, [generations]);

	useEffect(() => {
		void recharger();
		void chargerNomsModeles().then(setNoms);
	}, [recharger]);

	const visibles = useMemo(() => generations.filter((g) => passeFiltre(g, filtre)), [generations, filtre]);
	const vide = messageGalerieVide({ total: generations.length, suite, visibles: visibles.length });

	return (
		<PanelView
			title="Galerie pince"
			actions={
				<button
					type="button"
					onClick={() => void recharger()}
					className="text-muted-foreground hover:text-foreground rounded px-2 py-1 text-sm"
					title="Recharger la galerie"
					aria-label="Recharger la galerie"
				>
					↻
				</button>
			}
		>
			<div className="flex flex-wrap gap-1 pb-3" role="tablist" aria-label="Filtrer la galerie">
				{FILTRES.map(([cle, libelle]) => (
					<button
						key={cle}
						type="button"
						role="tab"
						aria-selected={filtre === cle}
						onClick={() => setFiltre(cle)}
						className={cn(
							"rounded-full px-3 py-1 text-xs font-semibold",
							filtre === cle ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
						)}
					>
						{libelle}
					</button>
				))}
			</div>

			{erreur && (
				<p className="text-destructive pb-3 text-sm" role="alert">
					Galerie indisponible : {erreur}
				</p>
			)}

			{!chargement && !erreur && vide && (
				<p className="text-muted-foreground pb-3 text-sm">
					{vide === "vide"
						? "Aucune création ici. Elles se font dans l'onglet Générer."
						: "Aucun résultat pour ce filtre."}
				</p>
			)}

			<div className="grid gap-3 pb-3" style={{ gridTemplateColumns: "repeat(auto-fill, 7rem)" }}>
				{visibles.map((g) => (
					<CartePince key={g.id} g={g} nomModele={noms.get(g.modele) ?? nomModeleCourt(g.modele)} />
				))}
			</div>

			{suite && (
				<button
					type="button"
					disabled={chargement}
					onClick={() => void plusAnciennes()}
					className="text-muted-foreground hover:text-foreground mb-4 w-full rounded border py-2 text-sm"
				>
					{chargement ? "Chargement…" : "Voir les plus anciennes"}
				</button>
			)}
			{chargement && generations.length === 0 && (
				<p className="text-muted-foreground text-sm">Chargement de la galerie…</p>
			)}
		</PanelView>
	);
}

function CartePince({ g, nomModele }: { g: Generation; nomModele: string }) {
	const editor = useEditor();
	const pret = utilisable(g);
	const type = typeOpenCut(g.sorte) ?? "image";
	const nom = `n° ${g.id} · ${nomModele}`;

	const poserALaTete = async ({ currentTime }: { currentTime: MediaTime }) => {
		try {
			const media = await importerGeneration(g);
			if (!media) return;
			const duration =
				media.duration != null ? mediaTimeFromSeconds({ seconds: media.duration }) : DEFAULT_NEW_ELEMENT_DURATION;
			editor.timeline.insertElement({
				element: avecSorte(
					buildElementFromMedia({
						mediaId: media.id,
						mediaType: media.type,
						name: media.name,
						duration,
						startTime: currentTime,
					}),
					g.sorte,
				),
				placement: { mode: "auto" },
			});
		} catch (e) {
			toast.error(`Création n° ${g.id} non posée`, {
				description: e instanceof Error ? e.message : String(e),
			});
		}
	};

	return (
		<div
			className={cn("relative", !pret && "opacity-45")}
			title={pret ? `${nom}\n${g.prompt}` : `${nom} : ${ETATS[g.etat] ?? g.etat}${g.message ? `\n${g.message}` : ""}`}
			data-pince-generation={g.id}
			data-pince-sorte={g.sorte}
		>
			<DraggableItem
				name={nom}
				isDraggable={pret}
				shouldShowPlusOnDrag={false}
				isRounded={false}
				aspectRatio={1}
				preview={<ApercuPince g={g} pret={pret} />}
				dragData={{
					type: "pince",
					id: `pince-${g.id}`,
					name: nom,
					mediaType: type,
					generation: g,
					dureeSecondes: typeof g.reglages?.duree === "number" ? g.reglages.duree : undefined,
					...(type !== "audio" && { targetElementTypes: [...MASKABLE_ELEMENT_TYPES] }),
				}}
				onAddToTimeline={pret ? (args) => void poserALaTete(args) : undefined}
			/>
		</div>
	);
}

function ApercuPince({ g, pret }: { g: Generation; pret: boolean }) {
	const duree = typeof g.reglages?.duree === "number" ? `${g.reglages.duree} s` : null;
	return (
		<div className="bg-muted relative flex size-full items-center justify-center overflow-hidden">
			{pret && (g.sorte === "image" || g.sorte === "video") && g.media_id != null && (
				// biome-ignore lint/performance/noImgElement: vignette servie par le studio, hors next/image
				<img
					src={urlVignette(g.media_id)}
					alt=""
					loading="lazy"
					decoding="async"
					draggable={false}
					className="size-full object-cover"
				/>
			)}
			{pret && g.sorte === "video" && (
				<span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
					<span className="rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white">▶</span>
				</span>
			)}
			{(!pret || typeOpenCut(g.sorte) === "audio") && (
				<span className="text-muted-foreground px-1 text-center text-[11px] font-semibold uppercase">
					{pret ? g.sorte : (ETATS[g.etat] ?? g.etat)}
				</span>
			)}
			<span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-[#d7ff3a]">
				n° {g.id}
			</span>
			{duree && pret && (
				<span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">{duree}</span>
			)}
		</div>
	);
}
