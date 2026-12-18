"use client";

/**
 * Outil « Animation » de la barre rapide (rang 50) et son panneau (étude REA Videoleap, sans en
 * reprendre noms ni visuels) : onglets Entrée / Générale / Sortie, tuiles animées (« Aucune »
 * en premier), durée au curseur unique (entrée et sortie 0,2 à 3 s, défaut 0,5 ; générale :
 * période 0,5 à 4 s, défaut 1,5).
 * - Survol d'une tuile : aperçu en direct (`actions.apercu`, sans historique) et la tête de
 *   lecture parcourt en boucle la partie animée du clip ; elle revient à sa place ensuite.
 * - Clic sur une tuile, relâchement du curseur : une étape annulable (`actions.valider`).
 * Dans la rangée, l'outil montre « E », « G », « S » (combinés) quand une animation est posée.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Motion02Icon } from "@hugeicons/core-free-icons";
import { useEditor } from "@/editor/use-editor";
import type { TimelineElement } from "@/timeline";
import { type MediaTime, TICKS_PER_SECOND } from "@/wasm";
import { cn } from "@/utils/ui";
import { useSuiviApercu } from "../barre/suivi-apercu";
import { type ElementChoisi, enregistrerOutil, type PanneauBarreProps } from "../barre/registre";
import { CSS_ANIMATIONS } from "./apparence";
import {
	AUCUNE,
	BORNES,
	catalogue,
	CLES,
	dureeMaxCurseur,
	lireAnimations,
	patchAnimation,
	resumeAnimations,
	type Sens,
} from "./logique";

const ONGLETS: { sens: Sens; nom: string }[] = [
	{ sens: "entree", nom: "Entrée" },
	{ sens: "generale", nom: "Générale" },
	{ sens: "sortie", nom: "Sortie" },
];

const formatDuree = (d: number) => `${d.toFixed(1).replace(".", ",")} s`;
const secondes = (el: TimelineElement) => el.duration / TICKS_PER_SECOND;

let fait = false;

export function enregistrerOutilAnimation(): void {
	if (fait) return;
	fait = true;
	enregistrerOutil({
		sorte: "panneau",
		id: "animation",
		libelle: "Animation",
		icone: Motion02Icon,
		pour: ["video", "image", "texte", "autre"],
		ordre: 50,
		largeur: "grand",
		famille: "image",
		priorite: 90,
		disponible: (ctx) => ctx.element?.element.type !== "effect" && ctx.element?.element.type !== "graphic",
		valeurAffichee: (ctx) => {
			const el = ctx.element?.element;
			return el ? resumeAnimations(lireAnimations(el.params, secondes(el))) : null;
		},
		Panneau: PanneauAnimations,
	});
}

// ── Aperçu au survol : la tête de lecture parcourt la partie animée, en boucle ──

function intervalle(sens: Sens, el: TimelineElement, duree: number): [number, number] {
	const S = el.startTime;
	const D = el.duration;
	const image = TICKS_PER_SECOND / 30;
	const marge = 0.4 * TICKS_PER_SECOND;
	const d = duree * TICKS_PER_SECOND;
	if (sens === "entree") return [S, S + Math.max(image, Math.min(D - image, d + marge))];
	if (sens === "sortie") return [S + Math.max(0, D - d - marge), S + D - image];
	return [S, S + Math.max(image, Math.min(D - image, 2 * d))];
}

function useBoucleApercu() {
	const editor = useEditor();
	const etat = useRef<{ raf: number; origine: MediaTime } | null>(null);
	const arreter = useCallback(() => {
		const e = etat.current;
		if (!e) return;
		cancelAnimationFrame(e.raf);
		etat.current = null;
		editor.playback.seek({ time: e.origine });
	}, [editor]);
	const demarrer = useCallback(
		(a: number, b: number) => {
			const ancien = etat.current;
			if (ancien) cancelAnimationFrame(ancien.raf);
			if (editor.playback.getIsPlaying()) editor.playback.pause();
			const origine = ancien?.origine ?? editor.playback.getCurrentTime();
			const depart = performance.now();
			const ecart = Math.max(1, b - a);
			// Un parcours, puis 0,4 s d'arrêt sur la fin, puis on recommence.
			const cycle = ecart + 0.4 * TICKS_PER_SECOND;
			const e = { raf: 0, origine };
			const pas = (maintenant: number) => {
				const t = (((maintenant - depart) / 1000) * TICKS_PER_SECOND) % cycle;
				editor.playback.seek({ time: Math.round(a + Math.min(ecart, t)) as MediaTime });
				e.raf = requestAnimationFrame(pas);
			};
			e.raf = requestAnimationFrame(pas);
			etat.current = e;
		},
		[editor],
	);
	useEffect(() => arreter, [arreter]);
	return { demarrer, arreter };
}

// ── Panneau ──

function Tuile({
	sens,
	id,
	nom,
	choisie,
	onChoisir,
	onSurvol,
	onSortie,
}: {
	sens: Sens;
	id: string;
	nom: string;
	choisie: boolean;
	onChoisir: () => void;
	onSurvol: () => void;
	onSortie: () => void;
}) {
	return (
		<button
			type="button"
			data-pince-animation={id}
			aria-pressed={choisie}
			title={nom}
			onClick={onChoisir}
			onMouseEnter={onSurvol}
			onMouseLeave={onSortie}
			onFocus={onSurvol}
			onBlur={onSortie}
			className={cn(
				"pince-anim-tuile hover:bg-accent focus-visible:ring-ring flex flex-col items-center gap-1 rounded-md p-1 outline-none focus-visible:ring-2",
				choisie && "bg-accent ring-primary ring-1",
			)}
		>
			<div className="aspect-video w-full overflow-hidden rounded-lg">
				<span className="pince-anim-vue block h-full w-full" data-a={`${sens}-${id}`} aria-hidden="true">
					<i />
				</span>
			</div>
			<span className={cn("line-clamp-2 w-full px-0.5 text-center text-[10px] leading-[12px]", choisie && "text-primary font-semibold")}>
				{nom}
			</span>
		</button>
	);
}

/** Type posé et durée validée (bornée au curseur) pour un sens. */
function lireSens(choisi: ElementChoisi | null, sens: Sens) {
	const el = choisi?.element;
	const D = el ? secondes(el) : 0;
	const anims = el ? lireAnimations(el.params, D) : null;
	const pose = anims?.[sens] ?? null;
	const autre = sens === "entree" ? (anims?.sortie?.duree ?? 0) : sens === "sortie" ? (anims?.entree?.duree ?? 0) : 0;
	const max = dureeMaxCurseur(sens, D, autre);
	const b = BORNES[sens];
	const brute = Number(el?.params?.[CLES[sens].duree]);
	const demandee = pose?.duree ?? (Number.isFinite(brute) && brute > 0 ? brute : b.defaut);
	return {
		type: pose?.type ?? AUCUNE,
		max,
		duree: Math.round(Math.min(max, Math.max(b.min, demandee)) * 10) / 10,
	};
}

