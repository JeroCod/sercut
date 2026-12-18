"use client";

/**
 * Barre rapide sous l'aperçu (ergonomie étudiée sur Videoleap, REA) : la rangée d'outils
 * dépend de la sélection ; un outil à valeur montre sa valeur à la place de l'icône et ouvre
 * le curseur unique, qui remplace la rangée. Toute modification passe par les commandes
 * d'OpenCut (annulables) : actions « split », « duplicate-selected », « delete-selected »,
 * `insertElement`, et pour les réglages `previewElements` (aperçu) puis `updateElements`
 * (une étape, UpdateElementsCommand).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { HugeiconsIcon } from "@hugeicons/react";
import "../filtres/outil";
import "./proprietes/transformer";
import { invokeAction } from "@/actions";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import {
	getParamChannelLayout,
	coerceParamValue,
	type ParamValue,
} from "@/params";
import { getElementParam } from "@/params/registry";
import { hasKeyframesForPath } from "@/animation/keyframe-query";
import { upsertPathKeyframe } from "@/animation/keyframes";
import { findTrackInSceneTracks, type SceneTracks, type TimelineElement } from "@/timeline";
import { applyElementUpdate } from "@/timeline/update-pipeline";
import { buildTextElement } from "@/timeline/element-utils";
import { DEFAULTS } from "@/timeline/defaults";
import type { MediaTime } from "@/wasm";
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { cn } from "@/utils/ui";
import { useFiltreGalerie } from "../gallery/filtre";
import { CadrePanneau } from "./cadre-panneau";
import { useFermeturePanneau } from "./use-fermeture-panneau";
import { useLargeurBarre } from "./use-largeur-barre";
import { MenuPlus } from "./menu-plus";
import { repartirOutils, type EntreeOutil } from "./repartition";
import { CurseurUnique } from "./curseur-unique";
import { enregistrerOutilsDeBase } from "./outils-de-base";
import { enregistrerOutilFiger } from "../figer/outil";
import "./outils-inverser-fusion";
import "../son/outils-son";
import {
	abonnerRegistre,
	type ActionsBarre,
	type ContexteBarre,
	type ElementChoisi,
	type OutilBarre,
	type OutilValeur,
	outilsPour,
	prendreDemande,
	sorteDeSelection,
	versionRegistre,
} from "./registre";
import { chargerEssaisSiDemandes } from "../essais";

enregistrerOutilsDeBase();
enregistrerOutilFiger();
// Aides des parcours de vérification : seulement si le drapeau d'essai est posé.
chargerEssaisSiDemandes();

// ── Lecture et écriture d'une valeur, par les chemins du panneau des propriétés ──

// lireValeur est defini dans lire-valeur.ts (fichier dedie) pour eviter la dependance circulaire
// barre-rapide -> menu-plus -> barre-rapide. On l'importe et on le re-exporte pour compatibilite.
export { lireValeur } from "./lire-valeur";
import { lireValeur } from "./lire-valeur";

function tempsLocal(element: TimelineElement, temps: number) {
	const local = temps - element.startTime;
	return { local, dans: local >= 0 && local <= element.duration };
}

export function patchValeur(
	outil: OutilValeur,
	element: TimelineElement,
	valeur: number,
	temps: number,
): Partial<TimelineElement> {
	const cible = outil.cible;
	if (cible.sorte === "patch") return cible.patch(element, valeur);
	const brut = cible.depuisAffichage(valeur);
	const param = getElementParam({ element, key: cible.cle });
	const { local, dans } = tempsLocal(element, temps);
	// Paramètre animé et tête de lecture dans le clip : image clé à la tête (comme les propriétés).
	if (param && dans && hasKeyframesForPath({ animations: element.animations, propertyPath: cible.cle })) {
		return {
			animations: upsertPathKeyframe({
				animations: element.animations,
				propertyPath: cible.cle,
				time: local as MediaTime,
				value: brut,
				channelLayout: getParamChannelLayout({ param }),
				coerceValue: ({ value }: { value: ParamValue }) => coerceParamValue({ param, value }),
			}),
		};
	}
	return { params: { [cible.cle]: brut } } as Partial<TimelineElement>;
}

// ── Actions de la barre : commandes et actions d'OpenCut ──

function elementValide(editor: EditorCore, choisi: ElementChoisi): TimelineElement | null {
	const tracks = editor.scenes.getActiveSceneOrNull()?.tracks;
	if (!tracks) return null;
	return (
		findTrackInSceneTracks({ tracks, trackId: choisi.trackId })?.elements.find(
			(el) => el.id === choisi.element.id,
		) ?? null
	);
}

function creerActions(editor: EditorCore): ActionsBarre {
	return {
		scinder: () => invokeAction("split"),
		dupliquer: () => invokeAction("duplicate-selected"),
		supprimer: () => invokeAction("delete-selected"),
		ajouterTexte: () => {
			// Comme l'onglet Texte : texte par défaut à la tête de lecture, sélectionné aussitôt.
			editor.timeline.insertElement({
				element: buildTextElement({
					raw: DEFAULTS.text.element,
					startTime: editor.playback.getCurrentTime(),
				}),
				placement: { mode: "auto" },
			});
		},
		ouvrirGalerie: (filtre) => {
			useAssetsPanelStore.getState().setActiveTab("pince");
			useFiltreGalerie.getState().choisir(filtre);
		},
		ouvrirAudio: () => useAssetsPanelStore.getState().setActiveTab("audio"),
		apercu: (choisi, patch) => {
			const tracks = editor.scenes.getActiveSceneOrNull()?.tracks;
			const element = elementValide(editor, choisi);
			if (!tracks || !element) return;
			const suivant = applyElementUpdate({
				element,
				patch,
				context: { tracks, trackId: choisi.trackId },
			});
			editor.timeline.previewElements({
				updates: [{ trackId: choisi.trackId, elementId: element.id, updates: suivant }],
			});
		},
		valider: (choisi, patch) => {
			editor.timeline.discardPreview();
			editor.timeline.updateElements({
				updates: [{ trackId: choisi.trackId, elementId: choisi.element.id, patch }],
			});
		},
		abandonner: () => editor.timeline.discardPreview(),
		basculerSonSource: (choisi) =>
			editor.timeline.toggleSourceAudioSeparation({ trackId: choisi.trackId, elementId: choisi.element.id }),
	};
}

// ── Composants ──

function useTempsLecture(editor: EditorCore): number {
	const [temps, setTemps] = useState<number>(() => editor.playback.getCurrentTime());
	useEffect(() => {
		const a = editor.playback.onUpdate(setTemps);
		const b = editor.playback.onSeek(setTemps);
		return () => {
			a();
			b();
		};
	}, [editor.playback]);
	return temps;
}

function elementsChoisis(tracks: SceneTracks | null, refs: { trackId: string; elementId: string }[]) {
	if (!tracks) return [];
	return refs.flatMap(({ trackId, elementId }) => {
		const element = findTrackInSceneTracks({ tracks, trackId })?.elements.find((el) => el.id === elementId);
		return element ? [{ trackId, element }] : [];
	});
}

export function BarreRapide({ hotePanneau }: { hotePanneau?: HTMLElement | null }) {
	const editor = useEditor();
	const versionOutils = useSyncExternalStore(abonnerRegistre, versionRegistre, versionRegistre);
	const refs = useEditor((e) => e.selection.getSelectedElements());
	const tracks = useEditor((e) => e.scenes.getActiveSceneOrNull()?.tracks ?? null);
	const temps = useTempsLecture(editor);
	const actions = useMemo(() => creerActions(editor), [editor]);

	const elements = useMemo(() => elementsChoisis(tracks, refs), [tracks, refs]);
	const ctx: ContexteBarre = {
		sorte: sorteDeSelection(elements.map((c) => c.element)),
		elements,
		element: elements.length === 1 ? elements[0] : null,
		tempsLecture: temps,
		pistes: tracks,
		mediaDe: (id) => editor.media.getAssets().find((a) => a.id === id),
	};
	const outils = outilsPour(ctx);

	const [ouvert, setOuvert] = useState<string | null>(null);
	const cleSelection = elements.map((c) => c.element.id).join(",");
	// Nouvelle sélection : retour à la rangée, sauf outil demandé pour elle (marqueur de jonction…).
	// biome-ignore lint/correctness/useExhaustiveDependencies: la clé de sélection suffit
	useEffect(() => setOuvert(prendreDemande(cleSelection)), [cleSelection]);
	// Demande pour la sélection déjà en place.
	// biome-ignore lint/correctness/useExhaustiveDependencies: réagit aux demandes (version du registre)
	useEffect(() => {
		const demande = prendreDemande(cleSelection);
		if (demande) setOuvert(demande);
	}, [versionOutils]);
	const fermer = useCallback(() => setOuvert(null), []);

	const outilOuvert = ouvert ? (outils.find((o) => o.id === ouvert) ?? null) : null;

	// Contenu de l'outil ouvert (curseur unique pour « valeur », panneau pour « panneau »).
	// Rendu soit en cadre flottant dans l'hôte (portail), soit en repli inline sans hôte.
	let contenuOuvert: React.ReactNode = null;
	if (outilOuvert?.sorte === "valeur" && ctx.element) {
		contenuOuvert = (
			<CurseurUnique
				key={`${outilOuvert.id}:${ctx.element.element.id}`}
				outil={outilOuvert}
				valeurInitiale={lireValeur(outilOuvert, ctx.element.element, temps)}
				apercu={(v) => {
					const c = ctx.element;
					if (c) actions.apercu(c, patchValeur(outilOuvert, c.element, v, editor.playback.getCurrentTime()));
				}}
				valider={(v) => {
					const c = ctx.element;
					const el = c && elementValide(editor, c);
					if (c && el)
						actions.valider(c, patchValeur(outilOuvert, el, v, editor.playback.getCurrentTime()));
				}}
				abandonner={actions.abandonner}
				fermer={fermer}
			/>
		);
	} else if (outilOuvert?.sorte === "panneau") {
		contenuOuvert = <outilOuvert.Panneau ctx={ctx} actions={actions} fermer={fermer} />;
	}

	const refCadre = useRef<HTMLElement | null>(null);
	useFermeturePanneau({ ouvert: !!outilOuvert && !!hotePanneau, fermer, refPanneau: refCadre });

	return (
		<div
			data-pince-barre={ctx.sorte}
			role="toolbar"
			aria-label="Outils rapides"
			className="border-border flex h-[68px] shrink-0 items-center border-t px-4"
		>
			{/* La rangée est toujours affichée ; un panneau ouvert la laisse visible et flotte au-dessus. */}
			{outilOuvert && !hotePanneau ? (
				// Repli (pas d'hôte dans l'aperçu) : comportement inline d'avant, le contenu remplace la rangée.
				contenuOuvert
			) : (
				<Rangee outils={outils} ctx={ctx} temps={temps} onOutil={(o) => {
					if (o.sorte === "action") o.executer(ctx, actions);
					else setOuvert((actuel) => (actuel === o.id ? null : o.id));
				}} />
			)}
			{outilOuvert && hotePanneau
				? createPortal(
						<div ref={(n) => { refCadre.current = n; }} style={{ width: "100%", height: "100%", display: "flex", alignItems: "flex-end", justifyContent: "center", pointerEvents: "none" }}>
							<CadrePanneau
								titre={outilOuvert.libelleSelon?.(ctx) ?? outilOuvert.libelle}
								fermer={fermer}
								largeur={(outilOuvert.sorte !== "action" ? outilOuvert.largeur : undefined) ?? "moyen"}
								pied={outilOuvert.sorte === "panneau" && outilOuvert.Pied ? <outilOuvert.Pied ctx={ctx} actions={actions} fermer={fermer} /> : undefined}
							>
								{contenuOuvert}
							</CadrePanneau>
						</div>,
						hotePanneau,
					)
				: null}
		</div>
	);
}

