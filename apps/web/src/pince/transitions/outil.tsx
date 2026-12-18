"use client";

/**
 * Outil « Transition » de la barre rapide (rang 60) et son panneau : tuiles animées (« Aucune »
 * en premier) et durée au curseur (0,2 s à 2 s, bornée à la moitié du plus court des deux
 * clips). La transition est portée par le clip sortant (sélectionné) ; chaque choix et chaque
 * changement de durée = une étape annulable (`actions.valider`, UpdateElementsCommand).
 * S'ouvre aussi par un clic sur un marqueur de jonction de la timeline (`marqueurs.tsx`).
 */
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRightIcon } from "@hugeicons/core-free-icons";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { cn } from "@/utils/ui";
import { type ContexteBarre, enregistrerOutil, type PanneauBarreProps } from "../barre/registre";
import { CSS_TRANSITIONS } from "./apparence";
import { useJonctionChoisie } from "./etat";
import {
	AUCUNE,
	CLE_DUREE,
	CLE_TYPE,
	DUREE_DEFAUT,
	DUREE_MIN,
	dureeMaxJonction,
	type Jonction,
	jonctionApres,
	lireTransition,
	TRANSITIONS,
} from "./logique";

type ClipTimeline = TimelineElement & { trimStart: number; trimEnd: number };

/** Jonction dont `id` est le clip sortant, sur la piste principale (ou null). */
export function jonctionDe(pistes: SceneTracks | null | undefined, id: string): Jonction<ClipTimeline> | null {
	const main = pistes?.main;
	if (!main?.elements.some((e) => e.id === id)) return null;
	return jonctionApres(main.elements as ClipTimeline[], id, TICKS_PER_SECOND);
}

/** Durée la plus longue du curseur pour cette jonction (secondes, au dixième inférieur). */
export function dureeMaxCurseur(j: Jonction): number {
	const max = dureeMaxJonction(j.sortant.duration / TICKS_PER_SECOND, j.entrant.duration / TICKS_PER_SECOND);
	return Math.floor(max * 10 + 1e-6) / 10;
}

const formatDuree = (d: number) => `${d.toFixed(1).replace(".", ",")} s`;

function jonctionDuContexte(ctx: ContexteBarre) {
	const el = ctx.element;
	if (!el || (el.element.type !== "video" && el.element.type !== "image")) return null;
	return jonctionDe(ctx.pistes, el.element.id);
}

let fait = false;

export function enregistrerOutilTransition(): void {
	if (fait) return;
	fait = true;
	enregistrerOutil({
		sorte: "panneau",
		id: "transition",
		libelle: "Transition",
		icone: ArrowLeftRightIcon,
		pour: ["video", "image"],
		ordre: 60,
		largeur: "grand",
		famille: "image",
		priorite: 70,
		disponible: (ctx) => jonctionDuContexte(ctx) !== null,
		empechement: (ctx) => {
			const j = jonctionDuContexte(ctx);
			return j && dureeMaxCurseur(j) < DUREE_MIN ? "Clips trop courts pour une transition" : null;
		},
		Panneau: PanneauTransitions,
	});
}

function Tuile({ id, nom, choisie, onChoisir }: { id: string; nom: string; choisie: boolean; onChoisir: () => void }) {
	return (
		<button
			type="button"
			data-pince-transition={id}
			aria-pressed={choisie}
			title={nom}
			onClick={onChoisir}
			className={cn(
				"pince-tuile hover:bg-accent focus-visible:ring-ring flex flex-col items-center gap-1 rounded-md p-1 outline-none focus-visible:ring-2",
				choisie && "bg-accent ring-primary ring-1",
			)}
		>
			<div className="aspect-video w-full overflow-hidden rounded-lg">
				<span className="pince-tuile-vue block h-full w-full" data-t={id} aria-hidden="true">
					<i className="pt-a" />
					<i className="pt-b" />
					<i className="pt-v" />
				</span>
			</div>
			<span
				className={cn(
					"line-clamp-2 w-full px-0.5 text-center text-[10px] leading-[12px]",
					choisie && "text-primary font-semibold",
				)}
			>
				{nom}
			</span>
		</button>
	);
}

