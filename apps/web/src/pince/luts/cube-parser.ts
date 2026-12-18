/**
 * Parseur de fichiers .cube (Adobe/DaVinci LUT 3D).
 * Produit un layout HALD 2D compatible avec genererLut() dans lut.ts.
 *
 * Convention HALD (identique a lut.ts) :
 *   - Image largeur = size*size, hauteur = size.
 *   - Tuile b (bleu fixe) occupe les colonnes [b*size, b*size + size).
 *   - Dans la tuile : x = rouge, y = vert.
 *   - Pixel (b*size + r, g) = couleur de l'entree (r, g, b).
 */

// ---------------------------------------------------------------------------
// parseCubeFile
// ---------------------------------------------------------------------------

export interface CubeParse {
	/** Dimension N de la LUT (N niveaux par canal). */
	size: number;
	/**
	 * Triplets RGB aplatis, ordre du fichier .cube :
	 * r varie le plus vite, puis g, puis b.
	 * index = ((b*N + g)*N + r) * 3
	 */
	values: Float32Array;
}

/**
 * Parse le contenu texte d'un fichier .cube et retourne la taille et les
 * valeurs brutes.
 *
 * @throws Error si LUT_3D_SIZE est absent ou si le nombre de valeurs ne
 *   correspond pas a size^3.
 */
export function parseCubeFile(text: string): CubeParse {
	let size: number | null = null;
	const triplets: number[] = [];

	for (const ligne of text.split(/\r?\n/)) {
		const trim = ligne.trim();

		// Commentaires et lignes vides
		if (trim === "" || trim.startsWith("#")) {
			continue;
		}

		// LUT 1D non supportee
		if (trim.startsWith("LUT_1D_SIZE")) {
			throw new Error(
				"cube-parser : LUT 1D non supportee (seules les LUT 3D .cube sont prises en charge)",
			);
		}

		// Directive LUT_3D_SIZE
		if (trim.startsWith("LUT_3D_SIZE")) {
			const parties = trim.split(/\s+/);
			const valeur = Number.parseInt(parties[1] ?? "", 10);
			if (!Number.isFinite(valeur) || valeur < 2) {
				throw new Error(
					`cube-parser : valeur LUT_3D_SIZE invalide (${parties[1] ?? "?"})`,
				);
			}
			size = valeur;
			continue;
		}

		// Autres directives connues (DOMAIN_MIN, DOMAIN_MAX, TITLE, LUT_1D_SIZE...) : ignorer
		if (/^[A-Z_]+/.test(trim) && !/^[0-9.\-+e]/.test(trim)) {
			continue;
		}

		// Ligne de donnees : 3 flottants
		const parties = trim.split(/\s+/);
		if (parties.length < 3) {
			continue; // ligne malformee, on l'ignore
		}
		const r = Number.parseFloat(parties[0]);
		const g = Number.parseFloat(parties[1]);
		const b = Number.parseFloat(parties[2]);
		if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
			continue;
		}
		triplets.push(r, g, b);
	}

	if (size === null) {
		throw new Error(
			"cube-parser : directive LUT_3D_SIZE absente du fichier .cube",
		);
	}

	const attendu = size * size * size * 3;
	if (triplets.length !== attendu) {
		throw new Error(
			`cube-parser : nombre de valeurs incoherent - attendu ${attendu} (${size}^3 * 3), obtenu ${triplets.length}`,
		);
	}

	return { size, values: new Float32Array(triplets) };
}

// ---------------------------------------------------------------------------
// positionHald
// ---------------------------------------------------------------------------

/**
 * Retourne la position (x, y) du pixel dans l'image HALD pour un triplet
 * d'indices (r, g, b) dans [0, size).
 *
 * Layout :
 *   x = b * size + r
 *   y = g
 *
 * Fonction pure, testable sans canvas.
 */
export function positionHald(
	size: number,
	r: number,
	g: number,
	b: number,
): { x: number; y: number } {
	return { x: b * size + r, y: g };
}

// ---------------------------------------------------------------------------
// cubeToHaldCanvas
// ---------------------------------------------------------------------------

/**
 * Convertit une LUT .cube parsee en OffscreenCanvas HALD 2D.
 *
 * Dimensions : largeur = size*size, hauteur = size.
 * Chaque pixel (b*size + r, g) recoit la couleur de l'entree (r, g, b).
 */
export function cubeToHaldCanvas(parsed: CubeParse): OffscreenCanvas {
	const { size, values } = parsed;
	const largeur = size * size;
	const hauteur = size;

	const canvas = new OffscreenCanvas(largeur, hauteur);
	const ctx = canvas.getContext("2d");
	if (!ctx) {
		throw new Error("cubeToHaldCanvas : contexte 2d indisponible");
	}

	const image = ctx.createImageData(largeur, hauteur);
	const donnees = image.data;

	for (let b = 0; b < size; b++) {
		for (let g = 0; g < size; g++) {
			for (let r = 0; r < size; r++) {
				// Index dans le tableau de valeurs (ordre cube : r rapide)
				const indexCube = ((b * size + g) * size + r) * 3;
				const rv = values[indexCube];
				const gv = values[indexCube + 1];
				const bv = values[indexCube + 2];

				// Position dans l'image HALD
				const { x, y } = positionHald(size, r, g, b);
				const indexImg = (y * largeur + x) * 4;

				donnees[indexImg] = Math.round(clamp01(rv) * 255);
				donnees[indexImg + 1] = Math.round(clamp01(gv) * 255);
				donnees[indexImg + 2] = Math.round(clamp01(bv) * 255);
				donnees[indexImg + 3] = 255;
			}
		}
	}

	ctx.putImageData(image, 0, 0);
	return canvas;
}

function clamp01(v: number): number {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}
