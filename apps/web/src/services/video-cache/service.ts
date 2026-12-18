import {
	Input,
	ALL_FORMATS,
	BlobSource,
	CanvasSink,
	type WrappedCanvas,
} from "mediabunny";
import { marquerRevision } from "@/pince/optimisation/revisions";
import { coteDecodage } from "@/pince/optimisation/apercu";
import { type Usage, cleDecodeur, coteDeCle, mediaDeCle, voiesAFermer } from "@/pince/optimisation/voies";

/** Écart toléré sur les horodatages (arrondis des conversions), bien sous une image. */
const EPSILON = 1e-3;

interface VideoSinkData {
	input: Input;
	sink: CanvasSink;
	iterator: AsyncGenerator<WrappedCanvas, void, unknown> | null;
	currentFrame: WrappedCanvas | null;
	nextFrame: WrappedCanvas | null;
	lastTime: number;
	/** pince : le décodeur a rendu sa dernière image (plus rien après l'image courante). */
	fini: boolean;
	prefetching: boolean;
	prefetchPromise: Promise<void> | null;
}

export class VideoCache {
	private sinks = new Map<string, VideoSinkData>();
	private initPromises = new Map<string, Promise<void>>();
	private frameChain = new Map<string, Promise<unknown>>();
	private seekGenerations = new Map<string, number>();

	/** pince : dernier service de chaque décodeur (voies les moins servies fermées). */
	private usages = new Map<string, Usage>();
	private compteurUsages = 0;
	/** pince : numéro de l'image en cours de rendu (plafond souple des voies). */
	private image = 0;

	/** pince : un rendu commence (`CanvasRenderer.render`). */
	debutImage(): void {
		this.image += 1;
	}

	async getFrameAt({
		mediaId,
		file,
		time,
		voie,
	}: {
		mediaId: string;
		file: File;
		time: number;
		/** pince : fil de lecture à part (`pince/optimisation/voies.ts`). */
		voie?: string;
	}): Promise<WrappedCanvas | null> {
		// pince : une vidéo a un décodeur par taille (aperçu allégé, ou pleine taille pour
		// l'export) et par voie ; la clé porte les deux.
		const cote = coteDecodage();
		const cle = cleDecodeur(mediaId, cote, voie);
		this.usages.set(cle, { image: this.image, ordre: ++this.compteurUsages });
		await this.ensureSink({ mediaId: cle, file, cote });
		for (const vieille of voiesAFermer(this.usages, this.image)) {
			if (vieille !== cle) this.fermer(vieille);
		}

		const sinkData = this.sinks.get(cle);
		if (!sinkData) return null;

		const generation = (this.seekGenerations.get(cle) ?? 0) + 1;
		this.seekGenerations.set(cle, generation);

		const previous = this.frameChain.get(cle) ?? Promise.resolve();
		const current = previous.then(() => {
			// pince : une demande dépassée ne reçoit l'image courante que si elle est la sienne
			// (sinon un clip recevait l'image d'un autre clip de la même vidéo).
			if (
				this.seekGenerations.get(cle) !== generation &&
				sinkData.currentFrame &&
				this.isFrameValid({ frame: sinkData.currentFrame, time })
			) {
				return sinkData.currentFrame;
			}
			return this.resolveFrame({ sinkData, time });
		});
		this.frameChain.set(
			cle,
			current.catch(() => {}),
		);
		return current;
	}

	private async resolveFrame({
		sinkData,
		time,
	}: {
		sinkData: VideoSinkData;
		time: number;
	}): Promise<WrappedCanvas | null> {
		if (sinkData.nextFrame && sinkData.nextFrame.timestamp <= time + EPSILON) {
			sinkData.currentFrame = sinkData.nextFrame;
			// pince : sans cette mise à jour, après 2 s de lecture le moindre retard d'une image
			// relançait une recherche complète dans la vidéo (saccade).
			sinkData.lastTime = sinkData.currentFrame.timestamp;
			sinkData.nextFrame = null;
			this.startPrefetch({ sinkData });
		}

		if (
			sinkData.currentFrame &&
			this.isFrameValid({ frame: sinkData.currentFrame, time })
		) {
			if (!sinkData.nextFrame && !sinkData.prefetching) {
				this.startPrefetch({ sinkData });
			}
			return sinkData.currentFrame;
		}

		// pince : au-delà de la dernière image (clip un peu plus long que la vidéo), on garde
		// celle-ci au lieu de rechercher depuis l'image clé à chaque image.
		if (
			sinkData.fini &&
			!sinkData.nextFrame &&
			sinkData.currentFrame &&
			time >= sinkData.currentFrame.timestamp - EPSILON
		) {
			return sinkData.currentFrame;
		}

		if (
			sinkData.iterator &&
			sinkData.currentFrame &&
			time >= sinkData.lastTime &&
			time < sinkData.lastTime + 2.0
		) {
			const frame = await this.iterateToTime({ sinkData, targetTime: time });
			if (frame) {
				if (!sinkData.nextFrame && !sinkData.prefetching) {
					this.startPrefetch({ sinkData });
				}
				return frame;
			}
		}

		const frame = await this.seekToTime({ sinkData, time });
		if (frame && !sinkData.nextFrame && !sinkData.prefetching) {
			this.startPrefetch({ sinkData });
		}
		return frame;
	}

