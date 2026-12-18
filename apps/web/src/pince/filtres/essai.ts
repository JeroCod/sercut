/**
 * Vérification (parcours Playwright `__e2e__/filtres.cjs`). N'agit que si on l'appelle.
 * - `__pinceEssaiReglages()` : filtre et réglages Ajuster lus dans les éléments de la scène ;
 * - `__pinceEssaiLecture(oui)` : lecture ou pause (cadence mesurée par le badge « Rendu ») ;
 * - `__pinceEssaiChrono(debut, n, sansFiltres)` : temps moyen (ms) pour rendre `n` images qui
 *   se suivent par le chemin de l'export (scène sans aperçu, moteur neuf à la taille du
 *   projet), pixels relus à chaque image pour attendre la fin du travail de la carte
 *   graphique ; `sansFiltres` : même scène, filtres et réglages Ajuster retirés (mesure par
 *   paires, au même moment) ;
 * - `__pinceEssaiImagesComposees()` : images composées depuis le chargement (cadence en
 *   nombre à virgule, sans l'arrondi du badge) ;
 * - `__pinceEssaiCoutPlan(l, h, n)` : temps moyen (ms) du seul dessin filtré (`dessinerPlan`,
 *   filtre « Ciné » + température + vignette) d'une source l × h.
 * - `__pinceEssaiImagesClees(elementId?)` : nombre total d'images clés (keyframes OpenCut) dans
 *   l'élément identifié, ou dans le premier clip visuel de la piste principale si absent.
 * - `__pinceEssaiPremierClip()` : {id, trackId} du premier clip visuel de la piste principale.
 * - `__pinceEssaiDernierClipPrincipale()` : {id, trackId} du dernier clip de la piste principale.
 * - `__pinceEssaiEffetsClip()` : tableau des `type` des effets du premier clip visuel de la
 *   piste principale (ex. `["pixelate"]`), ou null si aucun clip.
 * - `__pinceEssaiAjouterEffetClipParType(type)` : ajoute l'effet du type donné (ex. `"pixelate"`)
 *   au premier clip visuel ; retourne `{ trackId, elementId }` ou null si le type est inconnu.
 * - `__pinceEssaiSupprimerElement({id, trackId})` : supprime un élément (sans confirm) via
 *   `timeline.deleteElements`.
 * Le rendu d'une image par le chemin de l'export et la tête de lecture passent par les aides
 * des transitions (`__pinceEssaiRenduExport`, `__pinceEssaiTete`).
 */
import { EditorCore } from "@/core";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import { buildScene } from "@/services/renderer/scene-builder";
import { mediaTimeFromSeconds, TICKS_PER_SECOND } from "@/wasm";
import { lireReglages, planDe } from "./logique";
import { dessinerPlan, dessinerVignette } from "./rendu";
import { imagesComposees } from "../optimisation/compteur";
import { isVisualElement } from "@/timeline/element-utils";
import { effectsRegistry } from "@/effects";
import { getElementKeyframes } from "@/animation";

function reglagesDesElements() {
	const { main, overlay } = EditorCore.getInstance().scenes.getActiveScene().tracks;
	return [main, ...overlay].flatMap((piste) =>
		piste.elements.map((el) => ({
			id: el.id,
			type: el.type,
			debut: el.startTime / TICKS_PER_SECOND,
			duree: el.duration / TICKS_PER_SECOND,
			...lireReglages(el.params),
		})),
	);
}

/** Pistes sans filtre ni réglage Ajuster (params `pinceFiltre*`, `pinceAjuster*` retirés). */
function sansFiltres<T>(tracks: T): T {
	const nettoyer = (piste: { elements: { params?: Record<string, unknown> }[] }) => ({
		...piste,
		elements: piste.elements.map((el) =>
			el.params
				? {
						...el,
						params: Object.fromEntries(
							Object.entries(el.params).filter(([k]) => !k.startsWith("pinceFiltre") && !k.startsWith("pinceAjuster")),
						),
					}
				: el,
		),
	});
	const t = tracks as unknown as { main: Parameters<typeof nettoyer>[0]; overlay: Parameters<typeof nettoyer>[0][]; audio: unknown };
	return { ...t, main: nettoyer(t.main), overlay: t.overlay.map(nettoyer) } as unknown as T;
}

