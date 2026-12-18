import { describe, expect, jest, test } from "bun:test";
import { create } from "zustand";
import {
	creerControleurMicro,
	DUREE_MAX,
	type DepsMicro,
	ETAT_MICRO_VIDE,
	type EtatMicro,
	MESSAGE_DUREE_MAX,
	MESSAGE_MICRO_REFUSE,
	MESSAGE_MICRO_PERDU,
	MESSAGE_MONTAGE_CHANGE,
} from "../son/micro-controleur";

class FauxEnregistreur {
	state: "inactive" | "recording" = "inactive";
	mimeType = "audio/webm";
	ondataavailable: ((e: { data: Blob }) => void) | null = null;
	onstop: (() => void) | null = null;
	start() {
		this.state = "recording";
		this.ondataavailable?.({ data: new Blob(["x"]) });
	}
	stop() {
		this.state = "inactive";
		this.onstop?.();
	}
}

function monter(
	surTraiter?: (tete: number, projet: string | null) => void,
	opts: { traiter?: () => Promise<string>; enregistreur?: FauxEnregistreur } = {},
) {
	const magasin = create<EtatMicro>()(() => ETAT_MICRO_VIDE);
	let maintenant = 0;
	let projet: string | null = "p1";
	const minuteries = new Set<{ fn: () => void; ms: number; prochain: number }>();
	const pistes = [{ stop: jest.fn() }, { stop: jest.fn() }];
	const flux = { getTracks: () => pistes } as unknown as MediaStream;
	const enregistreur = opts.enregistreur ?? new FauxEnregistreur();
	const traiter = jest.fn(async (_m: Blob[], _t: string, tete: number, p: string | null) => {
		surTraiter?.(tete, p);
		return opts.traiter ? opts.traiter() : "Voix posée à la tête de lecture.";
	});
	const deps: DepsMicro<number> = {
		obtenirMicro: async () => flux,
		nouvelEnregistreur: () => enregistreur as unknown as MediaRecorder,
		ouvrirNiveau: () => () => {},
		projetCourant: () => projet,
		traiter,
		maintenant: () => maintenant,
		repeter: (fn, ms) => {
			const t = { fn, ms, prochain: maintenant + ms };
			minuteries.add(t);
			return () => minuteries.delete(t);
		},
	};
	const c = creerControleurMicro(deps, magasin);
	return {
		c,
		magasin,
		pistes,
		traiter,
		enregistreur,
		avancer: (ms: number) => {
			const fin = maintenant + ms;
			for (;;) {
				const t = [...minuteries].filter((x) => x.prochain <= fin).sort((a, b) => a.prochain - b.prochain)[0];
				if (!t) break;
				maintenant = t.prochain;
				t.prochain += t.ms;
				t.fn();
			}
			maintenant = fin;
		},
		changerProjet: (p: string | null) => (projet = p),
	};
}

const vider = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

async function jusquEnregistre(m: ReturnType<typeof monter>, tete = 42) {
	const p = m.c.demarrer(tete);
	await vider();
	m.avancer(3000);
	await p;
}