	private isFrameValid({
		frame,
		time,
	}: {
		frame: WrappedCanvas;
		time: number;
	}): boolean {
		// pince : même tolérance qu'à la promotion, sinon une image prise de justesse (arrondi)
		// était jugée invalide et le cache décodait 1 s de vidéo avant de rechercher.
		return (
			time >= frame.timestamp - EPSILON && time < frame.timestamp + frame.duration
		);
	}
	private async iterateToTime({
		sinkData,
		targetTime,
	}: {
		sinkData: VideoSinkData;
		targetTime: number;
	}): Promise<WrappedCanvas | null> {
		if (!sinkData.iterator) return null;

		try {
			while (true) {
				// Wait for any pending prefetch to finish before touching iterator
				if (sinkData.prefetching && sinkData.prefetchPromise) {
					await sinkData.prefetchPromise;
				}

				// pince : une image suivante encore dans le futur n'est pas consommée (l'ancienne
				// tolérance de 50 ms, plus d'une image, la prenait puis décodait jusqu'à 1 s de
				// vidéo avant une recherche complète) : l'image courante reste la bonne.
				let suivante = sinkData.nextFrame;
				sinkData.nextFrame = null;
				if (!suivante) {
					const { value: frame, done } = await this.suivante(sinkData);
					if (done || !frame) {
						sinkData.fini = true;
						const derniere = sinkData.currentFrame;
						if (derniere && derniere.timestamp <= targetTime + EPSILON) return derniere;
						break;
					}
					suivante = frame;
				}
				const courante = sinkData.currentFrame;
				if (
					suivante.timestamp > targetTime + EPSILON &&
					courante &&
					courante.timestamp <= targetTime + EPSILON
				) {
					sinkData.nextFrame = suivante;
					return courante;
				}
				sinkData.currentFrame = suivante;

				const frame = sinkData.currentFrame;
				if (!frame) break;

				sinkData.lastTime = frame.timestamp;

				if (this.isFrameValid({ frame, time: targetTime })) {
					return frame;
				}

				if (frame.timestamp > targetTime + 1.0) break;
			}
		} catch (error) {
			console.warn("Iterator failed, will restart:", error);
			sinkData.iterator = null;
		}

		return null;
	}
	private async seekToTime({
		sinkData,
		time,
	}: {
		sinkData: VideoSinkData;
		time: number;
	}): Promise<WrappedCanvas | null> {
		try {
			if (sinkData.prefetching && sinkData.prefetchPromise) {
				await sinkData.prefetchPromise;
			}

			if (sinkData.iterator) {
				await sinkData.iterator.return();
				sinkData.iterator = null;
			}

			sinkData.nextFrame = null;
			sinkData.fini = false;
			sinkData.iterator = sinkData.sink.canvases(time);
			sinkData.lastTime = time;

			// Fetch current frame
			const { value: frame } = await this.suivante(sinkData);

			if (frame) {
				sinkData.currentFrame = frame;
				this.startPrefetch({ sinkData });
				return frame;
			}
		} catch (error) {
			console.warn("Failed to seek video:", error);
		}

		return null;
	}

	private startPrefetch({ sinkData }: { sinkData: VideoSinkData }): void {
		if (sinkData.prefetching || !sinkData.iterator || sinkData.nextFrame) {
			return;
		}

		sinkData.prefetching = true;
		sinkData.prefetchPromise = this.prefetchNextFrame({ sinkData });
	}

	private async prefetchNextFrame({
		sinkData,
	}: {
		sinkData: VideoSinkData;
	}): Promise<void> {
		if (!sinkData.iterator) {
			sinkData.prefetching = false;
			sinkData.prefetchPromise = null;
			return;
		}

		try {
			const { value: frame, done } = await this.suivante(sinkData);

			if (done || !frame) {
				sinkData.fini = true;
				sinkData.prefetching = false;
				sinkData.prefetchPromise = null;
				return;
			}

			sinkData.nextFrame = frame;
			sinkData.prefetching = false;
			sinkData.prefetchPromise = null;
		} catch (error) {
			console.warn("Prefetch failed:", error);
			sinkData.prefetching = false;
			sinkData.prefetchPromise = null;
			sinkData.iterator = null;
		}
	}
	/** Image suivante du décodeur, marquée d'une révision neuve (toiles recyclées). */
	private async suivante(
		sinkData: VideoSinkData,
	): Promise<IteratorResult<WrappedCanvas, void>> {
		const r = await (
			sinkData.iterator as AsyncGenerator<WrappedCanvas, void, unknown>
		).next();
		if (!r.done && r.value) marquerRevision(r.value.canvas);
		return r;
	}

