/**
 * Figer l'image : l'image affichée à la tête de lecture devient une image fixe de 3 s,
 * insérée en scindant le clip (comme Videoleap).
 *
 * 1. L'image est rendue depuis la source du clip, à la taille de la source (pas l'aperçu
 *    réduit), au même temps source que le rendu de l'aperçu.
 * 2. Elle passe par l'import natif d'OpenCut (`processMediaAssets`, puis
 *    AddMediaAssetCommand) : rangée avec le projet comme tout média.
 * 3. Un seul lot (BatchCommand) : ajout du média, scission d'OpenCut à la tête, puis
 *    décalage de la suite et pose de l'image (InsererImageFigeeCommand). Un Ctrl+Z défait tout.
 */
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";
import { toast } from "sonner";
import { BatchCommand } from "@/commands";
import { AddMediaAssetCommand } from "@/commands/media";
import { SplitElementsCommand } from "@/commands/timeline";
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import { findTrackInSceneTracks, type VideoElement } from "@/timeline";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import { InsererImageFigeeCommand } from "./commande";
import { DUREE_FIGE_SECONDES, nomImageFigee, paramsImageFigee, tempsSourceSecondes } from "./logique";

/** Image de la source à `secondes`, à sa taille d'affichage (rotation comprise), en PNG. */
export async function imageDeLaSource(file: File, secondes: number): Promise<Blob> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const piste = await input.getPrimaryVideoTrack();
		if (!piste) throw new Error("Aucune piste vidéo dans la source");
		const sink = new CanvasSink(piste);
		// Même tolérance que le cache vidéo de l'aperçu (1 ms) sur les horodatages arrondis.
		const image =
			(await sink.getCanvas(secondes + 1e-3)) ?? (await sink.getCanvas(await piste.getFirstTimestamp()));
		if (!image) throw new Error("Image introuvable dans la source");
		const toile = image.canvas;
		if ("convertToBlob" in toile) return await toile.convertToBlob({ type: "image/png" });
		return await new Promise<Blob>((ok, ko) =>
			(toile as HTMLCanvasElement).toBlob((b) => (b ? ok(b) : ko(new Error("Image vide"))), "image/png"),
		);
	} finally {
		input.dispose();
	}
}

let enCours = false;

/** Fige l'image du clip `elementId` à la tête de lecture. Rend l'identifiant de l'image posée. */
export async function figerImage(
	editor: EditorCore,
	cible: { trackId: string; elementId: string },
): Promise<string | null> {
	if (enCours) return null;
	enCours = true;
	try {
		if (editor.playback.getIsPlaying()) editor.playback.pause();
		const tempsCoupe = editor.playback.getCurrentTime();
		const trouver = () =>
			findTrackInSceneTracks({ tracks: editor.scenes.getActiveScene().tracks, trackId: cible.trackId })?.elements.find(
				(el) => el.id === cible.elementId,
			);
		const clip = trouver();
		if (!clip || clip.type !== "video") return null;
		const secondes = tempsSourceSecondes(clip, tempsCoupe, TICKS_PER_SECOND);
		if (secondes === null || tempsCoupe <= clip.startTime) {
			toast.error("Placez la tête de lecture dans le clip");
			return null;
		}
		const media = editor.media.getAssets().find((a) => a.id === clip.mediaId);
		if (!media?.file) {
			toast.error("Source du clip introuvable");
			return null;
		}

		const png = await imageDeLaSource(media.file, secondes);
		const fichier = new File([png], nomImageFigee(media.name || clip.name, secondes), { type: "image/png" });
		const [asset] = await processMediaAssets({ files: [fichier] });
		if (!asset) return null;

		// Pendant l'attente, le clip a pu changer : on revérifie avant d'écrire.
		const actuel = trouver() as VideoElement | undefined;
		const projet = editor.project.getActiveOrNull();
		if (!actuel || !projet || tempsCoupe <= actuel.startTime || tempsCoupe >= actuel.startTime + actuel.duration) {
			toast.error("Le clip a changé pendant la prise de l'image");
			return null;
		}

		const ajout = new AddMediaAssetCommand({ projectId: projet.metadata.id, asset });
		const duree = mediaTimeFromSeconds({ seconds: DUREE_FIGE_SECONDES });
		const image = buildElementFromMedia({
			mediaId: ajout.getAssetId(),
			mediaType: "image",
			name: asset.name,
			duration: duree,
			startTime: tempsCoupe as MediaTime,
		});
		// Même apparence que le clip : cadrage, opacité, fusion, filtre, Ajuster, effets, masques.
		image.params = paramsImageFigee(image.params, actuel.params) as typeof image.params;
		if (actuel.effects?.length) Object.assign(image, { effects: structuredClone(actuel.effects) });
		if (actuel.masks?.length) Object.assign(image, { masks: structuredClone(actuel.masks) });
		const inserer = new InsererImageFigeeCommand({ trackId: cible.trackId, tempsCoupe, duree, image });
		editor.command.execute({
			command: new BatchCommand([
				ajout,
				new SplitElementsCommand({ elements: [cible], splitTime: tempsCoupe }),
				inserer,
			]),
		});
		return inserer.getImageId();
	} catch (erreur) {
		console.error("Figer :", erreur);
		toast.error("Impossible de figer l'image", {
			description: erreur instanceof Error ? erreur.message : undefined,
		});
		return null;
	} finally {
		enCours = false;
	}
}