describe("contrôleur du micro", () => {
	test("micro refusé : message exact, rien traité, repos", async () => {
		const m = monter();
		const c2 = creerControleurMicro<number>(
			{ ...({} as DepsMicro<number>), obtenirMicro: async () => Promise.reject(new Error("x")), projetCourant: () => "p1", maintenant: () => 0, traiter: m.traiter, nouvelEnregistreur: () => null as never, ouvrirNiveau: () => () => {} },
			m.magasin,
		);
		await c2.demarrer(0);
		expect(m.magasin.getState().erreur).toBe(MESSAGE_MICRO_REFUSE);
		expect(m.magasin.getState().phase).toBe("repos");
		expect(m.traiter).not.toHaveBeenCalled();
	});

	test("la session vit hors des composants : elle continue sans aucun abonné et pose à la tête du clic", async () => {
		const m = monter();
		await jusquEnregistre(m, 42);
		expect(m.magasin.getState().phase).toBe("enregistre");
		// aucun composant : on laisse du temps passer, la prise continue
		m.avancer(5000);
		expect(m.magasin.getState().phase).toBe("enregistre");
		expect(m.magasin.getState().ecoule).toBe(5);
		m.c.arreter();
		await vider();
		expect(m.traiter).toHaveBeenCalledTimes(1);
		expect(m.traiter.mock.calls[0][2]).toBe(42);
		expect(m.magasin.getState().phase).toBe("repos");
		expect(m.magasin.getState().info).toBe("Voix posée à la tête de lecture.");
		expect(m.pistes.every((p) => p.stop.mock.calls.length === 1)).toBe(true);
	});

	test("plafond de 10 min : arrêt automatique, prise posée normalement", async () => {
		const m = monter();
		await jusquEnregistre(m);
		m.avancer((DUREE_MAX - 1) * 1000);
		expect(m.magasin.getState().phase).toBe("enregistre");
		m.avancer(1000);
		await vider();
		expect(m.traiter).toHaveBeenCalledTimes(1);
		expect(m.magasin.getState().phase).toBe("repos");
		expect(m.magasin.getState().info).toBe(`${MESSAGE_DUREE_MAX} Voix posée à la tête de lecture.`);
		expect(MESSAGE_DUREE_MAX).toBe("Enregistrement arrêté à 10 min.");
	});

	test("Annuler pendant le décompte : pas de promesse pendante, micro lâché, rien traité", async () => {
		const m = monter();
		const p = m.c.demarrer(1);
		await vider();
		expect(m.magasin.getState().phase).toBe("decompte");
		m.c.annuler();
		await p; // se résout sans avancer le temps
		expect(m.magasin.getState().phase).toBe("repos");
		expect(m.pistes.every((x) => x.stop.mock.calls.length === 1)).toBe(true);
		expect(m.traiter).not.toHaveBeenCalled();
	});

	test("Annuler pendant l'enregistrement : rien traité, micro lâché", async () => {
		const m = monter();
		await jusquEnregistre(m);
		m.c.annuler();
		await vider();
		expect(m.traiter).not.toHaveBeenCalled();
		expect(m.magasin.getState().phase).toBe("repos");
		expect(m.pistes.every((x) => x.stop.mock.calls.length === 1)).toBe(true);
	});

	test("changement de montage pendant la prise : annulée avec son message", async () => {
		const m = monter();
		await jusquEnregistre(m);
		m.changerProjet("p2");
		m.avancer(250);
		await vider();
		expect(m.magasin.getState().phase).toBe("repos");
		expect(m.magasin.getState().info).toBe(MESSAGE_MONTAGE_CHANGE);
		expect(m.traiter).not.toHaveBeenCalled();
		expect(m.pistes.every((x) => x.stop.mock.calls.length === 1)).toBe(true);
	});

	test("garde « Quitter la page ? » gardée pendant l'envoi, retirée après", async () => {
		const ecouteurs = new Set<unknown>();
		const fenetre = globalThis as unknown as { window?: unknown };
		const avant = fenetre.window;
		fenetre.window = {
			addEventListener: (t: string, f: unknown) => t === "beforeunload" && ecouteurs.add(f),
			removeEventListener: (t: string, f: unknown) => t === "beforeunload" && ecouteurs.delete(f),
		};
		try {
			let finir = (_: string) => {};
			const m = monter(undefined, { traiter: () => new Promise<string>((r) => (finir = r)) });
			await jusquEnregistre(m);
			expect(ecouteurs.size).toBe(1);
			m.c.arreter();
			await vider();
			expect(m.magasin.getState().phase).toBe("envoi");
			// micro lâché, mais quitter la page perdrait la prise : la garde reste
			expect(m.pistes.every((x) => x.stop.mock.calls.length === 1)).toBe(true);
			expect(ecouteurs.size).toBe(1);
			finir("Voix posée à la tête de lecture.");
			await vider();
			expect(m.magasin.getState().phase).toBe("repos");
			expect(ecouteurs.size).toBe(0);
		} finally {
			fenetre.window = avant;
		}
	});

	test("micro perdu au démarrage (rec.start lève) : message en français, micro lâché, bouton utilisable", async () => {
		const casse = new FauxEnregistreur();
		casse.start = () => {
			throw new DOMException("The MediaRecorder cannot start", "NotSupportedError");
		};
		const m = monter(undefined, { enregistreur: casse });
		await jusquEnregistre(m);
		const e = m.magasin.getState();
		expect(e.phase).toBe("repos");
		expect(e.erreur).toBe(MESSAGE_MICRO_PERDU);
		expect(e.erreur).not.toMatch(/MediaRecorder|cannot/);
		expect(m.pistes.every((x) => x.stop.mock.calls.length === 1)).toBe(true);
		expect(m.traiter).not.toHaveBeenCalled();
		// le bouton marche à nouveau : une nouvelle prise démarre
		casse.start = FauxEnregistreur.prototype.start;
		await jusquEnregistre(m);
		expect(m.magasin.getState().phase).toBe("enregistre");
	});
});
