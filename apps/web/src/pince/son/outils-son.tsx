"use client";

/**
 * Barre rapide du son : Sourdine (32), Fondu (34), Extraire le son (36), Atténuer sous la
 * voix (38). Tout passe par `ActionsBarre.valider` (une étape annulable) ou, pour l'extraction,
 * par la commande d'OpenCut `ToggleSourceAudioSeparationCommand`. Les réglages pince sont
 * lus par `gain.ts` (aperçu, forme d'onde et export).
 */
import { useEffect, useRef, useState } from "react";
import {
	AudioWave01Icon,
	Download01Icon,
	VolumeLowIcon,
	VolumeMute01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import type { ParamValues } from "@/params";
import type { TimelineElement } from "@/timeline";
import { canToggleSourceAudio, canRecoverSourceAudio } from "@/timeline/audio-separation";
import { TICKS_PER_SECOND } from "@/wasm";
import {
	type ContexteBarre,
	type ElementChoisi,
	enregistrerOutil,
	type PanneauBarreProps,
} from "../barre/registre";
import {
	CLE_ATTENUATION,
	CLE_FONDU_ENTREE,
	CLE_FONDU_SORTIE,
	ecrireAttenuation,
	fonduMax,
	lireAttenuation,
	recalerPlages,
} from "./gain";
import { plagesDeVoix } from "./plages";

const DB_ATTENUATION = -12;
const RAMPE_ATTENUATION = 0.3;

const patchParams = (params: Record<string, unknown>) => ({ params }) as Partial<TimelineElement>;
const paramsDe = (el: TimelineElement): ParamValues => el.params as ParamValues;

/** « 1,5 s ». */
export function formatFondu(s: number): string {
	return `${s.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
}

// ── Fondu : deux curseurs, Entrée et Sortie ────────────────────────────────

function CurseurFondu({
	libelle,
	cle,
	choisi,
	max,
	actions,
	autofocus,
}: {
	libelle: string;
	cle: string;
	choisi: ElementChoisi;
	max: number;
	actions: PanneauBarreProps["actions"];
	autofocus?: boolean;
}) {
	const brut = paramsDe(choisi.element)[cle];
	const valide = Math.min(max, Math.max(0, typeof brut === "number" && Number.isFinite(brut) ? brut : 0));
	const [valeur, setValeur] = useState(valide);
	const valeurRef = useRef(valide);
	const geste = useRef(false);
	const champ = useRef<HTMLInputElement>(null);
	const rappels = useRef({ choisi, valide, actions });
	rappels.current = { choisi, valide, actions };

	// Hors geste, suit la valeur validée (Annuler pendant que le panneau est ouvert).
	useEffect(() => {
		if (!geste.current) {
			valeurRef.current = valide;
			setValeur(valide);
		}
	}, [valide]);

	const terminer = () => {
		if (!geste.current) return;
		geste.current = false;
		const r = rappels.current;
		if (Math.abs(valeurRef.current - r.valide) > 1e-9) r.actions.valider(r.choisi, patchParams({ [cle]: valeurRef.current }));
		else r.actions.abandonner();
	};
	const terminerRef = useRef(terminer);
	terminerRef.current = terminer;

	useEffect(() => {
		const el = champ.current;
		if (autofocus) el?.focus();
		const surChange = () => terminerRef.current();
		el?.addEventListener("change", surChange);
		return () => {
			el?.removeEventListener("change", surChange);
			if (geste.current) {
				geste.current = false;
				rappels.current.actions.abandonner();
			}
		};
	}, [autofocus]);

	const regler = (v: number) => {
		geste.current = true;
		valeurRef.current = v;
		setValeur(v);
		rappels.current.actions.apercu(rappels.current.choisi, patchParams({ [cle]: v }));
	};

	return (
		<div className="flex min-w-0 flex-1 items-center gap-2" data-pince-fondu={cle}>
			<span className="text-muted-foreground w-12 shrink-0 text-xs font-semibold">{libelle}</span>
			<output className="text-primary w-14 shrink-0 text-right text-sm font-semibold tabular-nums">
				{formatFondu(valeur)}
			</output>
			<div className="relative h-8 min-w-24 flex-1">
				<div className="pointer-events-none absolute inset-y-0 left-[9px] right-[9px] flex items-center">
					<div className="bg-muted relative h-1 w-full rounded-full">
						<div
							className="bg-primary absolute inset-y-0 left-0 rounded-full"
							style={{ width: `${max > 0 ? (valeur / max) * 100 : 0}%` }}
						/>
					</div>
				</div>
				<input
					ref={champ}
					type="range"
					className="pince-curseur absolute inset-0 h-full w-full"
					min={0}
					max={max}
					step={0.1}
					value={valeur}
					disabled={max <= 0}
					aria-label={`Fondu ${libelle.toLowerCase()}`}
					aria-valuetext={formatFondu(valeur)}
					title="Double-clic : aucun fondu"
					onChange={(ev) => regler(Math.round(Number(ev.currentTarget.value) * 10) / 10)}
					onKeyUp={() => terminerRef.current()}
					onBlur={() => terminerRef.current()}
					onDoubleClick={() => {
						regler(0);
						terminerRef.current();
					}}
				/>
			</div>
		</div>
	);
}

// L'Échap est géré par useFermeturePanneau (hook commun lot 2).
export function PanneauFondu({ ctx, actions, fermer }: PanneauBarreProps) {
	const choisi = ctx.element;
	if (!choisi) return null;
	// Calculé sur la durée courante du clip : le fondu suit un trim ou un changement de vitesse.
	const max = fonduMax(choisi.element.duration / TICKS_PER_SECOND);
	return (
		<div className="flex min-w-0 flex-1 items-center gap-4" data-pince-panneau="fondu">
			<span className="text-muted-foreground w-12 shrink-0 text-xs font-semibold">Fondu</span>
			<CurseurFondu libelle="Entrée" cle={CLE_FONDU_ENTREE} choisi={choisi} max={max} actions={actions} autofocus />
			<CurseurFondu libelle="Sortie" cle={CLE_FONDU_SORTIE} choisi={choisi} max={max} actions={actions} />
			<button
				type="button"
				onClick={fermer}
				className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 shrink-0 rounded-md px-4 text-sm font-semibold"
			>
				OK
			</button>
		</div>
	);
}

// ── Atténuer sous la voix ───────────────────────────────────────────────────

function peutAttenuer(ctx: ContexteBarre): boolean {
	const el = ctx.element?.element;
	if (!el || el.type !== "audio") return false;
	const sorte = paramsDe(el).pinceSorte;
	return sorte === undefined || sorte === "musique" || sorte === "bruitage";
}

/** Écart toléré entre plages posées et voix actuelles (s). */
const TOLERANCE_PLAGES = 0.01;

const memesPlages = (a: [number, number][], b: [number, number][]) =>
	a.length === b.length &&
	a.every(([d, f], i) => Math.abs(d - b[i][0]) <= TOLERANCE_PLAGES && Math.abs(f - b[i][1]) <= TOLERANCE_PLAGES);

/**
 * L'atténuation est un instantané des voix au moment du clic. Scinder ou rogner le début la
 * recale ; déplacer la musique ou une voix ne la recale pas : vrai si elle ne colle plus aux
 * voix actuelles (le bouton devient « Recaler »). Les plages au-delà de la fin du clip
 * (raccourci par la fin) ne comptent pas.
 */
export function attenuationPerimee(ctx: ContexteBarre): boolean {
	const c = ctx.element;
	if (!c || !ctx.pistes) return false;
	const a = lireAttenuation(paramsDe(c.element));
	if (!a) return false;
	const posees = recalerPlages(a.plages, 0, c.element.duration / TICKS_PER_SECOND);
	return !memesPlages(posees, plagesDeVoix(ctx.pistes, c.element, c.element.id));
}

export const AIDE_RECALER =
	"Les voix ne sont plus où elles étaient quand l'atténuation a été posée (clip ou voix déplacé). Clic : recaler l'atténuation sur les voix actuelles.";

let fait = false;

export function enregistrerOutilsSon(): void {
	if (fait) return;
	fait = true;

	enregistrerOutil({
		sorte: "action",
		id: "sourdine",
		libelle: "Sourdine",
		icone: VolumeMute01Icon,
		pour: ["video", "son"],
		ordre: 32,
		famille: "son",
		priorite: 50,
		disponible: (ctx) => ctx.element?.element.type === "video" || ctx.element?.element.type === "audio",
		valeurAffichee: (ctx) => (ctx.element && paramsDe(ctx.element.element).muted === true ? "Muet" : null),
		executer: (ctx, a) => {
			const c = ctx.element;
			if (!c) return;
			a.valider(c, patchParams({ muted: paramsDe(c.element).muted !== true }));
		},
	});

	enregistrerOutil({
		sorte: "panneau",
		id: "fondu",
		libelle: "Fondu",
		icone: AudioWave01Icon,
		pour: ["son", "video"],
		ordre: 34,
		famille: "son",
		priorite: 50,
		disponible: (ctx) => ctx.element?.element.type === "video" || ctx.element?.element.type === "audio",
		Panneau: PanneauFondu,
	});

	enregistrerOutil({
		sorte: "action",
		id: "extraire-son",
		libelle: "Extraire",
		// Son déjà séparé : le même outil le réintègre au clip.
		libelleSelon: (ctx) => (ctx.element && canRecoverSourceAudio(ctx.element.element) ? "Rejoindre" : "Extraire"),
		icone: Download01Icon,
		pour: ["video"],
		ordre: 36,
		famille: "son",
		priorite: 50,
		disponible: (ctx) => {
			const el = ctx.element?.element;
			if (!el || el.type !== "video") return false;
			return canToggleSourceAudio(el, ctx.mediaDe?.(el.mediaId));
		},
		executer: (ctx, a) => {
			if (ctx.element) a.basculerSonSource?.(ctx.element);
		},
	});

	enregistrerOutil({
		sorte: "action",
		id: "attenuer-voix",
		libelle: "Sous la voix",
		libelleSelon: (ctx) => (attenuationPerimee(ctx) ? "Recaler" : "Sous la voix"),
		aide: (ctx) => (attenuationPerimee(ctx) ? AIDE_RECALER : null),
		icone: VolumeLowIcon,
		pour: ["son"],
		ordre: 38,
		famille: "son",
		priorite: 50,
		disponible: peutAttenuer,
		valeurAffichee: (ctx) => (ctx.element && lireAttenuation(paramsDe(ctx.element.element)) ? "−12" : null),
		executer: (ctx, a) => {
			const c = ctx.element;
			if (!c) return;
			const perimee = attenuationPerimee(ctx);
			if (lireAttenuation(paramsDe(c.element)) && !perimee) {
				a.valider(c, patchParams({ [CLE_ATTENUATION]: "" }));
				return;
			}
			// Instantané des voix au moment du clic (scinder et rogner le début le recalent ;
			// un déplacement le rend périmé : « Recaler »).
			const plages = ctx.pistes ? plagesDeVoix(ctx.pistes, c.element, c.element.id) : [];
			if (plages.length === 0) {
				if (perimee) {
					a.valider(c, patchParams({ [CLE_ATTENUATION]: "" }));
					toast.info("Plus aucune voix sous ce son : atténuation retirée.");
				} else toast.error("Aucune voix sous ce son.");
				return;
			}
			a.valider(
				c,
				patchParams({
					[CLE_ATTENUATION]: ecrireAttenuation({ db: DB_ATTENUATION, rampe: RAMPE_ATTENUATION, plages }),
				}),
			);
		},
	});
}

/** Tests seulement. */
export function _oublierOutilsSon(): void {
	fait = false;
}

enregistrerOutilsSon();