// Largeur réservée pour le bouton « Plus » (icône + libellé, même gabarit qu'un outil) + le gap.
const LARGEUR_PLUS = 68 + 4;
// Largeur ajoutée par le séparateur qui précède le groupe système (marge 2×8 px + trait 1 px).
const LARGEUR_SEPARATEUR = 17;

/**
 * Largeur naturelle estimée d'un outil, STABLE : elle dépend du libellé, jamais de la valeur
 * affichée (Volume réserve la même largeur à « 9 » et à « 100 »). Un bouton fait au minimum
 * 64 px (`min-w-16`) ; seul un libellé long dépasse ce plancher (≈ 5,3 px/caractère à 11 px
 * + 16 px de marge interne `px-2`). Calibré sur le rendu réel : Scinder/Volume ≈ 64 px,
 * Animation/Dupliquer ≈ 67-68 px. On ajoute le gap entre boutons (4 px) pour coller à la somme.
 */
function largeurOutil(o: OutilBarre, ctx: ContexteBarre): number {
	const libelle = o.libelleSelon?.(ctx) ?? o.libelle;
	const contenu = Math.ceil(libelle.length * 5.3) + 16;
	return Math.max(64, contenu) + 4;
}

function Rangee({
	outils,
	ctx,
	temps,
	onOutil,
}: {
	outils: OutilBarre[];
	ctx: ContexteBarre;
	temps: number;
	onOutil: (o: OutilBarre) => void;
}) {
	const refRangee = useRef<HTMLDivElement | null>(null);
	const largeurDisponible = useLargeurBarre(refRangee as React.RefObject<HTMLElement>);

	// Répartition : largeurs naturelles stables → visibles dans la barre, le reste dans « Plus ».
	// Le séparateur avant le groupe système ne compte que si au moins un outil système est visible ;
	// pour rester simple et stable, on l'ajoute à la largeur du premier outil système.
	const entrees: EntreeOutil[] = useMemo(() => {
		let vuSysteme = false;
		return outils.map((o) => {
			const premierSysteme = o.groupe === "systeme" && !vuSysteme;
			if (o.groupe === "systeme") vuSysteme = true;
			return {
				id: o.id,
				priorite: o.priorite ?? 0,
				largeur: largeurOutil(o, ctx) + (premierSysteme ? LARGEUR_SEPARATEUR : 0),
			};
		});
		// biome-ignore lint/correctness/useExhaustiveDependencies: dépend du contexte via les libellés
	}, [outils, ctx.sorte, ctx.element?.element.id]);

	const { visibles, supplementaires } = useMemo(() => {
		// Avant la première mesure (largeur 0), on affiche tout : évite un « Plus » fantôme au montage.
		if (largeurDisponible <= 0) {
			return { visibles: outils.map((o) => o.id), supplementaires: [] as string[] };
		}
		return repartirOutils({ outils: entrees, largeurDisponible, largeurPlus: LARGEUR_PLUS });
	}, [entrees, largeurDisponible, outils]);

	const parId = useMemo(() => new Map(outils.map((o) => [o.id, o])), [outils]);
	const outilsVisibles = visibles.map((id) => parId.get(id)).filter((o): o is OutilBarre => !!o);
	const outilsSupplementaires = supplementaires
		.map((id) => parId.get(id))
		.filter((o): o is OutilBarre => !!o);

	if (outils.length === 0) return null;

	return (
		// Centrée tant qu'elle tient ; le débordement part dans « Plus ». Le `overflow-x-auto` ne
		// sert plus que de repli extrême (si même un outil + « Plus » ne tiennent pas).
		<div className="flex min-w-0 flex-1 overflow-x-auto" data-pince-rangee ref={refRangee}>
			<div className="mx-auto flex w-max items-center gap-1">
				{outilsVisibles.map((o, i) => {
					const empeche = o.empechement?.(ctx) ?? null;
					const libelle = o.libelleSelon?.(ctx) ?? o.libelle;
					const avantSysteme =
						o.groupe === "systeme" && outilsVisibles[i - 1]?.groupe !== "systeme" && i > 0;
					const valeur =
						o.sorte === "valeur" && ctx.element
							? o.formater(lireValeur(o, ctx.element.element, temps))
							: (o.valeurAffichee?.(ctx) ?? null);
					return (
						<div key={o.id} className="flex items-center">
							{avantSysteme && <span className="bg-border mx-2 h-8 w-px" aria-hidden="true" />}
							<button
								type="button"
								data-pince-outil={o.id}
								disabled={!!empeche}
								title={empeche ?? o.aide?.(ctx) ?? libelle}
								aria-label={valeur ? `${libelle} : ${valeur}` : libelle}
								onClick={() => onOutil(o)}
								className={cn(
									"text-foreground hover:bg-accent focus-visible:ring-ring flex h-14 min-w-16 flex-col items-center justify-center gap-1 rounded-md px-2 outline-none focus-visible:ring-2",
									"disabled:text-muted-foreground disabled:hover:bg-transparent disabled:cursor-not-allowed disabled:opacity-60",
								)}
							>
								<span className="flex h-6 items-center justify-center">
									{valeur !== null ? (
										<span className="text-primary text-[15px] font-semibold tabular-nums leading-none">{valeur}</span>
									) : o.icone ? (
										<HugeiconsIcon icon={o.icone} size={20} strokeWidth={1.75} />
									) : null}
								</span>
								<span className="text-[11px] leading-none">{libelle}</span>
							</button>
						</div>
					);
				})}
				{outilsSupplementaires.length > 0 && (
					<MenuPlus outils={outilsSupplementaires} ctx={ctx} onOutil={onOutil} />
				)}
			</div>
		</div>
	);
}