async function chrono(debut: number, n: number, sansFiltre = false): Promise<number> {
	const editor = EditorCore.getInstance();
	const { canvasSize, background, fps } = editor.project.getActive().settings;
	const tracks = editor.scenes.getActiveScene().tracks;
	const scene = buildScene({
		tracks: sansFiltre ? sansFiltres(tracks) : tracks,
		mediaAssets: editor.media.getAssets(),
		duration: editor.timeline.getTotalDuration(),
		canvasSize,
		background,
	});
	const renderer = new CanvasRenderer({ width: canvasSize.width, height: canvasSize.height, fps });
	const cible = document.createElement("canvas");
	cible.width = 64;
	cible.height = 36;
	const g = cible.getContext("2d", { willReadFrequently: true });
	const pas = fps.denominator / fps.numerator;
	// Une image pour lancer le décodeur, hors mesure.
	await renderer.renderToCanvas({ node: scene, time: mediaTimeFromSeconds({ seconds: debut }), targetCanvas: cible });
	const t0 = performance.now();
	for (let i = 1; i <= n; i++) {
		await renderer.renderToCanvas({ node: scene, time: mediaTimeFromSeconds({ seconds: debut + i * pas }), targetCanvas: cible });
		g?.getImageData(0, 0, 1, 1);
	}
	return (performance.now() - t0) / n;
}

function coutPlan(l: number, h: number, n: number): number {
	const source = new OffscreenCanvas(l, h);
	const s = source.getContext("2d");
	if (!s) return Number.NaN;
	const degrade = s.createLinearGradient(0, 0, l, h);
	degrade.addColorStop(0, "#c84");
	degrade.addColorStop(1, "#38c");
	s.fillStyle = degrade;
	s.fillRect(0, 0, l, h);
	const sortie = new OffscreenCanvas(l, h);
	const c = sortie.getContext("2d", { willReadFrequently: false });
	const plan = planDe({
		filtre: "cine",
		intensite: 80,
		ajuster: { luminosite: 0, contraste: 0, saturation: 0, exposition: 0, temperature: 60, teinte: 0, vignette: 100 },
	});
	if (!c || !plan) return Number.NaN;
	// Calque de vignette dessiné une fois, comme dans le rendu.
	const vignette = new OffscreenCanvas(l, h);
	const v = vignette.getContext("2d");
	if (v) dessinerVignette(v, l, h, plan.vignette);
	const t0 = performance.now();
	for (let i = 0; i < n; i++) {
		// La source change à chaque tour (comme une vidéo), le travail ne peut pas être sauté.
		s.fillStyle = `rgb(${i % 255},80,120)`;
		s.fillRect(0, 0, 4, 4);
		dessinerPlan(c, source, l, h, plan, false, vignette);
		c.getImageData(0, 0, 1, 1);
	}
	return (performance.now() - t0) / n;
}

/**
 * Ajoute le premier effet du registre au premier clip visuel de la piste principale.
 * Retourne { trackId, elementId } si l'effet a bien été ajouté, null sinon.
 * Utilisé par le parcours e2e suppression-panneau.cjs pour s'assurer que EffectsButton est rendu.
 */
function ajouterEffetSurPremierClip(): { trackId: string; elementId: string } | null {
	const editor = EditorCore.getInstance();
	const tous = effectsRegistry.getAll();
	if (tous.length === 0) return null;
	const effectType = tous[0].type;
	const { main } = editor.scenes.getActiveScene().tracks;
	const element = main.elements.find(isVisualElement);
	if (!element) return null;
	editor.timeline.addClipEffect({ trackId: main.id, elementId: element.id, effectType });
	return { trackId: main.id, elementId: element.id };
}

/**
 * Ajoute un effet d'un type donné au premier clip visuel de la piste principale.
 * Retourne { trackId, elementId } si l'effet a bien été ajouté, null si le type est inconnu
 * ou si aucun clip n'est présent.
 * Utilisé par les parcours e2e pour tester un effet précis (ex. "pixelate").
 */
function ajouterEffetParType(effectType: string): { trackId: string; elementId: string } | null {
	const editor = EditorCore.getInstance();
	if (!effectsRegistry.has(effectType)) return null;
	const { main } = editor.scenes.getActiveScene().tracks;
	const element = main.elements.find(isVisualElement);
	if (!element) return null;
	editor.timeline.addClipEffect({ trackId: main.id, elementId: element.id, effectType });
	return { trackId: main.id, elementId: element.id };
}

/**
 * Premier clip visuel de la piste principale.
 * Retourne { id, trackId } ou null.
 */
