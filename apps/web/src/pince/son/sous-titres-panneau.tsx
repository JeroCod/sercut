"use client";

/**
 * Bloc « Par pince (plus précis) » de l'onglet Sous-titres : modèle de transcription, prix
 * annoncé dans le bouton (`GET /api/prix`), progression et Annuler (arrête l'attente, pas la
 * génération). Rien n'est posé si la génération échoue ; le bouton redevient actif.
 * L'attente vit hors du composant (`sous-titres-controleur.ts`) : changer d'onglet ne la perd
 * pas et ne permet pas d'en lancer une seconde. Une transcription déjà payée dont l'attente a
 * été perdue se reprend par le même bouton (« Reprendre… (déjà payée) »).
 * Deux canaux d'erreur distincts : le catalogue des modèles (« Modèles indisponibles. » +
 * Réessayer) et le prix (« Prix non disponible : … »), pour ne pas confondre les deux pannes.
 */
import { useEffect, useState } from "react";
import { EditorCore } from "@/core";
import { chargerModelesAudio, libellePrix, lirePrix, type ModeleAudio, montant } from "./creer";
import { modeleParDefaut } from "./sous-titres";
import { creerControleurSousTitres, useSousTitres } from "./sous-titres-controleur";

const messageDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

const controleur = creerControleurSousTitres({
	editeur: () => EditorCore.getInstance(),
	projetCourant: () => EditorCore.getInstance().project.getActiveOrNull()?.metadata.id ?? null,
});

export function SousTitresPince({
	langue,
	desactive,
	onOccupe,
}: {
	langue: string;
	desactive?: boolean;
	/** Appelé à chaque changement : vrai pendant une transcription par pince. */
	onOccupe?: (occupe: boolean) => void;
}) {
	const [modeles, setModeles] = useState<ModeleAudio[] | null>(null);
	const [modele, setModele] = useState("");
	const [prix, setPrix] = useState<string | null>(null);
	const [erreurPrix, setErreurPrix] = useState<string | null>(null);
	const [erreurModeles, setErreurModeles] = useState<string | null>(null);
	// `essaiModeles` relance le chargement du catalogue après un échec (bouton Réessayer).
	const [essaiModeles, setEssaiModeles] = useState(0);
	// `reprise` est lu pour redessiner quand une transcription payée devient reprenable.
	const { etat, erreur, info } = useSousTitres();
	useSousTitres((e) => e.reprise);

	useEffect(() => {
		let vivant = true;
		setErreurModeles(null);
		chargerModelesAudio("transcription").then(
			(m) => {
				if (!vivant) return;
				setModeles(m);
				setModele((c) => c || modeleParDefaut(m)?.id || "");
			},
			(e) => vivant && setErreurModeles(messageDe(e)),
		);
		return () => {
			vivant = false;
		};
	}, [essaiModeles]);

	const m = modeles?.find((x) => x.id === modele) ?? null;
	const plafond = m?.prix ?? "";
	useEffect(() => {
		setPrix(null);
		if (!m) return;
		let vivant = true;
		setErreurPrix(null);
		lirePrix("transcription", m.id, plafond).then(
			(p) => vivant && setPrix(p),
			(e) => vivant && setErreurPrix(messageDe(e)),
		);
		return () => {
			vivant = false;
		};
	}, [m, plafond]);

	const occupe = etat !== null;
	useEffect(() => {
		onOccupe?.(occupe);
		return () => onOccupe?.(false);
	}, [occupe, onOccupe]);
	const libelles = prix ? libellePrix(prix, m?.indicatif) : null;
	const reprise = m && prix ? controleur.reprisePour({ modele: m.id, langue, plafond: prix }) : null;

	const lancer = () => {
		if (!m || !prix || occupe) return;
		void controleur.lancer({ modele: m.id, langue, plafond: prix });
	};

	return (
		<div className="flex flex-col gap-2" data-pince-soustitres>
			{modeles && modeles.length > 1 && (
				<select
					data-pince-soustitres-modele
					value={modele}
					disabled={occupe}
					onChange={(e) => setModele(e.currentTarget.value)}
					className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					aria-label="Modèle de transcription"
				>
					{modeles.map((x) => (
						<option key={x.id} value={x.id}>
							{x.nom}
						</option>
					))}
				</select>
			)}
			{occupe ? (
				<div className="flex flex-col gap-2" data-pince-soustitres-attente>
					<div className="pince-progression" role="progressbar" aria-label="Sous-titres par pince">
						<span />
					</div>
					<div className="flex items-center justify-between gap-2">
						<span className="text-muted-foreground text-xs">{etat}</span>
						<button
							type="button"
							data-pince-soustitres-annuler
							onClick={() => controleur.annuler()}
							title="Arrête l'attente ; la transcription continue au studio et arrive dans la Galerie pince"
							className="text-muted-foreground hover:text-foreground rounded border px-2 py-1 text-xs"
						>
							Annuler
						</button>
					</div>
				</div>
			) : (
				<button
					type="button"
					data-pince-soustitres-lancer
					disabled={desactive || !m || !prix}
					onClick={lancer}
					title={
						reprise !== null
							? `Reprend l'attente de la transcription n° ${reprise}, déjà payée`
							: prix
								? `Prix plafond : la transcription ne coûte jamais plus de ${montant(prix)}`
								: undefined
					}
					className="hover:bg-accent h-9 w-full rounded-md border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
				>
					{reprise !== null
						? `Reprendre la transcription n° ${reprise} (déjà payée)`
						: libelles
							? libelles.bouton.replace(/^Générer/, "Par pince (plus précis)")
							: "Par pince (plus précis)"}
				</button>
			)}
			{!occupe && (
				<p className="text-muted-foreground -mt-1 text-[11px]" data-pince-soustitres-aide>
					{reprise !== null
						? "Sans nouveau paiement : reprend l'attente de la même transcription"
						: `Par le studio, au prix affiché${libelles?.sous ? ` · ${libelles.sous}` : ""}`}
				</p>
			)}
			{erreurModeles && !occupe && (
				<p className="text-destructive text-xs" role="alert" data-pince-soustitres-modeles-erreur>
					Modèles indisponibles.{" "}
					<button type="button" className="underline" onClick={() => setEssaiModeles((n) => n + 1)}>
						Réessayer
					</button>
				</p>
			)}
			{erreurPrix && !occupe && (
				<p className="text-destructive text-xs" role="alert">
					Prix non disponible : {erreurPrix}
				</p>
			)}
			{erreur && (
				<p className="text-destructive text-xs" role="alert" data-pince-soustitres-message>
					{erreur}
				</p>
			)}
			{info && !erreur && (
				<p className="text-muted-foreground text-xs" role="status" data-pince-soustitres-message>
					{info}
				</p>
			)}
		</div>
	);
}
