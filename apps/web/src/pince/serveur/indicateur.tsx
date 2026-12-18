"use client";
/**
 * Indicateur discret de l'en-tête de l'éditeur : « Enregistré sur le serveur », « Envoi… »,
 * « Enregistré, un média manque » (média refusé par le studio, nommé au survol), « Hors
 * ligne », « Conflit ». Le conflit n'apparaît que si les deux côtés ont changé ; une fenêtre
 * propose alors de garder la version du serveur (rechargée dans l'éditeur) ou d'écraser avec
 * celle de ce navigateur.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useEditor } from "@/editor/use-editor";
import { storageService } from "@/services/storage/service";
import {
	type EtatServeur,
	arreterVerification,
	ecouter,
	ecraser,
	envoiOccupe,
	etatDe,
	poserEtat,
	renvoyer,
	verifier,
} from "./envoi";
import {
	empreinteContenu,
	lireSynchro,
	marquerRestauration,
	prendreMarqueRestauration,
	verificationAOuverture,
} from "./logique";
import { ecrireRestauration, oublierRestauration, preparerRestauration } from "./restauration";
import {
	type DependancesRestauration,
	VerrousRestauration,
	restaurerPuisRecharger,
} from "./restauration-auto";
import { VoileRestauration, abandonnerBlocage, bloquerEditeur } from "./blocage";
import { rechargerSansQuestion } from "./rechargement";
import { exportEnCours } from "@/pince/optimisation/apercu";
import { exportGarde } from "@/pince/export/livraison";
import type { EditorCore } from "@/core";

/** Une restauration à la fois par montage, pour tout l'onglet. */
const verrous = new VerrousRestauration();

/** Restauration dans l'éditeur ouvert, éditeur bloqué, puis rechargement (`restaurerPuisRecharger`). */
function dependances(
	editor: EditorCore,
	id: string,
	{
		automatique,
		contenuDecision,
		versionServeur,
		vivant,
	}: { automatique: boolean; contenuDecision?: string; versionServeur?: number; vivant: () => boolean },
): DependancesRestauration<NonNullable<Awaited<ReturnType<typeof preparerRestauration>>>> {
	const contenuMemoire = () => {
		const actif = editor.project.getActiveOrNull();
		return actif && actif.metadata.id === id
			? empreinteContenu(storageService.serializeProject({ project: actif }))
			: null;
	};
	return {
		id,
		automatique,
		// Choix de l'utilisateur : comparé au projet au moment du clic.
		contenuDecision: contenuDecision ?? contenuMemoire() ?? "",
		verrous,
		projetActif: () => editor.project.getActiveOrNull()?.metadata.id ?? null,
		contenuMemoire,
		vivant,
		envoiOccupe: () => envoiOccupe(id),
		sauvegardeEnAttente: () => editor.save.getIsDirty(),
		exportGarde: () => exportEnCours() || exportGarde(),
		versionSynchro: () => lireSynchro(localStorage, id).version,
		enConflit: () => etatDe(id).etat === "conflit",
		bloquer: () => bloquerEditeur(id),
		preparer: (signal, progres) => preparerRestauration(id, progres, signal),
		oublier: oublierRestauration,
		ecrire: (p) => ecrireRestauration(id, p),
		marquerSale: () => editor.save.markDirty({ force: true }),
		arreterSauvegarde: () => editor.save.stop(),
		reprendreSauvegarde: () => editor.save.start(),
		recharger: () => {
			marquerRestauration(sessionStorage, id);
			rechargerSansQuestion();
		},
		conflit: () => poserEtat(id, { etat: "conflit", versionServeur: versionServeur ?? etatDe(id).versionServeur }),
	};
}

const TEXTES: Record<EtatServeur["etat"], string | null> = {
	inconnu: null,
	envoi: "Envoi…",
	enregistre: "Enregistré sur le serveur",
	incomplet: "Enregistré, un média manque",
	"hors-ligne": "Hors ligne",
	conflit: "Conflit",
	erreur: "Non enregistré sur le serveur",
};

const COULEURS: Record<EtatServeur["etat"], string> = {
	inconnu: "bg-muted-foreground/40",
	envoi: "bg-sky-400 animate-pulse",
	enregistre: "bg-emerald-400",
	incomplet: "bg-amber-400",
	"hors-ligne": "bg-amber-400",
	conflit: "bg-red-500",
	erreur: "bg-red-500",
};

