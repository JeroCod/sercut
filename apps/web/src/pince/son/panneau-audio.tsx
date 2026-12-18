"use client";

/**
 * Onglet « Audio » du panneau des médias (à la place de « Sons ») : Musique, Voix off et
 * Bruitages créés par le studio. Prix lu sur `GET /api/prix` et affiché dans le bouton avant
 * le clic ; le son est posé à la tête de lecture du moment du clic (`poserSon`, une étape
 * annulable). L'attente vit hors du composant : changer d'onglet ne la perd pas.
 *
 * SerCut v0.1 : en mode local, les sections de création studio sont masquées. Le micro local
 * reste disponible dans la section Voix off. Le code studio est intact pour v0.2 (OpenRouter).
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { appMode } from "@/env/mode";
import { create } from "zustand";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import type { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";
import { TICKS_PER_SECOND } from "@/wasm";
import { reponseIncertaine } from "../api/client";
import { nomOfficielCourt } from "../api/generations";
import { importerGeneration } from "../bridge/media";
import {
	attendreGeneration,
	chargerModelesAudio,
	creerGeneration,
	dureeMusique,
	issueApresDemande,
	libellePrix,
	lirePrix,
	type ModeleAudio,
	montant,
	nouvelleIntention,
	rapportCalage,
	type SorteCreee,
} from "./creer";
import { EnregistrerAuMicro, PastilleMicro } from "./micro";
import { useMicro } from "./micro-controleur";
import { finDuFilm, type PoseSon, poserSon } from "./poser";

/** Fondu de sortie posé sur une musique créée ici (secondes). */
const FONDU_SORTIE_MUSIQUE = 2;

const SECTIONS: { sorte: SorteCreee; titre: string }[] = [
	{ sorte: "musique", titre: "Musique" },
	{ sorte: "voix", titre: "Voix off" },
	{ sorte: "bruitage", titre: "Bruitages" },
];

const INVITES: Record<SorteCreee, string> = {
	musique: "Décris la musique : style, ambiance, instruments, tempo…",
	voix: "Écris le texte que la voix doit dire…",
	bruitage: "Décris le bruitage : le son, la matière, le lieu (pluie sur un toit de tôle, pas dans un couloir)…",
};

const VIDE: Record<SorteCreee, string> = {
	musique: "Décris la musique.",
	voix: "Écris le texte à dire.",
	bruitage: "Décris le bruitage.",
};

const EN_COURS: Record<SorteCreee, string> = {
	musique: "Musique en cours (une à deux minutes)",
	voix: "Voix en cours",
	bruitage: "Bruitage en cours",
};

const POSE: Record<SorteCreee, (id: number) => string> = {
	musique: (id) => `Musique n° ${id} posée à la tête de lecture.`,
	voix: (id) => `Voix n° ${id} posée à la tête de lecture.`,
	bruitage: (id) => `Bruitage n° ${id} posé à la tête de lecture.`,
};

// ── État partagé (survit au changement d'onglet) ────────────────────────────

type Phase = "repos" | "envoi" | "attente" | "pose";

interface Tache {
	phase: Phase;
	/** Début de la demande (ms), pour le chrono. */
	debut: number;
	erreur: string | null;
	info: string | null;
	/** Studio injoignable pendant l'attente : nouvel essai en cours. */
	reseau?: boolean;
}

interface Formulaire {
	prompt: string;
	modele: string;
	plafond: string;
	voix: string;
	vitesse: number;
	/** Durée cible d'une voix, en secondes (texte saisi, vide = libre). */
	cible: string;
}

const TACHE_VIDE: Tache = { phase: "repos", debut: 0, erreur: null, info: null, reseau: false };
const FORM_VIDE: Formulaire = { prompt: "", modele: "", plafond: "", voix: "", vitesse: 1, cible: "" };

interface EtatAudio {
	ouvertes: Record<SorteCreee, boolean>;
	taches: Record<SorteCreee, Tache>;
	formulaires: Record<SorteCreee, Formulaire>;
	basculer: (s: SorteCreee) => void;
	majTache: (s: SorteCreee, patch: Partial<Tache>) => void;
	majForm: (s: SorteCreee, patch: Partial<Formulaire>) => void;
}

