"use client";

/**
 * Outils « Filtres » (rang 70) et « Ajuster » (rang 80) de la barre rapide, pour un clip vidéo
 * ou une image (étude REA Videoleap, sans en reprendre noms ni visuels).
 * - Filtres : tuiles « Aucun » puis les préréglages, chacune avec un aperçu de l'image courante
 *   du clip (même dessin que le rendu, `dessinerPlan`) ; intensité au curseur (0 à 100, défaut
 *   80). Survol d'une tuile : aperçu en direct (sans historique) ; clic : une étape annulable.
 * - Ajuster : sept réglages (−100 à 100, défaut 0). Un clic sur un réglage ouvre le curseur
 *   unique de la barre ; chaque relâchement est une étape annulable. « Remettre à zéro » : une
 *   seule étape pour les sept.
 * Les valeurs vont dans `element.params` (clés `pinceFiltre…`, `pinceAjuster…`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ColorsIcon, SlidersHorizontalIcon, Sun03Icon, DropletIcon, Sun01Icon, TemperatureIcon, PaintBoardIcon, CenterFocusIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { videoCache } from "@/services/video-cache/service";
import { loadImageSource } from "@/services/renderer/nodes/image-node";
import { cn } from "@/utils/ui";
import { CurseurUnique } from "../barre/curseur-unique";
import { ECHELLE_REGLAGE } from "../barre/curseur";
import { useSuiviApercu } from "../barre/suivi-apercu";
import { type ElementChoisi, enregistrerOutil, type OutilValeur, type PanneauBarreProps } from "../barre/registre";
import { tempsSourceSecondes } from "../figer/logique";
import {
	AUCUN,
	ajusterNeutre,
	FILTRES,
	formatSigne,
	type IdReglage,
	INTENSITE,
	lireReglages,
	patchAjusterNeutre,
	patchFiltre,
	patchReglage,
	planDe,
	REGLAGES,
	resumeAjuster,
	resumeFiltre,
} from "./logique";
import { dessinerPlan } from "./rendu";

let fait = false;

export function enregistrerOutilsFiltres(): void {
	if (fait) return;
	fait = true;
	enregistrerOutil({
		sorte: "panneau",
		id: "filtres",
		libelle: "Filtres",
		icone: ColorsIcon,
		pour: ["video", "image"],
		ordre: 70,
		largeur: "grand",
		famille: "image",
		priorite: 90,
		valeurAffichee: (ctx) => (ctx.element ? resumeFiltre(lireReglages(ctx.element.element.params)) : null),
		Panneau: PanneauFiltres,
	});
	enregistrerOutil({
		sorte: "panneau",
		id: "ajuster",
		libelle: "Ajuster",
		icone: SlidersHorizontalIcon,
		pour: ["video", "image"],
		ordre: 80,
		largeur: "grand",
		famille: "image",
		priorite: 70,
		valeurAffichee: (ctx) => (ctx.element ? resumeAjuster(lireReglages(ctx.element.element.params).ajuster) : null),
		Panneau: PanneauAjuster,
	});
}

const asPatch = (params: Record<string, unknown>) => ({ params }) as Partial<TimelineElement>;

// ── Image courante du clip, en petit (pour les tuiles) ──

const VIGNETTE_L = 128;
const VIGNETTE_H = 72;

/** Image du clip à la tête de lecture (sinon à son début), recadrée en 128 × 72. */
async function imageCourante(editor: EditorCore, el: TimelineElement): Promise<HTMLCanvasElement | null> {
	if (el.type !== "video" && el.type !== "image") return null;
	const media = editor.media.getAssets().find((a) => a.id === el.mediaId);
	if (!media) return null;
	let source: CanvasImageSource | null = null;
	let l = 0;
	let h = 0;
	if (el.type === "video") {
		if (!media.file) return null;
		const secondes =
			tempsSourceSecondes(el, editor.playback.getCurrentTime(), TICKS_PER_SECOND) ?? el.trimStart / TICKS_PER_SECOND;
		// Voie à part : les tuiles ne prennent pas le décodeur de l'aperçu (autre temps).
		const frame = await videoCache.getFrameAt({ mediaId: media.id, file: media.file, time: secondes, voie: "tuiles" });
		if (!frame) return null;
		source = frame.canvas;
		l = frame.canvas.width;
		h = frame.canvas.height;
	} else {
		if (!media.url) return null;
		const img = await loadImageSource({ url: media.url });
		source = img.source;
		l = img.width;
		h = img.height;
	}
	if (!source || l <= 0 || h <= 0) return null;
	// Copie aussitôt : la toile du décodeur est recyclée.
	const toile = document.createElement("canvas");
	toile.width = VIGNETTE_L;
	toile.height = VIGNETTE_H;
	const g = toile.getContext("2d");
	if (!g) return null;
	const k = Math.max(VIGNETTE_L / l, VIGNETTE_H / h);
	g.drawImage(source, (VIGNETTE_L - l * k) / 2, (VIGNETTE_H - h * k) / 2, l * k, h * k);
	return toile;
}

