/**
 * TDD : verifie que chaque outil de la barre declare une `famille` et une `priorite`,
 * et que les valeurs correspondent aux contraintes de conception.
 *
 * "Failing first" : avant l'ajout de ces champs dans registre.ts et les modules,
 * les assertions echouent.
 */
import { describe, expect, mock, test } from "bun:test";

// --- Mocks (avant tout import dynamique) ---

const iconsMock = {
	Add01Icon: null, ArrowLeftRightIcon: null, AudioWave01Icon: null,
	BackwardIcon: null, BlendIcon: null, Cancel01Icon: null,
	CenterFocusIcon: null, ColorsIcon: null, Copy01Icon: null,
	Delete02Icon: null, Download01Icon: null, DropletIcon: null,
	Edit02Icon: null, Motion02Icon: null, MusicNote03Icon: null,
	PaintBoardIcon: null, Scissor01Icon: null, SlidersHorizontalIcon: null,
	SnowIcon: null, Sun01Icon: null, Sun03Icon: null,
	TemperatureIcon: null, TextIcon: null, VolumeLowIcon: null,
	VolumeMute01Icon: null,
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

mock.module("sonner", () => ({
	toast: Object.assign(() => {}, {
		error: () => {},
		info: () => {},
		success: () => {},
		warning: () => {},
	}),
}));

const reactMock = {
	useEffect: () => {},
	useLayoutEffect: () => {},
	useMemo: (fn: () => unknown) => fn(),
	useRef: (init: unknown) => ({ current: init }),
	useState: (init: unknown) => [init, () => {}],
	useCallback: (fn: unknown) => fn,
	useContext: () => null,
	useReducer: (r: unknown, init: unknown) => [init, () => {}],
	useId: () => "id",
	forwardRef: (fn: unknown) => fn,
	createContext: () => ({ Provider: null }),
	createPortal: () => null,
	isValidElement: () => false,
	Children: { map: () => [], forEach: () => {}, count: () => 0 },
	Fragment: null,
	cloneElement: () => null,
	createElement: () => null,
	default: {} as Record<string, unknown>,
};
reactMock.default = reactMock;
mock.module("react", () => reactMock);

mock.module("@hugeicons/react", () => ({ HugeiconsIcon: () => null }));
mock.module("@hugeicons/core-free-icons", () => iconsMock);
mock.module("@/editor/use-editor", () => ({ useEditor: () => null }));
mock.module("@/utils/ui", () => ({ cn: (...args: unknown[]) => args.filter(Boolean).join(" ") }));
mock.module("@/services/video-cache/service", () => ({ videoCache: { getFrameAt: async () => null } }));
mock.module("@/services/renderer/nodes/image-node", () => ({
	loadImageSource: async () => ({ source: null, width: 0, height: 0 }),
}));

// Mocks pour les chaines transitives profondes (figer/inverser/son importent @/core etc.)
mock.module("@/core", () => ({
	EditorCore: { getInstance: () => null },
}));
mock.module("@/commands", () => ({ BatchCommand: class {} }));
mock.module("@/commands/media", () => ({ AddMediaAssetCommand: class {} }));
mock.module("@/commands/timeline", () => ({
	SplitElementsCommand: class {},
	UpdateElementsCommand: class {},
}));
mock.module("@/media/processing", () => ({ processMediaAssets: async () => [] }));
mock.module("mediabunny", () => ({
	ALL_FORMATS: [], BlobSource: class {}, CanvasSink: class {}, Input: class {},
}));
mock.module("../figer/figer", () => ({ figerImage: async () => {} }));
mock.module("../inverser/inverser", () => ({
	inverserClip: async () => {},
	ecouterInversion: () => {},
}));

// --- Imports dynamiques (apres les mocks) ---

const { enregistrerOutilsDeBase, _oublierOutilsDeBase } = await import("../barre/outils-de-base");
const { outilsPour, _viderRegistre } = await import("../barre/registre");
const { enregistrerOutilsFiltres } = await import("../filtres/outil");
const { enregistrerOutilAnimation } = await import("../animations/outil");
const { enregistrerOutilTransition } = await import("../transitions/outil");
const { enregistrerOutilsSon, _oublierOutilsSon } = await import("../son/outils-son");
const { enregistrerOutilFiger } = await import("../figer/outil");
const { enregistrerOutilInverser } = await import("../inverser/outil");
const { enregistrerOutilFusion } = await import("../fusion/outil");

// --- Setup ---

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

const audioEl = {
	trackId: "t2",
	element: {
		id: "el2",
		type: "audio",
		startTime: 0,
		duration: 120000,
		params: {},
		mediaId: "m2",
		trimStart: 0,
		trimEnd: 0,
	} as never,
};

function setupRegistre() {
	// Force le reenregistrement de tous les outils pour tenir compte des mocks.
	// _oublier* remet les gardes "fait" a false sans toucher au registre global.
	_oublierOutilsDeBase();
	_oublierOutilsSon();
	enregistrerOutilsDeBase();
	enregistrerOutilsFiltres();
	enregistrerOutilAnimation();
	enregistrerOutilTransition();
	enregistrerOutilsSon();
	enregistrerOutilFiger();
	enregistrerOutilInverser();
	enregistrerOutilFusion();
}

/** Collecte tous les outils du registre en balayant toutes les sortes. */
function tousLesOutils(): Map<string, { sorte: string; famille?: string; priorite?: number }> {
	const ctx = {
		sorte: "video" as const,
		elements: [videoEl],
		element: videoEl,
		tempsLecture: 0,
		pistes: pistesMinimales,
	};
	const tous = new Map<string, { sorte: string; famille?: string; priorite?: number }>();
	const sortes = ["video", "image", "son", "texte", "autre", "rien", "plusieurs"] as const;
	for (const s of sortes) {
		const el = s === "son" ? audioEl : videoEl;
		const liste = outilsPour({
			...ctx,
			sorte: s,
			elements: s === "rien" ? [] : [el],
			element: s === "rien" || s === "plusieurs" ? null : el,
		});
		for (const o of liste) {
			if (!tous.has(o.id)) {
				tous.set(o.id, {
					sorte: o.sorte,
					famille: (o as { famille?: string }).famille,
					priorite: (o as { priorite?: number }).priorite,
				});
			}
		}
	}
	return tous;
}

setupRegistre();

// --- Tests ---

describe("famille et priorite des outils de la barre", () => {

	test("chaque outil de sorte panneau/valeur/action declare une famille", () => {
		const outils = tousLesOutils();
		const sansFamille: string[] = [];
		for (const [id, o] of outils) {
			// Les outils "ajouter-*" (rien de selectionne) n'ont pas de famille de clip.
			if (id.startsWith("ajouter-")) continue;
			if (!o.famille) sansFamille.push(id);
		}
		expect(sansFamille).toEqual([]);
	});

	test("chaque outil (hors ajouter-*) declare une priorite", () => {
		const outils = tousLesOutils();
		const sansPriorite: string[] = [];
		for (const [id, o] of outils) {
			if (id.startsWith("ajouter-")) continue;
			if (o.priorite === undefined) sansPriorite.push(id);
		}
		expect(sansPriorite).toEqual([]);
	});

	test("priorite(Scinder) > priorite(Fusion)", () => {
		const outils = tousLesOutils();
		const scinder = outils.get("scinder");
		const fusion = outils.get("fusion");
		expect(scinder?.priorite).toBeDefined();
		expect(fusion?.priorite).toBeDefined();
		expect((scinder?.priorite ?? 0) > (fusion?.priorite ?? 0)).toBe(true);
	});

	test("Volume est dans la famille son", () => {
		const outils = tousLesOutils();
		expect(outils.get("volume")?.famille).toBe("son");
	});

	test("Filtres est dans la famille image", () => {
		const outils = tousLesOutils();
		expect(outils.get("filtres")?.famille).toBe("image");
	});

	test("Scinder est dans la famille montage", () => {
		const outils = tousLesOutils();
		expect(outils.get("scinder")?.famille).toBe("montage");
	});

	test("Vitesse est dans la famille mouvement", () => {
		const outils = tousLesOutils();
		expect(outils.get("vitesse")?.famille).toBe("mouvement");
	});

	test("Dupliquer est dans la famille montage", () => {
		const outils = tousLesOutils();
		expect(outils.get("dupliquer")?.famille).toBe("montage");
	});

	test("Supprimer est dans la famille montage", () => {
		const outils = tousLesOutils();
		expect(outils.get("supprimer")?.famille).toBe("montage");
	});

	test("Animation est dans la famille image", () => {
		const outils = tousLesOutils();
		expect(outils.get("animation")?.famille).toBe("image");
	});

	test("Sourdine est dans la famille son", () => {
		const outils = tousLesOutils();
		expect(outils.get("sourdine")?.famille).toBe("son");
	});

	test("Fusion est dans la famille image", () => {
		const outils = tousLesOutils();
		expect(outils.get("fusion")?.famille).toBe("image");
	});

	test("Modifier (texte) est dans la famille texte", () => {
		const outils = tousLesOutils();
		expect(outils.get("modifier-texte")?.famille).toBe("texte");
	});
});