const useAudio = create<EtatAudio>()((set) => ({
	ouvertes: { musique: true, voix: true, bruitage: true },
	taches: { musique: TACHE_VIDE, voix: TACHE_VIDE, bruitage: TACHE_VIDE },
	formulaires: { musique: FORM_VIDE, voix: FORM_VIDE, bruitage: FORM_VIDE },
	basculer: (s) => set((e) => ({ ouvertes: { ...e.ouvertes, [s]: !e.ouvertes[s] } })),
	majTache: (s, patch) => set((e) => ({ taches: { ...e.taches, [s]: { ...e.taches[s], ...patch } } })),
	majForm: (s, patch) => set((e) => ({ formulaires: { ...e.formulaires, [s]: { ...e.formulaires[s], ...patch } } })),
}));

const controleurs = new Map<SorteCreee, AbortController>();
/** Intention gardée tant que la réponse du studio est incertaine (même demande, lancée une fois). */
const intentions = new Map<SorteCreee, { cle: string; id: string }>();

const secondes = (t: number) => t / TICKS_PER_SECOND;
const nombreFr = (v: number, chiffres = 1) =>
	v.toLocaleString("fr-FR", { minimumFractionDigits: chiffres, maximumFractionDigits: chiffres });
const messageDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Lancement {
	modele: string;
	prompt: string;
	reglages: Record<string, unknown>;
	prixMax: string;
	/** Voix : durée cible en secondes. */
	cible?: number;
}

/** Demande, attente, import puis pose. Rien n'est posé si la création échoue. */
async function lancer(sorte: SorteCreee, editor: EditorCore, d: Lancement): Promise<void> {
	const { majTache, taches } = useAudio.getState();
	if (taches[sorte].phase !== "repos") return;
	const maj = (patch: Partial<Tache>) => majTache(sorte, patch);
	// Lus au moment du clic : le son va là où était la tête de lecture.
	const tete = editor.playback.getCurrentTime();
	const pistes = editor.scenes.getActiveSceneOrNull()?.tracks;
	const finFilm = pistes ? finDuFilm(pistes) : 0;
	const projet = editor.project.getActiveOrNull()?.metadata.id ?? null;
	maj({ phase: "envoi", debut: Date.now(), erreur: null, info: null, reseau: false });

	const corps = { sorte, modele: d.modele, prompt: d.prompt, reglages: d.reglages };
	const cle = JSON.stringify(corps);
	let intention = intentions.get(sorte);
	if (!intention || intention.cle !== cle) {
		intention = { cle, id: nouvelleIntention() };
		intentions.set(sorte, intention);
	}
	let id: number;
	try {
		id = (await creerGeneration({ ...corps, intention: intention.id, prixMax: d.prixMax })).id;
		intentions.delete(sorte);
	} catch (e) {
		const incertain = reponseIncertaine(e);
		if (!incertain) intentions.delete(sorte);
		maj({
			phase: "repos",
			erreur: incertain
				? `Réponse du studio incertaine (${messageDe(e)}). Réessaie : la même demande ne sera lancée qu'une fois.`
				: `Refusé par le studio : ${messageDe(e)}`,
		});
		return;
	}

	const controleur = new AbortController();
	controleurs.set(sorte, controleur);
	maj({ phase: "attente" });
	try {
		const g = await attendreGeneration(id, controleur.signal, () => {}, undefined, (perdu) => maj({ reseau: perdu }));
		maj({ phase: "pose", reseau: false });
		if ((editor.project.getActiveOrNull()?.metadata.id ?? null) !== projet) {
			maj({ phase: "repos", info: `Création n° ${id} prête, mais le montage a changé : elle est dans la Galerie pince.` });
			return;
		}
		const media = await importerGeneration(g);
		if (!media) {
			maj({ phase: "repos", info: `Création n° ${id} prête, mais le montage a changé : elle est dans la Galerie pince.` });
			return;
		}
		const source = media.duration ?? 0;
		const pose: PoseSon = { tete, sorte };
		let info = POSE[sorte](id);
		if (sorte === "musique") {
			pose.duree = dureeMusique(secondes(tete), finFilm, source);
			pose.fonduSortie = FONDU_SORTIE_MUSIQUE;
		}
		if (sorte === "voix" && d.cible) {
			const rapport = rapportCalage(source, d.cible);
			if (rapport !== null) {
				pose.rapport = rapport;
				info += ` Calée sur ${nombreFr(d.cible)} s (vitesse ${nombreFr(rapport, 2)}×, hauteur gardée).`;
			} else {
				info += ` Elle dure ${nombreFr(source)} s : la caler sur ${nombreFr(d.cible)} s sortirait de 0,5× à 2×, elle est posée sans calage.`;
			}
		}
		poserSon(editor, media, pose);
		maj({ phase: "repos", info });
	} catch (e) {
		// La demande est acceptée (payée) : jamais d'invitation à relancer.
		const issue = issueApresDemande(e, id);
		maj({ phase: "repos", reseau: false, ...("erreur" in issue ? issue : { info: issue.info }) });
		if ("erreur" in issue) toast.error(`Création n° ${id} non posée`, { description: issue.erreur });
	} finally {
		if (controleurs.get(sorte) === controleur) controleurs.delete(sorte);
	}
}