function useImageCourante(choisi: ElementChoisi | null): HTMLCanvasElement | null {
	const editor = useEditor();
	const [image, setImage] = useState<HTMLCanvasElement | null>(null);
	const el = choisi?.element;
	const cle = el ? `${el.id}:${el.type === "video" || el.type === "image" ? el.mediaId : ""}` : "";
	// biome-ignore lint/correctness/useExhaustiveDependencies: une fois par clip (et par média)
	useEffect(() => {
		let vivant = true;
		if (!el) {
			setImage(null);
			return;
		}
		imageCourante(editor, el)
			.then((t) => vivant && setImage(t))
			.catch(() => vivant && setImage(null));
		return () => {
			vivant = false;
		};
	}, [cle, editor]);
	return image;
}

/** Tuile : l'image courante passée par le plan (ou telle quelle). */
function Apercu({ image, plan }: { image: HTMLCanvasElement | null; plan: ReturnType<typeof planDe> }) {
	const toile = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const c = toile.current;
		const g = c?.getContext("2d");
		if (!c || !g) return;
		g.clearRect(0, 0, c.width, c.height);
		if (!image) {
			g.fillStyle = "#2a2a2a";
			g.fillRect(0, 0, c.width, c.height);
			return;
		}
		if (plan) dessinerPlan(g, image, c.width, c.height, plan, false);
		else g.drawImage(image, 0, 0, c.width, c.height);
	}, [image, plan]);
	return <canvas ref={toile} width={VIGNETTE_L} height={VIGNETTE_H} className="block h-full w-full" aria-hidden="true" />;
}

// ── Panneau Filtres ──

const formatIntensite = (v: number) => `${Math.round(v)}`;