function premierClip(): { id: string; trackId: string } | null {
	const { main } = EditorCore.getInstance().scenes.getActiveScene().tracks;
	const element = main.elements.find(isVisualElement);
	if (!element) return null;
	return { id: element.id, trackId: main.id };
}

/**
 * Dernier clip de la piste principale (quelque soit son type).
 * Retourne { id, trackId } ou null.
 */
function dernierClipPrincipale(): { id: string; trackId: string } | null {
	const { main } = EditorCore.getInstance().scenes.getActiveScene().tracks;
	const element = main.elements[main.elements.length - 1];
	if (!element) return null;
	return { id: element.id, trackId: main.id };
}

/**
 * Nombre d'images clés natifs OpenCut pour un élément (par son id) ou pour le premier clip
 * visuel si aucun id n'est fourni. Compte les keyframes dans element.animations.
 * Retourne 0 si l'élément n'existe pas ou n'a aucune image clé.
 */
function compterImagesClees(elementId: string | null): number {
	const editor = EditorCore.getInstance();
	const { main, overlay } = editor.scenes.getActiveScene().tracks;
	const toutesLesPistes = [main, ...overlay];
	for (const piste of toutesLesPistes) {
		for (const el of piste.elements) {
			if (elementId ? el.id === elementId : isVisualElement(el)) {
				return getElementKeyframes({ animations: el.animations }).length;
			}
		}
	}
	return 0;
}

/**
 * Types des effets du premier clip visuel de la piste principale.
 * Retourne un tableau de chaînes (ex. ["pixelate"]) ou null si aucun clip.
 * Utilisé par les parcours e2e pour vérifier qu'un effet précis a été ajouté.
 */
function typesEffetsClip(): string[] | null {
	const { main } = EditorCore.getInstance().scenes.getActiveScene().tracks;
	const element = main.elements.find(isVisualElement);
	if (!element) return null;
	return (element.effects ?? []).map((e) => e.type);
}

/**
 * Supprime un élément de la timeline (utilisé dans les parcours e2e pour simuler
 * « cible disparue » sans passer par l'interface graphique).
 * Retourne true si la suppression a été envoyée, false si l'élément est introuvable.
 */
function supprimerElement(elementId: string): boolean {
	const editor = EditorCore.getInstance();
	const { main, overlay } = editor.scenes.getActiveScene().tracks;
	for (const piste of [main, ...overlay]) {
		if (piste.elements.some((el) => el.id === elementId)) {
			editor.timeline.deleteElements({ elements: [{ trackId: piste.id, elementId }] });
			return true;
		}
	}
	return false;
}

if (typeof window !== "undefined") {
	Object.assign(window, {
		__pinceEssaiReglages: reglagesDesElements,
		__pinceEssaiApercuActif: () => EditorCore.getInstance().timeline.isPreviewActive(),
		__pinceEssaiAjouterEffetClip: ajouterEffetSurPremierClip,
		__pinceEssaiPremierClip: premierClip,
		__pinceEssaiDernierClipPrincipale: dernierClipPrincipale,
		__pinceEssaiImagesClees: compterImagesClees,
		__pinceEssaiEffetsClip: typesEffetsClip,
		__pinceEssaiAjouterEffetClipParType: ajouterEffetParType,
		__pinceEssaiSupprimerElement: supprimerElement,
		__pinceEssaiLecture: (oui: boolean) => {
			const p = EditorCore.getInstance().playback;
			if (oui) p.play();
			else p.pause();
		},
		__pinceEssaiChrono: chrono,
		__pinceEssaiImagesComposees: imagesComposees,
		// Contrôle de la mesure par paires : clés de filtre dans les pistes, telles quelles ou retirées.
		__pinceEssaiClesFiltres: (sansFiltre: boolean) => {
			const t = EditorCore.getInstance().scenes.getActiveScene().tracks;
			const pistes = sansFiltre ? sansFiltres(t) : t;
			const elements: { params?: Record<string, unknown> }[] = [];
			for (const piste of [pistes.main, ...pistes.overlay]) elements.push(...(piste.elements as { params?: Record<string, unknown> }[]));
			return elements
				.flatMap((el) => Object.keys(el.params ?? {}))
				.filter((k) => k.startsWith("pinceFiltre") || k.startsWith("pinceAjuster")).length;
		},
		__pinceEssaiCoutPlan: coutPlan,
	});
}
