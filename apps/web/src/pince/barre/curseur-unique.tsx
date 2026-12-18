"use client";

/**
 * Curseur unique : remplace la rangée d'outils le temps d'un réglage.
 * - glisser : l'aperçu suit ; au relâchement, une seule étape annulable ;
 * - double-clic : valeur par défaut (une étape) ;
 * - clavier : flèches (un pas), Pg préc./suiv. (dix pas), Début/Fin (bornes) ; une étape
 *   au relâchement de la touche ; Entrée ou Échap reviennent à la rangée ;
 * - « OK » revient à la rangée.
 * C'est un vrai `<input type="range">` : les raccourcis de l'éditeur ne se déclenchent pas
 * pendant qu'il a le focus (OpenCut ignore les champs de saisie).
 */
import { useEffect, useRef, useState } from "react";
import { aimanter, positionVersValeur, remplissage, valeurApresTouche, valeurVersPosition } from "./curseur";
import type { OutilValeur } from "./registre";

const CRANS = 1000;
const TOUCHES = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);

export function CurseurUnique({
	outil,
	valeurInitiale,
	apercu,
	valider,
	abandonner,
	fermer,
}: {
	outil: OutilValeur;
	/** Valeur validée de l'élément (affichage). */
	valeurInitiale: number;
	apercu: (valeur: number) => void;
	valider: (valeur: number) => void;
	abandonner: () => void;
	fermer: () => void;
}) {
	const e = outil.echelle;
	const [valeur, setValeur] = useState(valeurInitiale);
	const valeurRef = useRef(valeurInitiale);
	/** Valeur au début du geste en cours, null hors geste. */
	const depart = useRef<number | null>(null);
	const champ = useRef<HTMLInputElement>(null);
	const rappels = useRef({ apercu, valider, abandonner });
	rappels.current = { apercu, valider, abandonner };

	// Hors geste, suit la valeur validée (Annuler pendant que le curseur est ouvert).
	useEffect(() => {
		if (depart.current === null) {
			valeurRef.current = valeurInitiale;
			setValeur(valeurInitiale);
		}
	}, [valeurInitiale]);

	const regler = (v: number) => {
		if (depart.current === null) depart.current = valeurRef.current;
		if (v === valeurRef.current) return;
		valeurRef.current = v;
		setValeur(v);
		rappels.current.apercu(v);
	};

	const terminer = () => {
		const d = depart.current;
		depart.current = null;
		if (d === null) return;
		if (valeurRef.current !== d) rappels.current.valider(valeurRef.current);
		else rappels.current.abandonner();
	};
	const terminerRef = useRef(terminer);
	terminerRef.current = terminer;

	useEffect(() => {
		const el = champ.current;
		el?.focus();
		// « change » natif : fin du glissé (ou réglage par programme).
		const surChange = () => terminerRef.current();
		el?.addEventListener("change", surChange);
		return () => {
			el?.removeEventListener("change", surChange);
			if (depart.current !== null) {
				depart.current = null;
				rappels.current.abandonner();
			}
		};
	}, []);

	// Échap quand le focus est ailleurs (après un clic dans l'aperçu, par exemple).
	useEffect(() => {
		const surTouche = (ev: KeyboardEvent) => {
			if (ev.key === "Escape" && document.activeElement !== champ.current) {
				terminerRef.current();
				fermer();
			}
		};
		document.addEventListener("keydown", surTouche);
		return () => document.removeEventListener("keydown", surTouche);
	}, [fermer]);

	const position = valeurVersPosition(e, valeur);
	const { debut, fin } = remplissage(e, position);
	const texte = outil.formater(valeur);

	return (
		<div className="flex min-w-0 flex-1 items-center gap-4" data-pince-curseur-ouvert={outil.id}>
			<span className="text-muted-foreground w-16 shrink-0 text-xs font-semibold">{outil.libelle}</span>
			<output
				data-pince-valeur
				aria-live="polite"
				className="text-primary w-20 shrink-0 text-center text-2xl font-semibold tabular-nums leading-none"
			>
				{texte}
			</output>
			<div className="relative h-10 min-w-40 flex-1">
				<div className="pointer-events-none absolute inset-y-0 left-[9px] right-[9px] flex items-center">
					<div className="bg-muted relative h-1 w-full rounded-full">
						<div
							className="bg-primary absolute inset-y-0 rounded-full"
							style={{ left: `${debut * 100}%`, width: `${(fin - debut) * 100}%` }}
						/>
						{e.forme === "bipolaire" && (
							<div className="bg-foreground/60 absolute top-1/2 left-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full" />
						)}
					</div>
				</div>
				<input
					ref={champ}
					type="range"
					data-pince-curseur={outil.id}
					className="pince-curseur absolute inset-0 h-full w-full"
					min={0}
					max={CRANS}
					step={1}
					value={Math.round(position * CRANS)}
					aria-label={outil.libelle}
					aria-valuetext={texte}
					title="Double-clic : valeur par défaut. Échap : revenir aux outils."
					onChange={(ev) => {
						const p = aimanter(e, Number(ev.currentTarget.value) / CRANS);
						regler(positionVersValeur(e, p));
					}}
					onDoubleClick={() => {
						regler(e.defaut);
						terminer();
					}}
					onKeyDown={(ev) => {
						if (ev.key === "Escape" || ev.key === "Enter") {
							ev.preventDefault();
							terminer();
							fermer();
							return;
						}
						if (!TOUCHES.has(ev.key)) return;
						ev.preventDefault();
						const v = valeurApresTouche(e, valeurRef.current, ev.key);
						if (v !== null) regler(v);
					}}
					onKeyUp={(ev) => {
						if (TOUCHES.has(ev.key)) terminer();
					}}
					onBlur={terminer}
				/>
			</div>
			<button
				type="button"
				onClick={() => {
					terminer();
					fermer();
				}}
				className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 shrink-0 rounded-md px-4 text-sm font-semibold"
			>
				OK
			</button>
		</div>
	);
}