export function PanneauFiltres({ ctx, actions, fermer }: PanneauBarreProps) {
	const choisi = ctx.element;
	const reglages = lireReglages(choisi?.element.params);
	const image = useImageCourante(choisi);

	const [intensite, setIntensite] = useState(reglages.intensite);
	const geste = useRef(false);
	const intensiteRef = useRef(reglages.intensite);
	// Hors geste, suit la valeur validée (Annuler pendant que le panneau est ouvert).
	useEffect(() => {
		if (!geste.current) {
			intensiteRef.current = reglages.intensite;
			setIntensite(reglages.intensite);
		}
	}, [reglages.intensite]);

	const choisir = (id: string) => {
		if (!choisi || id === reglages.filtre) return;
		suiviRef.current?.valide();
		actions.valider(choisi, asPatch(patchFiltre(id, intensiteRef.current)));
	};
	const survoler = (id: string) => {
		if (!choisi || geste.current) return;
		actions.apercu(choisi, asPatch(patchFiltre(id, intensiteRef.current)));
		suiviRef.current?.montrer();
	};
	const quitter = () => {
		if (!geste.current) suiviRef.current?.retirer();
	};

	const terminerGeste = () => {
		if (!geste.current) return;
		geste.current = false;
		if (!choisi) return;
		if (intensiteRef.current !== reglages.intensite) actions.valider(choisi, asPatch(patchFiltre(reglages.filtre, intensiteRef.current)));
		else actions.abandonner();
	};
	const terminerRef = useRef(terminerGeste);
	terminerRef.current = terminerGeste;
	// Panneau fermé pendant un survol ou un geste (Échap) : rien ne reste dans l'aperçu.
	const suivi = useSuiviApercu(actions.abandonner, () => terminerRef.current());
	const suiviRef = useRef(suivi);
	suiviRef.current = suivi;
	const champ = useRef<HTMLInputElement>(null);
	useEffect(() => {
		const el = champ.current;
		const surChange = () => terminerRef.current();
		el?.addEventListener("change", surChange);
		return () => el?.removeEventListener("change", surChange);
	}, []);

	// Plans des tuiles : filtre à l'intensité du curseur, avec les réglages Ajuster du clip.
	const ajusterCle = JSON.stringify(reglages.ajuster);
	// biome-ignore lint/correctness/useExhaustiveDependencies: la clé des réglages suffit
	const plans = useMemo(
		() =>
			new Map(
				[AUCUN, ...FILTRES.map((f) => f.id)].map((id) => [id, planDe({ filtre: id, intensite, ajuster: reglages.ajuster })]),
			),
		[intensite, ajusterCle],
	);
	const inactif = reglages.filtre === AUCUN;

	return (
		<div className="flex min-w-0 flex-1 flex-col gap-3 p-4" data-pince-panneau="filtres">
			<div
				role="listbox"
				aria-label="Filtres"
				style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 104px), 1fr))" }}
			>
				{[{ id: AUCUN, nom: "Aucun" }, ...FILTRES].map((f) => {
					const pose = reglages.filtre === f.id;
					return (
						<button
							key={f.id}
							type="button"
							role="option"
							aria-selected={pose}
							data-pince-filtre={f.id}
							title={f.nom}
							onClick={() => choisir(f.id)}
							onMouseEnter={() => survoler(f.id)}
							onMouseLeave={quitter}
							onFocus={() => survoler(f.id)}
							onBlur={quitter}
							className={cn(
								"hover:bg-accent focus-visible:ring-ring flex flex-col items-center gap-1 rounded-md p-1 outline-none focus-visible:ring-2",
								pose && "bg-accent ring-primary ring-1",
							)}
						>
							<div className="aspect-video w-full overflow-hidden rounded-lg">
								<Apercu image={image} plan={plans.get(f.id) ?? null} />
							</div>
							<span className={cn("w-full px-0.5 text-center text-[10px] leading-[12px]", pose && "text-primary font-semibold")}>
								{f.nom}
							</span>
						</button>
					);
				})}
			</div>
			<div className={cn("flex items-center gap-2", inactif && "opacity-40")}>
				<span className="text-muted-foreground w-12 shrink-0 text-[10px] leading-none">Intensité</span>
				<output data-pince-intensite className="text-primary w-8 shrink-0 text-right text-sm font-semibold tabular-nums">
					{formatIntensite(intensite)}
				</output>
				<div className="relative h-8 min-w-0 flex-1">
					<div className="pointer-events-none absolute inset-y-0 left-[9px] right-[9px] flex items-center">
						<div className="bg-muted relative h-1 w-full rounded-full">
							<div className="bg-primary absolute inset-y-0 left-0 rounded-full" style={{ width: `${intensite}%` }} />
						</div>
					</div>
					<input
						ref={champ}
						type="range"
						data-pince-curseur-intensite
						className="pince-curseur absolute inset-0 h-full w-full"
						min={INTENSITE.min}
						max={INTENSITE.max}
						step={1}
						value={intensite}
						disabled={inactif}
						aria-label="Intensité du filtre"
						aria-valuetext={formatIntensite(intensite)}
						title="Double-clic : 80"
						onChange={(ev) => {
							const v = Math.round(Number(ev.currentTarget.value));
							geste.current = true;
							intensiteRef.current = v;
							setIntensite(v);
							if (choisi) actions.apercu(choisi, asPatch(patchFiltre(reglages.filtre, v)));
						}}
						onKeyUp={() => terminerRef.current()}
						onBlur={() => terminerRef.current()}
						onDoubleClick={() => {
							geste.current = true;
							intensiteRef.current = INTENSITE.defaut;
							setIntensite(INTENSITE.defaut);
							terminerRef.current();
						}}
					/>
				</div>
				<button
					type="button"
					onClick={() => {
						terminerRef.current();
						fermer();
					}}
					className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 shrink-0 rounded-md px-4 text-sm font-semibold"
				>
					OK
				</button>
			</div>
		</div>
	);
}