export function PanneauAnimations({ ctx, actions, fermer }: PanneauBarreProps) {
	const choisi = ctx.element;
	const [sens, setSens] = useState<Sens>("entree");
	const { type, max, duree: dureeValidee } = lireSens(choisi, sens);
	const b = BORNES[sens];
	const boucle = useBoucleApercu();

	const [duree, setDuree] = useState(dureeValidee);
	const geste = useRef(false);
	const dureeRef = useRef(dureeValidee);
	// Hors geste, suit la valeur validée (onglet changé, Annuler pendant que le panneau est ouvert).
	useEffect(() => {
		if (!geste.current) {
			dureeRef.current = dureeValidee;
			setDuree(dureeValidee);
		}
	}, [dureeValidee]);

	const ecrire = (s: Sens, t: string, d: number) => ({ params: patchAnimation(s, t, d) }) as Partial<TimelineElement>;

	const choisir = (t: string) => {
		if (!choisi || t === type) return;
		suiviRef.current?.valide();
		actions.valider(choisi, ecrire(sens, t, dureeRef.current));
	};
	const survoler = (t: string) => {
		if (!choisi) return;
		actions.apercu(choisi, ecrire(sens, t, dureeRef.current));
		suiviRef.current?.montrer();
		boucle.demarrer(...intervalle(sens, choisi.element, t === AUCUNE ? b.defaut : dureeRef.current));
	};
	const quitter = () => {
		boucle.arreter();
		if (!geste.current) suiviRef.current?.retirer();
	};

	const terminerGeste = () => {
		if (!geste.current) return;
		geste.current = false;
		if (!choisi) return;
		if (Math.abs(dureeRef.current - dureeValidee) > 1e-9) actions.valider(choisi, ecrire(sens, type, dureeRef.current));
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

	const libelleDuree = sens === "generale" ? "Période" : "Durée";
	const inactif = type === AUCUNE || max <= b.min;

	return (
		<div className="flex min-w-0 flex-1 flex-col gap-3 p-4" data-pince-panneau="animation">
			<style>{CSS_ANIMATIONS}</style>
			<div className="flex min-w-0 gap-3">
				<div className="flex shrink-0 flex-col gap-[2px]" role="tablist" aria-label="Moment de l'animation">
					{ONGLETS.map((o) => (
						<button
							key={o.sens}
							type="button"
							role="tab"
							aria-selected={sens === o.sens}
							data-pince-onglet={o.sens}
							onClick={() => {
								terminerRef.current();
								setSens(o.sens);
							}}
							className={cn(
								"h-[18px] w-[72px] rounded px-2 text-left text-[11px] leading-none",
								sens === o.sens ? "bg-primary text-primary-foreground font-semibold" : "text-muted-foreground hover:bg-accent",
							)}
						>
							{o.nom}
						</button>
					))}
				</div>
				<div
					role="tabpanel"
					aria-label={`Animations : ${ONGLETS.find((o) => o.sens === sens)?.nom}`}
					className="min-w-0 flex-1"
					style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 104px), 1fr))" }}
				>
					<Tuile
						sens={sens}
						id={AUCUNE}
						nom="Aucune"
						choisie={type === AUCUNE}
						onChoisir={() => choisir(AUCUNE)}
						onSurvol={() => survoler(AUCUNE)}
						onSortie={quitter}
					/>
					{catalogue(sens).map((a) => (
						<Tuile
							key={`${sens}-${a.id}`}
							sens={sens}
							id={a.id}
							nom={a.nom}
							choisie={type === a.id}
							onChoisir={() => choisir(a.id)}
							onSurvol={() => survoler(a.id)}
							onSortie={quitter}
						/>
					))}
				</div>
			</div>
			<div className="flex items-center gap-2">
				<div className={cn("flex flex-1 items-center gap-2", inactif && "opacity-40")}>
					<span className="text-muted-foreground w-11 shrink-0 text-[10px] leading-none">{libelleDuree}</span>
					<output data-pince-duree className="text-primary w-11 shrink-0 text-right text-sm font-semibold tabular-nums">
						{formatDuree(duree)}
					</output>
					<div className="relative h-8 min-w-0 flex-1">
						<div className="pointer-events-none absolute inset-y-0 left-[9px] right-[9px] flex items-center">
							<div className="bg-muted relative h-1 w-full rounded-full">
								<div
									className="bg-primary absolute inset-y-0 left-0 rounded-full"
									style={{ width: `${max > b.min ? ((duree - b.min) / (max - b.min)) * 100 : 0}%` }}
								/>
							</div>
						</div>
						<input
							ref={champ}
							type="range"
							data-pince-curseur-duree
							className="pince-curseur absolute inset-0 h-full w-full"
							min={b.min}
							max={max}
							step={0.1}
							value={duree}
							disabled={inactif}
							aria-label={`${libelleDuree} de l'animation`}
							aria-valuetext={formatDuree(duree)}
							title={`${libelleDuree} : ${formatDuree(b.min)} à ${formatDuree(max)}`}
							onChange={(ev) => {
								const d = Math.round(Number(ev.currentTarget.value) * 10) / 10;
								geste.current = true;
								dureeRef.current = d;
								setDuree(d);
								if (choisi) actions.apercu(choisi, ecrire(sens, type, d));
							}}
							onKeyUp={() => terminerRef.current()}
							onBlur={() => terminerRef.current()}
							onDoubleClick={() => {
								const d = Math.min(max, b.defaut);
								geste.current = true;
								dureeRef.current = d;
								setDuree(d);
								terminerRef.current();
							}}
						/>
					</div>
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

enregistrerOutilAnimation();