export function IndicateurServeur() {
	const editor = useEditor();
	const id = useEditor((e) => e.project.getActiveOrNull()?.metadata.id ?? null);
	const etat = useSyncExternalStore(
		ecouter,
		() => (id ? etatDe(id) : null),
		() => null,
	);
	const [ouvert, setOuvert] = useState(false);
	const [occupe, setOccupe] = useState<null | "serveur" | "ecraser">(null);

	useEffect(() => {
		if (!id) return;
		let vivant = true;
		// Après le rechargement d'une restauration automatique : on le dit maintenant.
		if (prendreMarqueRestauration(sessionStorage, id)) {
			void import("sonner").then(({ toast }) => toast.info("Version plus récente du serveur chargée"));
		}
		// Serveur plus récent et rien de changé ici : sa version est prise sans demander, sans
		// jamais perdre une retouche (`restaurerPuisRecharger`). Montage rouvert resté « Hors
		// ligne » : la vérification est relancée (M-1).
		const action = verificationAOuverture(etatDe(id).etat);
		if (action) void verifier(id, {
			vivant: () => vivant,
			recharger: ({ projet, versionServeur }) =>
				restaurerPuisRecharger(
					dependances(editor, id, {
						automatique: true,
						contenuDecision: empreinteContenu(projet),
						versionServeur,
						vivant: () => vivant,
					}),
				).catch((e) => {
					console.warn("[pince] version du serveur non récupérée", e);
					return "echec" as const;
				}),
		}, action === "relancer");
		// Éditeur fermé, ou autre montage ouvert : plus rien pour celui-ci (restauration en
		// cours coupée, rien d'écrit).
		return () => {
			vivant = false;
			arreterVerification(id);
			abandonnerBlocage(id);
		};
	}, [id, editor]);
	useEffect(() => {
		if (etat?.etat === "conflit") setOuvert(true);
	}, [etat?.etat]);

	// Le voile de restauration se montre aussi quand la pastille est vide (état inconnu).
	if (!id || !etat) return <VoileRestauration />;
	const texte = TEXTES[etat.etat];
	if (!texte) return <VoileRestauration />;

	const garderServeur = async () => {
		setOccupe("serveur");
		const issue = await restaurerPuisRecharger(
			dependances(editor, id, { automatique: false, vivant: () => true }),
		).catch((e) => {
			console.warn("[pince] version du serveur non récupérée", e);
			return "echec" as const;
		});
		if (issue === "recharge") return;
		setOccupe(null);
		const { toast } = await import("sonner");
		if (issue === "ignore") toast.info("Un export est en cours : réessaie après.");
		else if (issue === "echec") toast.error("Version du serveur non récupérée");
	};
	const ecraserServeur = async () => {
		setOccupe("ecraser");
		try {
			await ecraser(id);
		} finally {
			setOccupe(null);
			setOuvert(false);
		}
	};

	const pastille = (
		<span
			data-pince-serveur={etat.etat}
			title={etat.message ?? texte}
			className="text-muted-foreground flex items-center gap-1.5 text-xs whitespace-nowrap"
		>
			<i aria-hidden="true" className={`block size-2 rounded-full ${COULEURS[etat.etat]}`} />
			{texte}
		</span>
	);

	return (
		<>
			{etat.etat === "conflit" ? (
				<button type="button" className="cursor-pointer" onClick={() => setOuvert(true)}>
					{pastille}
				</button>
			) : etat.etat === "erreur" ? (
				<span className="flex items-center gap-1.5">
					{pastille}
					<button
						type="button"
						data-pince-serveur-reessayer
						onClick={() => void renvoyer(id)}
						className="text-muted-foreground hover:text-foreground rounded border px-1.5 py-0.5 text-xs"
					>
						Réessayer
					</button>
				</span>
			) : (
				pastille
			)}
			<VoileRestauration />
			<Dialog open={ouvert && etat.etat === "conflit"} onOpenChange={setOuvert}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Ce montage a changé sur le serveur</DialogTitle>
						<DialogDescription>
							Un autre navigateur a enregistré une version plus récente
							{etat.versionServeur ? ` (version ${etat.versionServeur})` : ""}. Ce montage a aussi
							changé ici.
						</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<p className="text-sm">
							Garder la version du serveur recharge le montage tel qu'il est sur le serveur. Tes
							changements faits ici sont alors perdus.
						</p>
						<p className="text-sm">
							Écraser envoie la version de ce navigateur. Celle du serveur reste dans ses versions
							précédentes.
						</p>
					</DialogBody>
					<DialogFooter>
						<Button variant="outline" disabled={occupe !== null} onClick={garderServeur}>
							{occupe === "serveur" ? "Récupération…" : "Garder la version du serveur"}
						</Button>
						<Button disabled={occupe !== null} onClick={ecraserServeur}>
							{occupe === "ecraser" ? "Envoi…" : "Écraser avec celle-ci"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