// ── Panneau Ajuster ──

const ICONES: Record<IdReglage, IconSvgElement | null> = {
	luminosite: Sun03Icon,
	contraste: null,
	saturation: DropletIcon,
	exposition: Sun01Icon,
	temperature: TemperatureIcon,
	teinte: PaintBoardIcon,
	vignette: CenterFocusIcon,
};

function IconeContraste() {
	return (
		<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
			<path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
		</svg>
	);
}

function outilDuReglage(id: IdReglage): OutilValeur {
	const r = REGLAGES.find((x) => x.id === id) ?? REGLAGES[0];
	return {
		sorte: "valeur",
		id: `ajuster-${r.id}`,
		libelle: r.nom,
		pour: [],
		ordre: 0,
		echelle: ECHELLE_REGLAGE,
		formater: formatSigne,
		cible: {
			sorte: "patch",
			lire: (el) => lireReglages(el.params).ajuster[r.id],
			patch: (_el, v) => asPatch(patchReglage(r.id, v)),
		},
	};
}

export function PanneauAjuster({ ctx, actions, fermer }: PanneauBarreProps) {
	const choisi = ctx.element;
	const valeurs = lireReglages(choisi?.element.params).ajuster;
	const [ouvert, setOuvert] = useState<IdReglage | null>(null);
	const ouvertRef = useRef(ouvert);
	ouvertRef.current = ouvert;
	const outil = useMemo(() => (ouvert ? outilDuReglage(ouvert) : null), [ouvert]);

	if (outil && ouvert && choisi) {
		return (
			<CurseurUnique
				key={`${outil.id}:${choisi.element.id}`}
				outil={outil}
				valeurInitiale={valeurs[ouvert]}
				apercu={(v) => actions.apercu(choisi, asPatch(patchReglage(ouvert, v)))}
				valider={(v) => actions.valider(choisi, asPatch(patchReglage(ouvert, v)))}
				abandonner={actions.abandonner}
				fermer={() => setOuvert(null)}
			/>
		);
	}

	const neutre = ajusterNeutre(valeurs);
	return (
		<div className="flex min-w-0 flex-1 flex-col gap-3 p-4" data-pince-panneau="ajuster">
			<div
				style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 104px), 1fr))" }}
			>
				{REGLAGES.map((r) => {
					const v = valeurs[r.id];
					const icone = ICONES[r.id];
					return (
						<button
							key={r.id}
							type="button"
							data-pince-reglage={r.id}
							aria-label={v !== 0 ? `${r.nom} : ${formatSigne(v)}` : r.nom}
							title={r.nom}
							onClick={() => setOuvert(r.id)}
							className="text-foreground hover:bg-accent focus-visible:ring-ring flex h-14 flex-col items-center justify-center gap-1 rounded-md px-2 outline-none focus-visible:ring-2"
						>
							<span className="flex h-6 items-center justify-center">
								{v !== 0 ? (
									<span className="text-primary text-[15px] font-semibold tabular-nums leading-none">{formatSigne(v)}</span>
								) : icone ? (
									<HugeiconsIcon icon={icone} size={20} strokeWidth={1.75} />
								) : (
									<IconeContraste />
								)}
							</span>
							<span className="text-[11px] leading-none">{r.nom}</span>
						</button>
					);
				})}
			</div>
			<div className="flex items-center gap-2">
				<button
					type="button"
					disabled={neutre}
					data-pince-ajuster-zero
					onClick={() => choisi && actions.valider(choisi, asPatch(patchAjusterNeutre()))}
					className="text-muted-foreground hover:bg-accent hover:text-foreground h-9 flex-1 rounded-md px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
				>
					Remettre à zéro
				</button>
				<button
					type="button"
					onClick={fermer}
					className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 shrink-0 rounded-md px-4 text-sm font-semibold"
				>
					OK
				</button>
			</div>
		</div>
	);
}

enregistrerOutilsFiltres();