export function PanneauTransitions({ ctx, actions, fermer }: PanneauBarreProps) {
	const choisi = ctx.element;
	const j = jonctionDuContexte(ctx);
	const idSortant = choisi?.element.id ?? null;

	// Marqueur de la jonction agrandi tant que le panneau est ouvert.
	useEffect(() => {
		useJonctionChoisie.getState().choisir(idSortant);
		return () => useJonctionChoisie.getState().choisir(null);
	}, [idSortant]);

	const params = choisi?.element.params ?? {};
	const posee = lireTransition(params);
	const type = posee?.type ?? AUCUNE;
	const max = j ? Math.max(DUREE_MIN, dureeMaxCurseur(j)) : DUREE_MIN;
	const brute = Number(params[CLE_DUREE]);
	const dureeValidee = Math.min(max, Math.max(DUREE_MIN, Number.isFinite(brute) && brute > 0 ? brute : DUREE_DEFAUT));

	const [duree, setDuree] = useState(dureeValidee);
	const geste = useRef(false);
	const dureeRef = useRef(dureeValidee);
	// Hors geste, suit la valeur validée (Annuler pendant que le panneau est ouvert).
	useEffect(() => {
		if (!geste.current) {
			dureeRef.current = dureeValidee;
			setDuree(dureeValidee);
		}
	}, [dureeValidee]);

	const ecrire = (t: string, d: number) =>
		({ params: t === AUCUNE ? { [CLE_TYPE]: AUCUNE } : { [CLE_TYPE]: t, [CLE_DUREE]: d } }) as Partial<TimelineElement>;

	const choisir = (t: string) => {
		if (!choisi || t === type) return;
		actions.valider(choisi, ecrire(t, dureeRef.current));
	};

	const terminerGeste = () => {
		if (!geste.current) return;
		geste.current = false;
		if (!choisi) return;
		if (Math.abs(dureeRef.current - dureeValidee) > 1e-9) actions.valider(choisi, ecrire(type, dureeRef.current));
		else actions.abandonner();
	};
	const terminerRef = useRef(terminerGeste);
	terminerRef.current = terminerGeste;
	const champ = useRef<HTMLInputElement>(null);
	useEffect(() => {
		const el = champ.current;
		const surChange = () => terminerRef.current();
		el?.addEventListener("change", surChange);
		return () => el?.removeEventListener("change", surChange);
	}, []);

	return (
		<div className="flex min-w-0 flex-1 flex-col gap-3 p-4" data-pince-panneau="transition">
			<style>{CSS_TRANSITIONS}</style>
			{j ? (
				<>
					<div
						role="group"
						aria-label="Transitions"
						style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 104px), 1fr))" }}
					>
						<Tuile id={AUCUNE} nom="Aucune" choisie={type === AUCUNE} onChoisir={() => choisir(AUCUNE)} />
						{TRANSITIONS.map((t) => (
							<Tuile key={t.id} id={t.id} nom={t.nom} choisie={type === t.id} onChoisir={() => choisir(t.id)} />
						))}
					</div>
					<div className="flex items-center gap-2">
						<div className={cn("flex flex-1 items-center gap-2", type === AUCUNE && "opacity-40")}>
							<span className="text-muted-foreground w-12 shrink-0 text-[10px] leading-none">Durée</span>
							<output data-pince-duree className="text-primary w-12 shrink-0 text-right text-sm font-semibold tabular-nums">
								{formatDuree(duree)}
							</output>
							<div className="relative h-8 min-w-0 flex-1">
								<div className="pointer-events-none absolute inset-y-0 left-[9px] right-[9px] flex items-center">
									<div className="bg-muted relative h-1 w-full rounded-full">
										<div
											className="bg-primary absolute inset-y-0 left-0 rounded-full"
											style={{ width: `${max > DUREE_MIN ? ((duree - DUREE_MIN) / (max - DUREE_MIN)) * 100 : 0}%` }}
										/>
									</div>
								</div>
								<input
									ref={champ}
									type="range"
									data-pince-curseur-duree
									className="pince-curseur absolute inset-0 h-full w-full"
									min={DUREE_MIN}
									max={max}
									step={0.1}
									value={duree}
									disabled={type === AUCUNE || max <= DUREE_MIN}
									aria-label="Durée de la transition"
									aria-valuetext={formatDuree(duree)}
									title={`Durée : ${formatDuree(DUREE_MIN)} à ${formatDuree(max)} (moitié du plus court des deux clips)`}
									onChange={(ev) => {
										const d = Math.round(Number(ev.currentTarget.value) * 10) / 10;
										geste.current = true;
										dureeRef.current = d;
										setDuree(d);
										if (choisi) actions.apercu(choisi, ecrire(type, d));
									}}
									onKeyUp={() => terminerRef.current()}
									onBlur={() => terminerRef.current()}
									onDoubleClick={() => {
										const d = Math.min(max, DUREE_DEFAUT);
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
				</>
			) : (
				<>
					<p className="text-muted-foreground flex-1 text-xs">Aucun clip juste après celui-ci.</p>
					<div className="flex justify-end">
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
				</>
			)}
		</div>
	);
}

enregistrerOutilTransition();
