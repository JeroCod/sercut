import { describe, expect, test } from "bun:test";
import {
	DUREE_FIGE_SECONDES,
	finDePiste,
	insererFige,
	nomImageFigee,
	tempsSourceSecondes,
} from "../figer/logique";
import {
	abonnerApercuForce,
	forcerTempsApercu,
	tempsApercuForce,
	tempsDuBord,
	ticksParImage,
} from "../trim/apercu-bord";

// Échelle arbitraire pour les tests (le vrai TICKS_PER_SECOND vient du wasm d'OpenCut).
const S = 120_000;

describe("Figer : temps source de l'image", () => {
	test("vitesse 1× : début coupé + temps dans le clip", () => {
		const clip = { startTime: 2 * S, duration: 5 * S, trimStart: 1 * S };
		expect(tempsSourceSecondes(clip, 3 * S, S)).toBe(2);
	});
	test("vitesse 2× : la source avance deux fois plus vite", () => {
		const clip = { startTime: 0, duration: 4 * S, trimStart: 0.5 * S, retime: { rate: 2 } };
		expect(tempsSourceSecondes(clip, 1.5 * S, S)).toBe(3.5);
	});
	test("vitesse 0,5×", () => {
		const clip = { startTime: S, duration: 8 * S, trimStart: 0, retime: { rate: 0.5 } };
		expect(tempsSourceSecondes(clip, 5 * S, S)).toBe(2);
	});
	test("vitesse invalide : 1× (comme OpenCut)", () => {
		const clip = { startTime: 0, duration: 4 * S, trimStart: 0, retime: { rate: 0 } };
		expect(tempsSourceSecondes(clip, S, S)).toBe(1);
	});
	test("tête hors du clip : rien", () => {
		const clip = { startTime: S, duration: 2 * S, trimStart: 0 };
		expect(tempsSourceSecondes(clip, 0.5 * S, S)).toBeNull();
		expect(tempsSourceSecondes(clip, 3 * S, S)).toBeNull();
	});
});

describe("Figer : découpage et insertion", () => {
	// Piste après la scission d'OpenCut à 1 s : gauche [0,1), droite [1,4), puis un autre clip [4,6).
	const apresScission = [
		{ id: "g", startTime: 0, duration: S },
		{ id: "d", startTime: S, duration: 3 * S },
		{ id: "x", startTime: 4 * S, duration: 2 * S },
	];
	const duree = DUREE_FIGE_SECONDES * S;
	const image = { id: "img", startTime: S, duration: duree };

	test("vidéo, image 3 s, vidéo : la suite recule de 3 s", () => {
		const r = insererFige(apresScission, S, duree, image);
		expect(r.map((e) => e.id)).toEqual(["g", "img", "d", "x"]);
		expect(r.map((e) => e.startTime / S)).toEqual([0, 1, 4, 7]);
		expect(r[1].duration).toBe(duree);
	});
	test("durée totale + 3 s, aucun chevauchement", () => {
		const r = insererFige(apresScission, S, duree, image);
		expect(finDePiste(r) - finDePiste(apresScission)).toBe(duree);
		for (let i = 1; i < r.length; i++) {
			expect(r[i].startTime).toBeGreaterThanOrEqual(r[i - 1].startTime + r[i - 1].duration);
		}
	});
	test("ce qui précède la coupe ne bouge pas, l'entrée n'est pas modifiée", () => {
		const copie = JSON.stringify(apresScission);
		const r = insererFige(apresScission, S, duree, image);
		expect(r[0]).toBe(apresScission[0]);
		expect(JSON.stringify(apresScission)).toBe(copie);
	});
	test("rien après la coupe : l'image se pose en fin de piste", () => {
		const r = insererFige([{ id: "g", startTime: 0, duration: S }], S, duree, image);
		expect(r.map((e) => e.id)).toEqual(["g", "img"]);
	});
	test("nom du fichier", () => {
		expect(nomImageFigee("plage.mp4", 1.25)).toBe("plage figé 1,25 s.png");
		expect(nomImageFigee("a/b:c", 2)).toBe("a b c figé 2 s.png");
	});
});

describe("Aperçu du bord pendant le trim", () => {
	const tpi = ticksParImage({ numerator: 30, denominator: 1 }, S);
	test("ticks par image", () => {
		expect(tpi).toBe(4000);
		expect(ticksParImage({ numerator: 30000, denominator: 1001 }, S)).toBe(4004);
	});
	test("début : la première image du clip", () => {
		expect(tempsDuBord("left", { startTime: 2 * S, duration: 3 * S }, tpi)).toBe(2 * S);
	});
	test("fin : une image avant la fin", () => {
		expect(tempsDuBord("right", { startTime: 2 * S, duration: 3 * S }, tpi)).toBe(5 * S - tpi);
	});
	test("fin d'un clip plus court qu'une image : son début", () => {
		expect(tempsDuBord("right", { startTime: S, duration: 1000 }, tpi)).toBe(S);
		expect(tempsDuBord("right", { startTime: S, duration: 0 }, tpi)).toBe(S);
	});
	test("vitesse : le bord reste en temps de timeline (le rendu applique la vitesse)", () => {
		// Clip 2× de 2 s : le bord de fin est à 2 s - 1 image, quelle que soit la vitesse.
		expect(tempsDuBord("right", { startTime: 0, duration: 2 * S }, tpi)).toBe(2 * S - tpi);
		// Et l'image source correspondante est bien la dernière de la partie gardée.
		const clip = { startTime: 0, duration: 2 * S, trimStart: 0, retime: { rate: 2 } };
		expect(tempsSourceSecondes(clip, 2 * S - tpi, S)).toBeCloseTo(4 - (2 * tpi) / S, 6);
	});
	test("temps forcé : publié puis effacé, abonnés prévenus", () => {
		let appels = 0;
		const fin = abonnerApercuForce(() => appels++);
		expect(tempsApercuForce()).toBeNull();
		forcerTempsApercu(5 * S);
		forcerTempsApercu(5 * S);
		expect(tempsApercuForce()).toBe(5 * S);
		forcerTempsApercu(null);
		expect(tempsApercuForce()).toBeNull();
		expect(appels).toBe(2);
		fin();
	});
});

describe("Figer : l'image figée garde l'apparence du clip (I4)", () => {
	test("cadrage, filtre et Ajuster recopiés ; transition, animations et inversion non", async () => {
		const { paramsImageFigee } = await import("../figer/logique");
		const image = { opacity: 1, blendMode: "normal", scale: 1 };
		const clip = {
			opacity: 0.7,
			blendMode: "multiply",
			scale: 1.2,
			volume: 0.5,
			pinceFiltre: "noir-blanc",
			pinceFiltreIntensite: 80,
			pinceAjusterTemperature: 60,
			pinceTransition: "fondu-enchaine",
			pinceTransitionDuree: 1,
			pinceAnimEntree: "fondu",
			pinceAnimSortieDuree: 1,
			pinceInverse: 12,
		};
		expect(paramsImageFigee(image, clip)).toEqual({
			opacity: 0.7,
			blendMode: "multiply",
			scale: 1.2,
			pinceFiltre: "noir-blanc",
			pinceFiltreIntensite: 80,
			pinceAjusterTemperature: 60,
		});
	});
});
