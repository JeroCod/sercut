/**
 * Registre des outils de la barre rapide (sous l'aperçu).
 *
 * La barre est une fonction pure de la sélection : `outilsPour(ctx)` donne la rangée à afficher.
 * Chaque outil s'enregistre une fois (`enregistrerOutil`) ; les tâches suivantes (Animation,
 * Transition, Filtres, Ajuster, Figer, Inverser, Fusion…) ajoutent leurs outils sans toucher à
 * la barre. Un outil ne s'affiche que s'il marche pour la sélection (`disponible`).
 *
 * Trois sortes d'outils :
 * - « action » : un clic exécute (`executer`) ;
 * - « valeur » : un clic ouvre le curseur unique, qui remplace la rangée ;
 * - « panneau » : un clic ouvre un composant qui remplace la rangée (texte, préréglages…).
 *
 * Toute modification du montage passe par `ActionsBarre` (commandes d'OpenCut, annulables).
 */
import type { ComponentType } from "react";
import type { IconSvgElement } from "@hugeicons/react";
import type { SceneTracks, TimelineElement } from "@/timeline";
import type { Echelle } from "./curseur";

/** Ce qui est sélectionné, du point de vue de la barre. */
export type SorteSelection =
	| "rien"
	| "video"
	| "image"
	| "texte"
	| "son"
	/** autocollant, forme, effet seul */
	| "autre"
	/** plusieurs éléments */
	| "plusieurs";

export interface ElementChoisi {
	trackId: string;
	element: TimelineElement;
}

export interface ContexteBarre {
	sorte: SorteSelection;
	/** Éléments sélectionnés (état validé, hors aperçu en cours). */
	elements: ElementChoisi[];
	/** L'élément sélectionné quand il est seul, sinon null. */
	element: ElementChoisi | null;
	/** Tête de lecture (MediaTime, en ticks). */
	tempsLecture: number;
	/** Pistes de la scène (état validé), pour les outils qui regardent les voisins (Transition). */
	pistes?: SceneTracks | null;
	/** Média du projet (pour savoir si une vidéo a du son) ; fourni par la barre. */
	mediaDe?: (mediaId: string) => { hasAudio?: boolean } | undefined;
}

/** Filtres de la galerie pince ouverts par la barre. */
export type FiltreGalerieBarre = "tout" | "video" | "image" | "son";

/**
 * Ce que la barre sait faire sur le montage. Fourni par la barre (barre-rapide.tsx), qui
 * passe par les commandes et actions d'OpenCut : chaque appel de `valider`, `scinder`,
 * `dupliquer`, `supprimer`, `ajouterTexte` est une étape annulable.
 */
export interface ActionsBarre {
	scinder(): void;
	dupliquer(): void;
	supprimer(): void;
	ajouterTexte(): void;
	ouvrirGalerie(filtre: FiltreGalerieBarre): void;
	/** Ouvre l'onglet « Audio » (musique, voix off, bruitages). */
	ouvrirAudio(): void;
	/** Aperçu en direct, sans historique (pendant un glissé ou une saisie). */
	apercu(choisi: ElementChoisi, patch: Partial<TimelineElement>): void;
	/** Une étape annulable (UpdateElementsCommand) ; efface l'aperçu en cours. */
	valider(choisi: ElementChoisi, patch: Partial<TimelineElement>): void;
	/** Abandonne l'aperçu en cours sans rien écrire. */
	abandonner(): void;
	/** Sépare le son d'une vidéo (ou le réintègre) : commande d'OpenCut, annulable. */
	basculerSonSource?(choisi: ElementChoisi): void;
}

/** Où un outil à valeur lit et écrit sa valeur. */
export type CibleValeur =
	| {
			/**
			 * Paramètre d'OpenCut (`element.params[cle]`). Si le paramètre a des images clés et
			 * que la tête de lecture est dans le clip, la barre écrit une image clé à la tête de
			 * lecture (comme le panneau des propriétés).
			 */
			sorte: "param";
			cle: string;
			/** Valeur stockée → valeur affichée (ex. opacité 0…1 → 0…100). */
			versAffichage: (brut: number) => number;
			depuisAffichage: (affiche: number) => number;
	  }
	| {
			/** Toute autre propriété de l'élément (ex. `retime` pour la vitesse). */
			sorte: "patch";
			lire: (element: TimelineElement) => number;
			patch: (element: TimelineElement, valeur: number) => Partial<TimelineElement>;
	  };

