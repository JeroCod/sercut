/**
 * Test TDD : verifie que chaque outil declare la bonne largeur de cadre.
 * Volume/Opacite/Vitesse = "petit" ; Filtres/Ajuster/Animation/Transition = "grand".
 *
 * On mock les modules OpenCut/React avant l'import dynamique des outils pour
 * rester dans le domaine "logique pure" (aucun rendu DOM, aucun wasm reel).
 */
import { describe, expect, mock, test } from "bun:test";

// --- Mocks (avant tout import dynamique) ---

const nullIcon = null;
const iconsMock = {
	Add01Icon: nullIcon, Copy01Icon: nullIcon, Delete02Icon: nullIcon,
	Edit02Icon: nullIcon, MusicNote03Icon: nullIcon, Scissor01Icon: nullIcon,
	TextIcon: nullIcon, ColorsIcon: nullIcon, SlidersHorizontalIcon: nullIcon,
	Sun03Icon: nullIcon, DropletIcon: nullIcon, Sun01Icon: nullIcon,
	TemperatureIcon: nullIcon, PaintBoardIcon: nullIcon, CenterFocusIcon: nullIcon,
	Motion02Icon: nullIcon, ArrowLeftRightIcon: nullIcon,
	AudioWave01Icon: nullIcon, VolumeMute01Icon: nullIcon, VolumeLowIcon: nullIcon,
	Download01Icon: nullIcon, BackwardIcon: nullIcon, BlendIcon: nullIcon,
	SnowIcon: nullIcon, Cancel01Icon: nullIcon,
};

mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => 120000,
	getLastFrameProfile: () => [],
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	roundToFrame: (v: number) => v,
	snappedSeekTime: (v: number) => v,
	mediaTimeFromSeconds: (s: number) => Math.round(s * 120000),
	mediaTimeToSeconds: (t: number) => t / 120000,
}));

mock.module("react", () => ({
	useEffect: () => {},
	useMemo: (fn: () => unknown) => fn(),
	useRef: (init: unknown) => ({ current: init }),
	useState: (init: unknown) => [init, () => {}],
	useCallback: (fn: unknown) => fn,
	createPortal: () => null,
	default: {},
}));

mock.module("@hugeicons/react", () => ({ HugeiconsIcon: () => null }));
mock.module("@hugeicons/core-free-icons", () => iconsMock);
mock.module("@/editor/use-editor", () => ({ useEditor: () => null }));
mock.module("@/utils/ui", () => ({ cn: (...args: unknown[]) => args.filter(Boolean).join(" ") }));
mock.module("@/services/video-cache/service", () => ({ videoCache: { getFrameAt: async () => null } }));
mock.module("@/services/renderer/nodes/image-node", () => ({
	loadImageSource: async () => ({ source: null, width: 0, height: 0 }),
}));

// --- Imports dynamiques (apres les mocks) ---

const { enregistrerOutilsDeBase } = await import("../barre/outils-de-base");
const { outilsPour } = await import("../barre/registre");
const { enregistrerOutilsFiltres } = await import("../filtres/outil");
const { enregistrerOutilAnimation } = await import("../animations/outil");
const { enregistrerOutilTransition } = await import("../transitions/outil");

// --- Helpers ---

/**
 * Assure que tous les outils concernes sont enregistres.
 * Les modules s'auto-enregistrent a l'import, donc on appelle juste
 * les fonctions d'enregistrement (idempotentes grace aux guards "fait").
 */
function setupRegistre() {
	enregistrerOutilsDeBase();
	enregistrerOutilsFiltres();
	enregistrerOutilAnimation();
	enregistrerOutilTransition();
}

/** Element video minimal utilise pour activer les outils qui verifient ctx.element. */
const videoEl = {
	trackId: "t1",
	element: {
		id: "el1",
		type: "video",
		startTime: 0,
		duration: 120000,
		params: {},
		mediaId: "m1",
		trimStart: 0,
		trimEnd: 0,
	} as never,
};

/** Pistes minimales avec deux clips contigus pour activer l'outil Transition. */
const pistesMinimales = {
	main: {
		id: "main",
		type: "video",
		elements: [
			{ id: "el1", type: "video", startTime: 0, duration: 120000, params: {}, mediaId: "m1", trimStart: 0, trimEnd: 0 },
			{ id: "el2", type: "video", startTime: 120000, duration: 120000, params: {}, mediaId: "m2", trimStart: 0, trimEnd: 0 },
		],
	},
	overlay: [],
	audio: [],
} as never;

/** Collecte tous les outils du registre, sans filtrer par disponibilite. */
function tousLesOutils(): Map<string, { sorte: string; largeur?: string }> {
	// On contourne le filtre disponible() en lisant directement le registre via outilsPour
	// avec un contexte video complet (element + pistes) pour que toutes les disponibilite passent.
	const ctx = {
		sorte: "video" as const,
		elements: [videoEl],
		element: videoEl,
		tempsLecture: 0,
		pistes: pistesMinimales,
	};
	const tous = new Map<string, { sorte: string; largeur?: string }>();
	// Sortes supplementaires pour capturer les outils video/image/son/texte/autre/rien.
	const sortes = ["video", "image", "son", "texte", "autre", "rien", "plusieurs"] as const;
	for (const s of sortes) {
		const liste = outilsPour({ ...ctx, sorte: s, elements: s === "rien" ? [] : [videoEl], element: s === "rien" || s === "plusieurs" ? null : videoEl });
		for (const o of liste) {
			if (!tous.has(o.id)) {
				tous.set(o.id, { sorte: o.sorte, largeur: (o as { largeur?: string }).largeur });
			}
		}
	}
	return tous;
}

// Setup unique : les guards "fait" des modules ne se reinitialisant pas entre tests,
// on configure le registre une seule fois avant la suite.
setupRegistre();

// --- Tests ---

describe("largeur des outils de la barre", () => {

	test("Volume est 'petit'", () => {
		expect(tousLesOutils().get("volume")?.largeur).toBe("petit");
	});

	test("Opacite est 'petit'", () => {
		expect(tousLesOutils().get("opacite")?.largeur).toBe("petit");
	});

	test("Vitesse est 'petit'", () => {
		expect(tousLesOutils().get("vitesse")?.largeur).toBe("petit");
	});

	test("Filtres est 'grand'", () => {
		expect(tousLesOutils().get("filtres")?.largeur).toBe("grand");
	});

	test("Ajuster est 'grand'", () => {
		expect(tousLesOutils().get("ajuster")?.largeur).toBe("grand");
	});

	test("Animation est 'grand'", () => {
		expect(tousLesOutils().get("animation")?.largeur).toBe("grand");
	});

	test("Transition est 'grand'", () => {
		expect(tousLesOutils().get("transition")?.largeur).toBe("grand");
	});
});