// ── Catalogue (une fois par sorte) et prix ──────────────────────────────────

const catalogues = new Map<SorteCreee, Promise<ModeleAudio[]>>();
function catalogue(sorte: SorteCreee): Promise<ModeleAudio[]> {
	let p = catalogues.get(sorte);
	if (!p) {
		p = chargerModelesAudio(sorte);
		catalogues.set(sorte, p);
		p.catch(() => catalogues.delete(sorte));
	}
	return p;
}

function useModeles(sorte: SorteCreee, actif: boolean) {
	const [modeles, setModeles] = useState<ModeleAudio[] | null>(null);
	const [erreur, setErreur] = useState<string | null>(null);
	const [essai, setEssai] = useState(0);
	useEffect(() => {
		// `essai` relance le chargement après un échec (Réessayer).
		if (!actif) return;
		let vivant = true;
		setErreur(null);
		catalogue(sorte).then(
			(m) => vivant && setModeles(m),
			(e) => vivant && setErreur(messageDe(e)),
		);
		return () => {
			vivant = false;
		};
	}, [sorte, actif, essai]);
	return { modeles, erreur, recharger: () => setEssai((n) => n + 1) };
}

function usePrix(sorte: SorteCreee, modele: string, plafond: string, actif: boolean) {
	const [etat, setEtat] = useState<{ prix: string | null; erreur: string | null }>({ prix: null, erreur: null });
	useEffect(() => {
		setEtat({ prix: null, erreur: null });
		if (!actif || !modele) return;
		let vivant = true;
		lirePrix(sorte, modele, plafond).then(
			(prix) => vivant && setEtat({ prix, erreur: null }),
			(e) => vivant && setEtat({ prix: null, erreur: messageDe(e) }),
		);
		return () => {
			vivant = false;
		};
	}, [sorte, modele, plafond, actif]);
	return etat;
}

/** Secondes écoulées depuis `debut`, rafraîchies chaque seconde tant que `actif`. */
function useChrono(debut: number, actif: boolean): number {
	const [maintenant, setMaintenant] = useState(() => Date.now());
	useEffect(() => {
		if (!actif) return;
		setMaintenant(Date.now());
		const t = setInterval(() => setMaintenant(Date.now()), 1000);
		return () => clearInterval(t);
	}, [actif]);
	return Math.max(0, Math.floor((maintenant - debut) / 1000));
}

const chrono = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// ── Composants ──────────────────────────────────────────────────────────────

const CHAMP =
	"bg-input text-foreground border-border focus-visible:ring-ring w-full rounded-md border px-2 py-1.5 text-sm outline-none focus-visible:ring-2 disabled:opacity-60";
const ETIQUETTE = "text-muted-foreground mb-1 block text-xs font-semibold";

