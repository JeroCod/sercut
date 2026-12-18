/**
 * Commande pince : après la scission d'OpenCut, décale la suite de la piste et pose l'image
 * fixe dans le trou. Elle vient en dernier dans le lot (BatchCommand) de Figer :
 * AddMediaAssetCommand, SplitElementsCommand, puis celle-ci ; un seul Ctrl+Z défait le tout.
 */
import { Command, type CommandResult } from "@/commands/base-command";
import { EditorCore } from "@/core";
import type { CreateTimelineElement, SceneTracks, TimelineElement, TimelineTrack } from "@/timeline";
import { generateUUID } from "@/utils/id";
import { insererFige } from "./logique";

function memePiste<T extends TimelineTrack>(track: T, trackId: string, f: (els: TimelineElement[]) => TimelineElement[]): T {
	return track.id === trackId ? ({ ...track, elements: f(track.elements) } as T) : track;
}

export class InsererImageFigeeCommand extends Command {
	private readonly imageId = generateUUID();
	private savedState: SceneTracks | null = null;

	constructor(
		private readonly params: {
			trackId: string;
			tempsCoupe: number;
			duree: number;
			/** L'image fixe, sans identifiant (même forme qu'un élément construit par OpenCut). */
			image: CreateTimelineElement;
		},
	) {
		super();
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		const tracks = editor.scenes.getActiveScene().tracks;
		this.savedState = tracks;
		const { trackId, tempsCoupe, duree } = this.params;
		const image = {
			...this.params.image,
			id: this.imageId,
			startTime: tempsCoupe,
			duration: duree,
			trimStart: 0,
			trimEnd: 0,
		} as TimelineElement;
		const f = (els: TimelineElement[]) => insererFige(els, tempsCoupe, duree, image);
		editor.timeline.updateTracks({
			overlay: tracks.overlay.map((t) => memePiste(t, trackId, f)),
			main: memePiste(tracks.main, trackId, f),
			audio: tracks.audio.map((t) => memePiste(t, trackId, f)),
		});
		return {
			selection: {
				selectedElements: [{ trackId, elementId: this.imageId }],
				selectedKeyframes: [],
				keyframeSelectionAnchor: null,
				selectedMaskPoints: null,
			},
		};
	}

	undo(): void {
		if (this.savedState) EditorCore.getInstance().timeline.updateTracks(this.savedState);
	}

	getImageId(): string {
		return this.imageId;
	}
}