interface OutilCommun {
	/** Identifiant stable (sert aussi d'attribut `data-pince-outil`). */
	id: string;
	/** Libellé court, en français. */
	libelle: string;
	/** Libellé selon la sélection (ex. « Extraire » ou « Rejoindre ») ; sinon `libelle`. */
	libelleSelon?: (ctx: ContexteBarre) => string;
	/** Icône hugeicons ; un outil à valeur affiche sa valeur à la place. */
	icone?: IconSvgElement;
	/** Sélections pour lesquelles l'outil existe. */
	pour: readonly SorteSelection[];
	/**
	 * Rang dans la rangée (petit = à gauche). Repères : Modifier 5, Scinder 10, Vitesse 20,
	 * Volume 30, Opacité 40, Animation 50, Transition 60, Filtres 70, Ajuster 80, Figer 90,
	 * Inverser 100, Fusion 110. Le groupe « système » (Dupliquer 900, Supprimer 910) vient
	 * toujours après un séparateur.
	 */
	ordre: number;
	groupe?: "principal" | "systeme";
	/**
	 * Famille thématique de l'outil (pour le filtrage et l'adaptation de la barre selon la
	 * largeur). Absent sur les outils « ajouter-* » (rien de sélectionné).
	 */
	famille?: "montage" | "image" | "son" | "mouvement" | "effets" | "texte" | "systeme";
	/**
	 * Priorité de visibilité quand la barre est étroite (grand = reste visible plus longtemps).
	 * Distinct de `ordre` qui est la position gauche-droite.
	 * Repères indicatifs : Scinder 100 ; Vitesse/Volume/Animation/Filtres 90 ; Opacité/Ajuster/
	 * Transition/Dupliquer 70 ; Figer/Inverser/Fusion/Sourdine/Fondu/Extraire/Supprimer 50.
	 */
	priorite?: number;
	/** Faux : l'outil n'est pas affiché pour ce contexte (ex. Vitesse sur une image). */
	disponible?: (ctx: ContexteBarre) => boolean;
	/** Bulle d'aide selon la sélection (ex. réglage à recaler) ; sinon le libellé. */
	aide?: (ctx: ContexteBarre) => string | null;
	/** Texte d'explication si l'outil est affiché mais grisé (ex. tête de lecture hors du clip). */
	empechement?: (ctx: ContexteBarre) => string | null;
	/**
	 * Outil action ou panneau : texte court affiché à la place de l'icône quand un réglage est
	 * posé (ex. « E·S » pour Animation), ou null pour garder l'icône.
	 */
	valeurAffichee?: (ctx: ContexteBarre) => string | null;
}

export interface OutilAction extends OutilCommun {
	sorte: "action";
	executer: (ctx: ContexteBarre, actions: ActionsBarre) => void;
}

export interface OutilValeur extends OutilCommun {
	sorte: "valeur";
	echelle: Echelle;
	formater: (valeur: number) => string;
	cible: CibleValeur;
	/** Largeur du cadre flottant pour cet outil (defaut : "moyen" = 560 px). */
	largeur?: "petit" | "moyen" | "grand";
}

export interface PanneauBarreProps {
	ctx: ContexteBarre;
	actions: ActionsBarre;
	/** Revient à la rangée d'outils. */
	fermer: () => void;
}

export interface OutilPanneau extends OutilCommun {
	sorte: "panneau";
	Panneau: ComponentType<PanneauBarreProps>;
	/** Composant rendu dans la zone de pied fixe (non defilante) du cadre flottant. Optionnel. */
	Pied?: ComponentType<PanneauBarreProps>;
	/** Largeur du cadre flottant pour cet outil (defaut : "moyen" = 560 px). */
	largeur?: "petit" | "moyen" | "grand";
}

export type OutilBarre = OutilAction | OutilValeur | OutilPanneau;

const outils = new Map<string, OutilBarre>();
const abonnes = new Set<() => void>();
let version = 0;

/** Enregistre (ou remplace, même `id`) un outil. Rend une fonction qui le retire. */
export function enregistrerOutil(outil: OutilBarre): () => void {
	outils.set(outil.id, outil);
	version += 1;
	for (const f of abonnes) f();
	return () => retirerOutil(outil.id);
}

export function retirerOutil(id: string): void {
	if (outils.delete(id)) {
		version += 1;
		for (const f of abonnes) f();
	}
}

/** Pour la barre : se redessiner quand un outil arrive (useSyncExternalStore). */
export function abonnerRegistre(f: () => void): () => void {
	abonnes.add(f);
	return () => abonnes.delete(f);
}

export function versionRegistre(): number {
	return version;
}

// ── Ouverture d'un outil depuis ailleurs (marqueur de jonction de la timeline…) ──

let demande: { outil: string; selection: string } | null = null;

/**
 * Demande à la barre d'ouvrir l'outil `outil` dès que la sélection est exactement `elementId`
 * (la barre se redessine ; la demande est prise une fois).
 */
export function demanderOutil(outil: string, elementId: string): void {
	demande = { outil, selection: elementId };
	version += 1;
	for (const f of abonnes) f();
}

/** Pour la barre : l'outil demandé pour cette sélection (clé = identifiants joints par « , »), ou null. */
export function prendreDemande(cleSelection: string): string | null {
	if (!demande || demande.selection !== cleSelection) return null;
	const { outil } = demande;
	demande = null;
	return outil;
}

/** Tests seulement. */
export function _viderRegistre(): void {
	outils.clear();
	version += 1;
}

/** La rangée pour ce contexte : outils disponibles, groupe principal puis système, par rang. */
export function outilsPour(ctx: ContexteBarre): OutilBarre[] {
	const rangGroupe = (o: OutilBarre) => (o.groupe === "systeme" ? 1 : 0);
	return [...outils.values()]
		.filter((o) => o.pour.includes(ctx.sorte) && (o.disponible?.(ctx) ?? true))
		.sort((a, b) => rangGroupe(a) - rangGroupe(b) || a.ordre - b.ordre || a.id.localeCompare(b.id));
}

/** Sorte de sélection à partir des éléments sélectionnés. */
export function sorteDeSelection(elements: readonly { type: TimelineElement["type"] }[]): SorteSelection {
	if (elements.length === 0) return "rien";
	if (elements.length > 1) return "plusieurs";
	switch (elements[0].type) {
		case "video":
			return "video";
		case "image":
			return "image";
		case "text":
			return "texte";
		case "audio":
			return "son";
		default:
			return "autre";
	}
}

/** Vrai si la tête de lecture est strictement dans l'élément (règle de Scinder et de Figer). */
export function teteDansElement(element: { startTime: number; duration: number }, temps: number): boolean {
	return temps > element.startTime && temps < element.startTime + element.duration;
}