export function PanneauAudio() {
	const local = appMode() === "local";
	return (
		<PanelView title="Audio">
			<div className="flex flex-col gap-2 pb-4">
				{local ? (
					// SerCut v0.1 : mode local - micro uniquement, création studio masquée (v0.2).
					<SectionMicroLocal />
				) : (
					<>
						{SECTIONS.map((s) => (
							<SectionAudio key={s.sorte} sorte={s.sorte} titre={s.titre} />
						))}
						<p className="text-muted-foreground px-1 pt-1 text-xs">
							Chaque création arrive aussi dans la Galerie pince.
						</p>
					</>
				)}
			</div>
		</PanelView>
	);
}

/** Voix off au micro, sans les sections de création studio (mode local SerCut v0.1). */
function SectionMicroLocal() {
	const corps = "pince-audio-voix-micro";
	const enregistre = useMicro((e) => e.phase === "decompte" || e.phase === "enregistre");
	return (
		<section className="bg-card rounded-md border" data-pince-audio="voix">
			<div className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-semibold">
				<span className="flex items-center gap-2">
					Voix off
					<span className="text-destructive flex items-center gap-1 text-xs font-normal">
						<PastilleMicro />
						{enregistre ? "Enregistrement…" : null}
					</span>
				</span>
			</div>
			<div id={corps} className="flex flex-col gap-3 px-3 pb-3 pt-1">
				<EnregistrerAuMicro />
			</div>
			<p className="text-muted-foreground px-3 pb-3 text-xs">
				Création musicale et bruitages disponibles en v0.2.
			</p>
		</section>
	);
}

function SectionAudio({ sorte, titre }: { sorte: SorteCreee; titre: string }) {
	const ouverte = useAudio((e) => e.ouvertes[sorte]);
	const basculer = useAudio((e) => e.basculer);
	const enregistre = useMicro((e) => e.phase === "decompte" || e.phase === "enregistre");
	const corps = `pince-audio-${sorte}`;
	return (
		<section className="bg-card rounded-md border" data-pince-audio={sorte}>
			<button
				type="button"
				onClick={() => basculer(sorte)}
				aria-expanded={ouverte}
				aria-controls={corps}
				className="hover:bg-accent flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-semibold"
			>
				<span className="flex items-center gap-2">
					{titre}
					{sorte === "voix" && (
						<span className="text-destructive flex items-center gap-1 text-xs font-normal">
							<PastilleMicro />
							{enregistre && !ouverte ? "Enregistrement…" : null}
						</span>
					)}
				</span>
				<span
					aria-hidden="true"
					className={cn("text-muted-foreground text-xs transition-transform", ouverte && "rotate-90")}
				>
					▶
				</span>
			</button>
			{ouverte && (
				<div id={corps} className="flex flex-col gap-3 px-3 pb-3 pt-1">
					{sorte === "voix" && <EnregistrerAuMicro />}
					<FormulaireAudio sorte={sorte} />
				</div>
			)}
		</section>
	);
}

