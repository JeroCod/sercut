"use client";

/**
 * Voix off au micro : l'affichage de la session tenue par `micro-controleur.ts` (elle survit au
 * repli de la section et au changement d'onglet). « Enregistrer au micro » demande le micro,
 * compte 3-2-1, enregistre ; « Arrêter » décode, passe en mono 48 kHz 16 bits.
 *
 * Mode local (SerCut v0.1) : le WAV encodé est importé directement sans passer par le studio.
 * Mode server : envoi `PUT /api/medias?role=voix`, import depuis le studio (chemin original).
 */
import { EditorCore } from "@/core";
import { appMode } from "@/env/mode";
import { AddMediaAssetCommand } from "@/commands/media";
import { appelStudio, ErreurPince, messageErreur } from "../api/client";
import { importerMedia } from "../bridge/media";
import { processMediaAssets } from "@/media/processing";
import { creerControleurMicro, MESSAGE_MICRO_REFUSE, useMicro } from "./micro-controleur";
import { poserSon } from "./poser";
import { encoderWav, FREQUENCE_MICRO, nomVoixMicro, versMono } from "./wav";

export { MESSAGE_MICRO_REFUSE };

const MESSAGE_NON_POSEE = "Voix enregistrée mais non posée : le montage a changé.";

const messageDe = (e: unknown) => (e instanceof Error ? e.message : String(e));
const projetCourant = () => EditorCore.getInstance().project.getActiveOrNull()?.metadata.id ?? null;

/** Mono, à FREQUENCE_MICRO (rééchantillonné au besoin). */
async function versMono48(bytes: ArrayBuffer): Promise<Float32Array> {
	const ctx = new AudioContext();
	try {
		const decode = await ctx.decodeAudioData(bytes);
		const mono = versMono(decode);
		if (decode.sampleRate === FREQUENCE_MICRO) return mono;
		const longueur = Math.max(1, Math.ceil((mono.length * FREQUENCE_MICRO) / decode.sampleRate));
		const hors = new OfflineAudioContext(1, longueur, FREQUENCE_MICRO);
		const source = hors.createBuffer(1, mono.length, decode.sampleRate);
		source.copyToChannel(mono as Float32Array<ArrayBuffer>, 0);
		const noeud = hors.createBufferSource();
		noeud.buffer = source;
		noeud.connect(hors.destination);
		noeud.start();
		return (await hors.startRendering()).getChannelData(0);
	} finally {
		void ctx.close();
	}
}

async function traiter(morceaux: Blob[], type: string, tete: number, projet: string | null): Promise<string> {
	const editor = EditorCore.getInstance();
	const brut = await new Blob(morceaux, { type }).arrayBuffer();
	if (brut.byteLength === 0) throw new Error("aucun son enregistré");
	const mono = await versMono48(brut);
	const wav = new Blob([encoderWav([mono], FREQUENCE_MICRO)], { type: "audio/wav" });
	const nom = nomVoixMicro(new Date());

	if (appMode() === "local") {
		// SerCut v0.1 : import local du WAV, sans envoi au studio.
		if (projetCourant() !== projet) return MESSAGE_NON_POSEE;
		const projetId = editor.project.getActiveOrNull()?.metadata.id;
		if (!projetId) throw new Error("aucun montage ouvert");
		const fichier = new File([wav], nom, { type: "audio/wav" });
		const [traite] = await processMediaAssets({ files: [fichier] });
		if (!traite) throw new Error("le montage n'a pas pu lire le WAV enregistré");
		if (projetCourant() !== projet) return MESSAGE_NON_POSEE;
		const ajout = new AddMediaAssetCommand({ projectId: projetId, asset: traite });
		const mediaId = ajout.getAssetId();
		editor.command.execute({ command: ajout });
		const mediaSon = { id: mediaId, name: nom, type: traite.type, duration: traite.duration };
		poserSon(editor, mediaSon, { tete: tete as never, sorte: "micro" });
		return "Voix posée à la tête de lecture.";
	}

	// Mode server : envoi au studio.
	const r = await appelStudio(`/api/medias?${new URLSearchParams({ role: "voix", nom })}`, {
		method: "PUT",
		headers: { "Content-Type": "audio/wav" },
		body: wav,
	});
	if (!r.ok) throw new ErreurPince(await messageErreur(r), r.status);
	const { id } = (await r.json()) as { id: number };
	if (projetCourant() !== projet) return MESSAGE_NON_POSEE;
	const media = await importerMedia(id, nom);
	if (!media || projetCourant() !== projet) return MESSAGE_NON_POSEE;
	poserSon(editor, media, { tete: tete as never, sorte: "micro" });
	return "Voix posée à la tête de lecture.";
}

