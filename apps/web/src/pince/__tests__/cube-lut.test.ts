import { describe, it, expect } from "bun:test";
import { parseCubeFile, positionHald } from "@/pince/luts/cube-parser";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Genere un .cube identite de taille N (N^3 lignes r g b). */
function cubeIdentite(N: number): string {
	const lines: string[] = [
		"# LUT identite test",
		`LUT_3D_SIZE ${N}`,
		"",
	];
	for (let b = 0; b < N; b++) {
		for (let g = 0; g < N; g++) {
			for (let r = 0; r < N; r++) {
				const denom = N - 1;
				lines.push(
					`${r / denom} ${g / denom} ${b / denom}`,
				);
			}
		}
	}
	return lines.join("\n");
}

// ---------------------------------------------------------------------------
// parseCubeFile
// ---------------------------------------------------------------------------

describe("parseCubeFile", () => {
	it("parse une LUT identite N=2 (8 triplets)", () => {
		const texte = cubeIdentite(2);
		const resultat = parseCubeFile(texte);
		expect(resultat.size).toBe(2);
		expect(resultat.values.length).toBe(2 * 2 * 2 * 3); // 24
	});

	it("premiere ligne (r=0,g=0,b=0) = 0,0,0", () => {
		const texte = cubeIdentite(2);
		const resultat = parseCubeFile(texte);
		// index 0 dans values = premier triplet
		expect(resultat.values[0]).toBeCloseTo(0, 5);
		expect(resultat.values[1]).toBeCloseTo(0, 5);
		expect(resultat.values[2]).toBeCloseTo(0, 5);
	});

	it("derniere ligne (r=1,g=1,b=1 pour N=2) = 1,1,1", () => {
		const texte = cubeIdentite(2);
		const resultat = parseCubeFile(texte);
		// dernier triplet : index (8-1)*3 = 21
		expect(resultat.values[21]).toBeCloseTo(1, 5);
		expect(resultat.values[22]).toBeCloseTo(1, 5);
		expect(resultat.values[23]).toBeCloseTo(1, 5);
	});

	it("leve une erreur si LUT_3D_SIZE absent", () => {
		const texte = "# pas de taille\n0.0 0.0 0.0\n1.0 1.0 1.0\n";
		expect(() => parseCubeFile(texte)).toThrow(/LUT_3D_SIZE/);
	});

	it("leve une erreur si nombre de valeurs incoherent", () => {
		// Annonce N=2 (attend 24 valeurs) mais ne donne que 2 triplets (6 valeurs)
		const texte = "LUT_3D_SIZE 2\n0.0 0.0 0.0\n1.0 1.0 1.0\n";
		expect(() => parseCubeFile(texte)).toThrow();
	});

	it("parse une LUT identite N=3 (27 triplets)", () => {
		const texte = cubeIdentite(3);
		const resultat = parseCubeFile(texte);
		expect(resultat.size).toBe(3);
		expect(resultat.values.length).toBe(3 * 3 * 3 * 3); // 81
	});

	it("ignore DOMAIN_MIN et DOMAIN_MAX (N=2, 8 triplets)", () => {
		const lines: string[] = [
			"# LUT avec bornes de domaine",
			"LUT_3D_SIZE 2",
			"DOMAIN_MIN 0 0 0",
			"DOMAIN_MAX 1 1 1",
		];
		for (let b = 0; b < 2; b++) {
			for (let g = 0; g < 2; g++) {
				for (let r = 0; r < 2; r++) {
					lines.push(`${r} ${g} ${b}`);
				}
			}
		}
		const texte = lines.join("\n");
		const resultat = parseCubeFile(texte);
		expect(resultat.size).toBe(2);
		expect(resultat.values.length).toBe(24);
	});

	it("leve une erreur si LUT_1D_SIZE present", () => {
		const texte = "LUT_1D_SIZE 32\n0.0 0.0 0.0\n1.0 1.0 1.0\n";
		expect(() => parseCubeFile(texte)).toThrow(/LUT 1D non supportee/);
	});
});

// ---------------------------------------------------------------------------
// positionHald
// ---------------------------------------------------------------------------

describe("positionHald", () => {
	it("(r=0,g=0,b=0) -> x=0, y=0", () => {
		expect(positionHald(2, 0, 0, 0)).toEqual({ x: 0, y: 0 });
	});

	it("(r=1,g=0,b=0) -> x=1, y=0", () => {
		expect(positionHald(2, 1, 0, 0)).toEqual({ x: 1, y: 0 });
	});

	it("(r=0,g=1,b=0) -> x=0, y=1", () => {
		expect(positionHald(2, 0, 1, 0)).toEqual({ x: 0, y: 1 });
	});

	it("(r=0,g=0,b=1) -> x=2, y=0 (tuile bleu=1 commence col 2)", () => {
		expect(positionHald(2, 0, 0, 1)).toEqual({ x: 2, y: 0 });
	});

	it("(r=1,g=1,b=1) -> x=3, y=1", () => {
		expect(positionHald(2, 1, 1, 1)).toEqual({ x: 3, y: 1 });
	});
});