	private async ensureSink({
		mediaId,
		file,
		cote = null,
	}: {
		mediaId: string;
		file: File;
		cote?: number | null;
	}): Promise<void> {
		if (this.sinks.has(mediaId)) return;

		if (this.initPromises.has(mediaId)) {
			await this.initPromises.get(mediaId);
			return;
		}

		const initPromise = this.initializeSink({ mediaId, file, cote });
		this.initPromises.set(mediaId, initPromise);

		try {
			await initPromise;
		} finally {
			this.initPromises.delete(mediaId);
		}
	}
	private async initializeSink({
		mediaId,
		file,
		cote,
	}: {
		mediaId: string;
		file: File;
		cote: number | null;
	}): Promise<void> {
		const { input, sink } = await this.ouvrirDecodeur({ mediaId, file, cote });
		// pince : voie fermée pendant l'ouverture (plafond, autre taille, média retiré) : le
		// décodeur n'est pas rangé, il serait hors du compte du plafond. Voie fermée puis
		// redemandée : une autre ouverture a déjà rangé le sien, celui-ci est jeté.
		if (!this.usages.has(mediaId) || this.sinks.has(mediaId)) {
			input.dispose();
			return;
		}
		this.sinks.set(mediaId, {
			input,
			sink,
			iterator: null,
			currentFrame: null,
			nextFrame: null,
			lastTime: -1,
			fini: false,
			prefetching: false,
			prefetchPromise: null,
		});
		// Les autres tailles de la même vidéo ne servent plus (palier changé, export fini),
		// quelle que soit leur voie.
		const media = mediaDeCle(mediaId);
		const taille = coteDeCle(mediaId);
		for (const autre of [...this.sinks.keys()]) {
			if (autre !== mediaId && mediaDeCle(autre) === media && coteDeCle(autre) !== taille) {
				this.fermer(autre);
			}
		}
	}

	/** pince : ouvre le décodeur d'une vidéo, réduit à `cote` pour l'aperçu. */
	private async ouvrirDecodeur({
		mediaId,
		file,
		cote,
	}: {
		mediaId: string;
		file: File;
		cote: number | null;
	}): Promise<{ input: Input; sink: CanvasSink }> {
		const input = new Input({
			source: new BlobSource(file),
			formats: ALL_FORMATS,
		});

		try {
			const videoTrack = await input.getPrimaryVideoTrack();
			if (!videoTrack) {
				throw new Error("Aucune piste vidéo trouvée");
			}

			const canDecode = await videoTrack.canDecode();
			if (!canDecode) {
				throw new Error("Codec vidéo non pris en charge pour le décodage");
			}

			// pince : aperçu allégé, images livrées réduites (un seul côté donné : mediabunny
			// garde les proportions). Pleine taille pour l'export.
			const largeur = videoTrack.displayWidth;
			const hauteur = videoTrack.displayHeight;
			const reduction =
				cote && Math.max(largeur, hauteur) > cote
					? largeur >= hauteur
						? { width: cote }
						: { height: cote }
					: {};
			const sink = new CanvasSink(videoTrack, {
				poolSize: 3,
				fit: "contain",
				...reduction,
			});
			return { input, sink };
		} catch (error) {
			input.dispose();
			console.error(`Failed to initialize video sink for ${mediaId}:`, error);
			throw error;
		}
	}

	clearVideo({ mediaId }: { mediaId: string }): void {
		for (const cle of [...this.sinks.keys(), ...this.initPromises.keys()]) {
			if (cle === mediaId || mediaDeCle(cle) === mediaId) this.fermer(cle);
		}
	}

	private fermer(mediaId: string): void {
		const sinkData = this.sinks.get(mediaId);
		if (sinkData) {
			if (sinkData.iterator) {
				void sinkData.iterator.return();
			}

			sinkData.input.dispose();
			this.sinks.delete(mediaId);
		}

		this.initPromises.delete(mediaId);
		this.frameChain.delete(mediaId);
		this.seekGenerations.delete(mediaId);
		this.usages.delete(mediaId);
	}

	clearAll(): void {
		for (const mediaId of [...this.sinks.keys()]) {
			this.fermer(mediaId);
		}
	}

	getStats() {
		return {
			totalSinks: this.sinks.size,
			activeSinks: Array.from(this.sinks.values()).filter((s) => s.iterator)
				.length,
			cachedFrames: Array.from(this.sinks.values()).filter(
				(s) => s.currentFrame,
			).length,
		};
	}
}

export const videoCache = new VideoCache();
