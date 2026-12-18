/**
 * Inverser un clip : logique pure (sans wasm ni éditeur), testée par bun.
 *
 * La version inversée d'une source se lit en miroir : le temps t de l'original est le temps
 * V − t de l'inversé, V étant la durée de l'image (l'inversé n'a que la durée de l'image ; un
 * original dont le son déborde est un peu plus long). La partie visible du clip
 * [trimStart, sourceDuration − trimEnd] devient donc, quand les deux durées sont égales,
 * [trimEnd, sourceDuration − trimStart] : les deux coupes s'échangent. La vitesse et la durée
 * du clip sont gardées.
 */

/** Clé de `element.params` : média du projet qui forme un couple avec celui du clip
 * (l'original d'un clip inversé, l'inversé d'un original). Réinverser n'appelle pas le studio. */
export const CLE_COUPLE = "pinceInverseCouple";

/** Clé de `element.params` : bornes du clip avant l'inversion (JSON), pour un retour exact. */
export const CLE_AVANT = "pinceInverseAvant";

/** Ce qu'il faut d'un clip (temps en ticks). */
export interface ClipInversable {
	trimStart: number;
	trimEnd: number;
	duration: number;
	sourceDuration?: number;
	retime?: { rate: number };
}

export interface BornesInversees {
	trimStart: number;
	trimEnd: number;
	sourceDuration: number;
	duration: number;
}

/** Même borne que `clampRetimeRate` d'OpenCut (0,01× à 5×, 1× si invalide). */
function vitesse(retime?: { rate: number }): number {
	const r = retime?.rate ?? 1;
	if (!Number.isFinite(r) || r <= 0) return 1;
	return Math.min(Math.max(r, 0.01), 5);
}

/** Durée de la source du clip (ticks) : `sourceDuration`, sinon déduite des coupes et de la vitesse. */
export function dureeSource(clip: ClipInversable): number {
	if (typeof clip.sourceDuration === "number" && clip.sourceDuration > 0) return clip.sourceDuration;
	return clip.trimStart + clip.trimEnd + clip.duration * vitesse(clip.retime);
}

/**
 * Bornes du clip une fois sa source remplacée par sa version inversée, de durée
 * `dureeNouvelle` (ticks). Entiers (MediaTime). La longueur visible est gardée (la suite de la
 * piste ne bouge pas) tant qu'elle tient dans la nouvelle source : le miroir est alors calé au
 * plus près ; une partie visible qui débordait sur le son seul (après la dernière image) décale
 * le miroir de ce débordement. Plus longue que la nouvelle source : toute la source, durée
 * recalculée avec la vitesse. Null si la nouvelle source est vide.
 */
export function bornesInversees(clip: ClipInversable, dureeNouvelle: number): BornesInversees | null {
	const s = dureeSource(clip);
	const s2 = Math.round(dureeNouvelle);
	const a = clip.trimStart;
	const b = s - clip.trimEnd;
	const longueur = Math.round(b - a);
	if (!(s2 > 0) || !(longueur > 0)) return null;
	if (longueur >= s2) {
		return {
			trimStart: 0,
			trimEnd: 0,
			sourceDuration: s2,
			duration: longueur === s2 ? clip.duration : Math.round(s2 / vitesse(clip.retime)),
		};
	}
	// Durée commune de l'image : la plus courte des deux sources ; miroir t -> v - t.
	const v = Math.min(s, s2);
	const debut = Math.min(Math.max(0, Math.round(v - b)), s2 - longueur);
	return { trimStart: debut, trimEnd: s2 - debut - longueur, sourceDuration: s2, duration: clip.duration };
}

/** Bornes d'un clip, à noter dans `CLE_AVANT` avant de l'inverser. */
export function noterBornes(clip: ClipInversable): string {
	return JSON.stringify({
		trimStart: clip.trimStart,
		trimEnd: clip.trimEnd,
		sourceDuration: dureeSource(clip),
		duration: clip.duration,
	});
}

function lireBornes(brut: unknown): BornesInversees | null {
	if (typeof brut !== "string") return null;
	try {
		const b = JSON.parse(brut);
		const ok = ["trimStart", "trimEnd", "sourceDuration", "duration"].every(
			(k) => typeof b?.[k] === "number" && Number.isFinite(b[k]) && b[k] >= 0,
		);
		return ok ? { trimStart: b.trimStart, trimEnd: b.trimEnd, sourceDuration: b.sourceDuration, duration: b.duration } : null;
	} catch {
		return null;
	}
}

/**
 * Bornes pour le retour vers l'autre média du couple : celles d'avant l'inversion (`avant`,
 * JSON de `noterBornes`) si le clip n'a pas été retouché depuis (ses bornes sont toujours
 * celles qu'on en avait tirées) et si la source a la même durée ; sinon `bornesInversees`.
 * L'aller-retour rend ainsi exactement le clip d'origine.
 */
export function bornesRetour(clip: ClipInversable, avant: unknown, dureeNouvelle: number): BornesInversees | null {
	const b = lireBornes(avant);
	if (b && Math.abs(b.sourceDuration - Math.round(dureeNouvelle)) <= 1) {
		const tirees = bornesInversees(b, dureeSource(clip));
		if (
			tirees &&
			tirees.trimStart === clip.trimStart &&
			tirees.trimEnd === clip.trimEnd &&
			tirees.duration === clip.duration
		) {
			return b;
		}
	}
	return bornesInversees(clip, dureeNouvelle);
}

/** Nom du média inversé dans le projet. */
export function nomInverse(nom: string): string {
	const base = (nom || "video").replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/ \(inversé\)$/, "");
	return `${base} (inversé).mp4`;
}

/** Média du projet relié au média pince `mediaPince` dans la table `pinceMedias`, s'il est encore là. */
export function mediaDuProjet(
	table: Record<string, { media: number }>,
	mediaPince: number,
	presents: ReadonlySet<string>,
): string | null {
	for (const [id, lien] of Object.entries(table)) {
		if (lien.media === mediaPince && presents.has(id)) return id;
	}
	return null;
}