function FormulaireAudio({ sorte }: { sorte: SorteCreee }) {
	const editor = useEditor();
	const form = useAudio((e) => e.formulaires[sorte]);
	const tache = useAudio((e) => e.taches[sorte]);
	const majForm = useAudio((e) => e.majForm);
	const majTache = useAudio((e) => e.majTache);
	const { modeles, erreur: erreurModeles, recharger } = useModeles(sorte, true);
	const occupe = tache.phase !== "repos";
	const ecoule = useChrono(tache.debut, occupe);

	const m = modeles?.find((x) => x.id === form.modele) ?? null;

	// Le modèle retenu, son plafond et sa voix restent cohérents avec le catalogue.
	useEffect(() => {
		if (!modeles || modeles.length === 0) return;
		const choisi = modeles.find((x) => x.id === form.modele) ?? modeles[0];
		const patch: Partial<Formulaire> = {};
		if (choisi.id !== form.modele) patch.modele = choisi.id;
		if (!choisi.plafonds.includes(form.plafond)) patch.plafond = choisi.prix;
		const voix = choisi.voix ?? [];
		if (voix.length > 0 && !voix.includes(form.voix)) patch.voix = voix[0];
		if (voix.length === 0 && form.voix) patch.voix = "";
		if (Object.keys(patch).length > 0) majForm(sorte, patch);
	}, [modeles, form.modele, form.plafond, form.voix, majForm, sorte]);

	const { prix, erreur: erreurPrix } = usePrix(sorte, m ? m.id : "", m ? form.plafond : "", m !== null);

	const vitesseMin = m?.vitesse?.[0] ?? 0.5;
	const vitesseMax = m?.vitesse?.[1] ?? 2;
	const cible = Number(form.cible.replace(",", "."));
	const cibleValide = form.cible.trim() !== "" && Number.isFinite(cible) && cible > 0;

	const generer = () => {
		if (occupe || !m || !prix) return;
		const prompt = form.prompt.trim();
		if (!prompt) {
			majTache(sorte, { erreur: VIDE[sorte], info: null });
			return;
		}
		if (sorte === "voix" && form.cible.trim() !== "" && !cibleValide) {
			majTache(sorte, { erreur: "Durée cible illisible : un nombre de secondes, ou rien.", info: null });
			return;
		}
		const reglages: Record<string, unknown> = { plafond: form.plafond };
		if (sorte === "voix") {
			if ((m.voix ?? []).length > 0 && form.voix) reglages.voix = form.voix;
			if (m.vitesse && form.vitesse !== 1) reglages.vitesse = form.vitesse;
		}
		void lancer(sorte, editor, {
			modele: m.id,
			prompt,
			reglages,
			prixMax: prix,
			cible: sorte === "voix" && cibleValide ? cible : undefined,
		});
	};

	const libelles = prix ? libellePrix(prix, m?.indicatif) : null;
	const libelleBouton = libelles ? libelles.bouton : erreurPrix ? "Prix non disponible" : "Générer · …";

	return (
		<>
			<label className="block">
				<span className={ETIQUETTE}>{sorte === "voix" ? "Texte" : "Description"}</span>
				<textarea
					data-pince-audio-prompt={sorte}
					className={cn(CHAMP, "min-h-20 resize-y")}
					rows={3}
					maxLength={4000}
					placeholder={INVITES[sorte]}
					value={form.prompt}
					disabled={occupe}
					onChange={(e) => {
						majForm(sorte, { prompt: e.currentTarget.value });
						if (tache.erreur) majTache(sorte, { erreur: null });
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
							e.preventDefault();
							generer();
						}
					}}
				/>
			</label>

			{erreurModeles ? (
				<p className="text-destructive text-xs" role="alert">
					Modèles indisponibles : {erreurModeles}{" "}
					<button type="button" className="underline" onClick={recharger}>
						Réessayer
					</button>
				</p>
			) : !modeles ? (
				<p className="text-muted-foreground text-xs">Chargement des modèles…</p>
			) : modeles.length === 0 ? (
				<p className="text-muted-foreground text-xs">Aucun modèle disponible pour l'instant.</p>
			) : (
				<div className="grid grid-cols-2 gap-2">
					<label className="col-span-2 block">
						<span className={ETIQUETTE}>Modèle</span>
						<select
							data-pince-audio-modele={sorte}
							className={CHAMP}
							value={form.modele}
							disabled={occupe}
							onChange={(e) => majForm(sorte, { modele: e.currentTarget.value })}
						>
							{modeles.map((x) => (
								<option key={x.id} value={x.id}>
									{nomOfficielCourt(x.nom)}
								</option>
							))}
						</select>
					</label>

					{sorte === "voix" && m && (m.voix ?? []).length > 0 && (
						<label className="block">
							<span className={ETIQUETTE}>Voix</span>
							<select
								data-pince-audio-voix
								className={CHAMP}
								value={form.voix}
								disabled={occupe}
								onChange={(e) => majForm(sorte, { voix: e.currentTarget.value })}
							>
								{(m.voix ?? []).map((v) => (
									<option key={v} value={v}>
										{v}
									</option>
								))}
							</select>
						</label>
					)}

					{m && (
						<label className="block">
							<span className={ETIQUETTE}>Plafond</span>
							<select
								data-pince-audio-plafond={sorte}
								className={CHAMP}
								value={form.plafond}
								disabled={occupe}
								onChange={(e) => majForm(sorte, { plafond: e.currentTarget.value })}
							>
								{m.plafonds.map((p) => (
									<option key={p} value={p}>
										{montant(p)}
									</option>
								))}
							</select>
						</label>
					)}

					{sorte === "voix" && m?.vitesse && (
						<label className="col-span-2 block">
							<span className={ETIQUETTE}>
								Vitesse <span className="text-primary tabular-nums">{nombreFr(form.vitesse, 2)}×</span>
							</span>
							<input
								type="range"
								data-pince-audio-vitesse
								className="accent-primary w-full"
								min={vitesseMin}
								max={vitesseMax}
								step={0.05}
								value={Math.min(vitesseMax, Math.max(vitesseMin, form.vitesse))}
								disabled={occupe}
								onChange={(e) => majForm(sorte, { vitesse: Math.round(Number(e.currentTarget.value) * 100) / 100 })}
								onDoubleClick={() => majForm(sorte, { vitesse: 1 })}
								title="Double-clic : 1×"
							/>
						</label>
					)}

					{sorte === "voix" && (
						<label className="col-span-2 block">
							<span className={ETIQUETTE}>Durée cible (s), facultatif</span>
							<input
								type="text"
								inputMode="decimal"
								data-pince-audio-cible
								className={CHAMP}
								placeholder="libre"
								value={form.cible}
								disabled={occupe}
								onChange={(e) => majForm(sorte, { cible: e.currentTarget.value })}
							/>
							<span className="text-muted-foreground mt-1 block text-[11px]">
								La voix est calée par la vitesse, de 0,5× à 2×, hauteur gardée.
							</span>
						</label>
					)}
				</div>
			)}

			{occupe ? (
				<div className="flex flex-col gap-2" data-pince-audio-attente={sorte}>
					<div className="pince-progression" role="progressbar" aria-label={EN_COURS[sorte]}>
						<span />
					</div>
					<div className="flex items-center justify-between gap-2">
						<span className="text-muted-foreground text-xs tabular-nums">
							{tache.phase === "envoi"
								? "Envoi au studio…"
								: tache.phase === "pose"
									? "Pose sur la timeline…"
									: tache.reseau
										? `Studio injoignable, nouvel essai… · ${chrono(ecoule)}`
										: `${EN_COURS[sorte]} · ${chrono(ecoule)}`}
						</span>
						{tache.phase === "attente" && (
							<button
								type="button"
								data-pince-audio-annuler={sorte}
								onClick={() => controleurs.get(sorte)?.abort()}
								title="Arrête l'attente ; la création continue au studio et arrive dans la Galerie pince"
								className="text-muted-foreground hover:text-foreground rounded border px-2 py-1 text-xs"
							>
								Annuler
							</button>
						)}
					</div>
				</div>
			) : (
				<button
					type="button"
					data-pince-audio-generer={sorte}
					disabled={!m || !prix}
					onClick={generer}
					title={prix ? `Prix plafond : la création ne coûte jamais plus de ${montant(prix)}` : undefined}
					className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 w-full rounded-md px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
				>
					{libelleBouton}
				</button>
			)}

			{libelles?.sous && !occupe && (
				<p className="text-muted-foreground -mt-1 text-[11px]" data-pince-audio-plafond-texte={sorte}>
					{libelles.sous}
				</p>
			)}
			{erreurPrix && !occupe && (
				<p className="text-destructive text-xs" role="alert">
					Prix non disponible : {erreurPrix}
				</p>
			)}
			{tache.erreur && (
				<p className="text-destructive text-xs" role="alert" data-pince-audio-message={sorte}>
					{tache.erreur}
				</p>
			)}
			{tache.info && !tache.erreur && (
				<p className="text-muted-foreground text-xs" role="status" data-pince-audio-message={sorte}>
					{tache.info}
				</p>
			)}
		</>
	);
}