const controleur = creerControleurMicro<number>({
	obtenirMicro: () => navigator.mediaDevices.getUserMedia({ audio: true }),
	nouvelEnregistreur: (flux) => new MediaRecorder(flux),
	ouvrirNiveau: (flux, surNiveau) => {
		const ctx = new AudioContext();
		const analyseur = ctx.createAnalyser();
		analyseur.fftSize = 1024;
		ctx.createMediaStreamSource(flux).connect(analyseur);
		const donnees = new Uint8Array(analyseur.fftSize);
		let trame = 0;
		const boucle = () => {
			analyseur.getByteTimeDomainData(donnees);
			let max = 0;
			for (const x of donnees) max = Math.max(max, Math.abs(x - 128));
			surNiveau(Math.min(1, max / 90));
			trame = requestAnimationFrame(boucle);
		};
		boucle();
		return () => {
			cancelAnimationFrame(trame);
			void ctx.close().catch(() => {});
		};
	},
	projetCourant,
	traiter: (m, t, tete, projet) => traiter(m, t, tete, projet).catch((e) => Promise.reject(new Error(messageDe(e)))),
	maintenant: () => Date.now(),
});

const chrono = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function EnregistrerAuMicro() {
	const { phase, decompte, ecoule, niveau, erreur, info } = useMicro();
	return (
		<div className="flex flex-col gap-2" data-pince-micro>
			{phase === "repos" || phase === "demande" ? (
				<button
					type="button"
					data-pince-micro-enregistrer
					disabled={phase === "demande"}
					onClick={() => {
						// Lue au moment du clic : la voix va là où était la tête de lecture.
						void controleur.demarrer(EditorCore.getInstance().playback.getCurrentTime());
					}}
					className="hover:bg-accent h-9 w-full rounded-md border px-4 text-sm font-semibold disabled:opacity-50"
				>
					{phase === "demande" ? "Autorise le micro dans Chrome…" : "Enregistrer au micro"}
				</button>
			) : phase === "envoi" ? (
				<p className="text-muted-foreground text-xs" role="status">
					{appMode() === "local" ? "Import et pose…" : "Envoi au studio et pose…"}
				</p>
			) : (
				<div className="flex flex-col gap-2" data-pince-micro-etat={phase}>
					<div
						className="bg-muted h-2 w-full overflow-hidden rounded"
						role="meter"
						aria-label="Niveau du micro"
						aria-valuemin={0}
						aria-valuemax={1}
						aria-valuenow={niveau}
					>
						<div className="bg-primary h-full" style={{ width: `${Math.round(niveau * 100)}%` }} />
					</div>
					<div className="flex items-center justify-between gap-2">
						<span className="text-xs tabular-nums" data-pince-micro-chrono>
							{phase === "decompte" ? `Début dans ${decompte}…` : `Enregistrement · ${chrono(ecoule)}`}
						</span>
						<div className="flex gap-2">
							{phase === "enregistre" && (
								<button
									type="button"
									data-pince-micro-arreter
									onClick={() => controleur.arreter()}
									className="bg-primary text-primary-foreground rounded px-3 py-1 text-xs font-semibold"
								>
									Arrêter
								</button>
							)}
							<button
								type="button"
								data-pince-micro-annuler
								onClick={() => controleur.annuler()}
								className="text-muted-foreground hover:text-foreground rounded border px-2 py-1 text-xs"
							>
								Annuler
							</button>
						</div>
					</div>
				</div>
			)}
			{erreur && (
				<p className="text-destructive text-xs" role="alert" data-pince-micro-message>
					{erreur}
				</p>
			)}
			{info && !erreur && (
				<p className="text-muted-foreground text-xs" role="status" data-pince-micro-message>
					{info}
				</p>
			)}
		</div>
	);
}

/** Pastille rouge « Enregistrement… » : sur l'icône de l'onglet Audio et l'en-tête de Voix off. */
export function PastilleMicro({ className }: { className?: string }) {
	const actif = useMicro((e) => e.phase === "decompte" || e.phase === "enregistre");
	if (!actif) return null;
	return (
		<span
			data-pince-micro-pastille
			role="status"
			aria-label="Enregistrement en cours"
			title="Enregistrement…"
			className={`bg-destructive pointer-events-none size-2 animate-pulse rounded-full ${className ?? ""}`}
		/>
	);
}
