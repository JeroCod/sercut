"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { StudioTabs } from "../shell/studio-tabs";
import { CLE_COMPTEUR } from "../optimisation/compteur";
import { type Ligne, lireCapacites } from "./capacites";
import { lancerBanc, type Resultat, verdict } from "./banc";

const PICTO = { ok: "✓", non: "✕", inconnu: "?" } as const;
const COULEUR = { ok: "text-[#d7ff3a]", non: "text-muted-foreground", inconnu: "text-amber-300" } as const;
const ACCEL = { "no-preference": "automatique", "prefer-hardware": "puce vidéo" } as const;
const n1 = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

function rapport(lignes: Ligne[], banc: Resultat | null): string {
	const t = [`Diagnostic du montage pince - ${new Date().toLocaleString("fr-FR")}`, navigator.userAgent, ""];
	let groupe = "";
	for (const l of lignes) {
		if (l.groupe !== groupe) t.push("", (groupe = l.groupe).toUpperCase());
		t.push(`${PICTO[l.etat]} ${l.nom} : ${l.valeur}`);
	}
	if (banc) {
		t.push("", "TEST");
		for (const e of banc.encodages) {
			t.push(`Encodage H.264 1080p (${ACCEL[e.accel]}) : ${n1(e.imagesParSeconde)} images/s, en-tête ${e.entete}`);
		}
		if (banc.decodage) t.push(`Décodage H.264 1080p : ${n1(banc.decodage.imagesParSeconde)} images/s`);
		if (banc.televersementMs != null) t.push(`Envoi d'une image 1080p à la carte graphique : ${n1(banc.televersementMs)} ms`);
		for (const e of banc.notes) t.push(`· ${e}`);
		for (const e of banc.erreurs) t.push(`! ${e}`);
	}
	return t.join("\n");
}

export function PageDiagnostic() {
	const [lignes, setLignes] = useState<Ligne[] | null>(null);
	const [banc, setBanc] = useState<Resultat | null>(null);
	const [enCours, setEnCours] = useState(false);
	const [compteur, setCompteur] = useState(false);
	const [copie, setCopie] = useState("");

	useEffect(() => {
		lireCapacites().then(setLignes, () => setLignes([]));
		try {
			setCompteur(localStorage.getItem(CLE_COMPTEUR) === "1");
		} catch {}
	}, []);

	const tester = async () => {
		setEnCours(true);
		setBanc(null);
		try {
			setBanc(await lancerBanc());
		} finally {
			setEnCours(false);
		}
	};
	const basculerCompteur = (oui: boolean) => {
		setCompteur(oui);
		try {
			localStorage.setItem(CLE_COMPTEUR, oui ? "1" : "0");
		} catch {}
	};
	const copier = async () => {
		try {
			await navigator.clipboard.writeText(rapport(lignes ?? [], banc));
			setCopie("Rapport copié.");
		} catch {
			setCopie("Copie impossible : sélectionne le texte à la main.");
		}
	};

	const groupes = [...new Set((lignes ?? []).map((l) => l.groupe))];
	return (
		<div className="bg-background min-h-screen">
			<header className="flex h-14 items-center border-b px-4">
				<StudioTabs />
			</header>
			<main className="mx-auto flex max-w-3xl flex-col gap-6 p-6" data-pince-diagnostic>
				<div>
					<h1 className="text-xl font-semibold">Performances et compatibilité</h1>
					<p className="text-muted-foreground mt-1 text-sm">
						Ce que ce navigateur sait faire pour le montage. Fais le test dans Firefox puis dans
						Chrome, sur le même Mac, et compare.
					</p>
				</div>

				{lignes === null && <p className="text-muted-foreground text-sm">Lecture des capacités…</p>}
				{groupes.map((g) => (
					<section key={g} className="rounded-lg border p-4">
						<h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g}</h2>
						<ul className="flex flex-col gap-1.5">
							{(lignes ?? [])
								.filter((l) => l.groupe === g)
								.map((l) => (
									<li key={l.nom} className="flex items-baseline justify-between gap-4 text-sm" data-etat={l.etat}>
										<span>
											<span className={`mr-2 ${COULEUR[l.etat]}`} aria-hidden="true">
												{PICTO[l.etat]}
											</span>
											{l.nom}
										</span>
										<span className="text-muted-foreground text-right">{l.valeur}</span>
									</li>
								))}
						</ul>
					</section>
				))}

				<section className="rounded-lg border p-4">
					<h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Test réel</h2>
					<p className="text-muted-foreground mb-3 text-sm">
						Encode 3 secondes de vidéo 1080p, les relit, puis envoie des images à la carte graphique.
						Environ 10 secondes. Rien ne part sur le serveur.
					</p>
					<Button onClick={tester} disabled={enCours}>
						{enCours ? "Test en cours…" : "Tester les performances"}
					</Button>
					{banc && (
						<ul className="mt-4 flex flex-col gap-1.5 text-sm" data-pince-banc>
							{banc.encodages.map((e) => (
								<li key={e.accel} className="flex justify-between gap-4">
									<span>Export vidéo ({ACCEL[e.accel]})</span>
									<span>
										{n1(e.imagesParSeconde)} images/s · {verdict(e.imagesParSeconde)}
										{e.entete === "réparé" && " · en-tête réparé automatiquement"}
									</span>
								</li>
							))}
							{banc.decodage && (
								<li className="flex justify-between gap-4">
									<span>Lecture vidéo</span>
									<span>
										{n1(banc.decodage.imagesParSeconde)} images/s · {verdict(banc.decodage.imagesParSeconde)}
									</span>
								</li>
							)}
							{banc.televersementMs != null && (
								<li className="flex justify-between gap-4">
									<span>Envoi d'une image à la carte graphique</span>
									<span>
										{n1(banc.televersementMs)} ms ·{" "}
										{banc.televersementMs <= 8 ? "rapide" : banc.televersementMs <= 20 ? "suffisant" : "lent"}
									</span>
								</li>
							)}
							{banc.notes.map((e) => (
								<li key={e} className="text-muted-foreground">
									{e}
								</li>
							))}
							{banc.erreurs.map((e) => (
								<li key={e} className="text-amber-300">
									{e}
								</li>
							))}
						</ul>
					)}
				</section>

				<section className="flex flex-col gap-3 rounded-lg border p-4">
					<label className="flex items-center gap-2 text-sm">
						<input type="checkbox" checked={compteur} onChange={(e) => basculerCompteur(e.target.checked)} />
						Afficher le compteur d'images dans le montage
					</label>
					<p className="text-muted-foreground text-xs">
						Pendant la lecture, un badge « Rendu : N images/s » s'affiche en haut. 24 ou 30 : fluide.
					</p>
					<div className="flex items-center gap-3">
						<Button variant="outline" onClick={copier} disabled={!lignes}>
							Copier le rapport
						</Button>
						{copie && <span className="text-muted-foreground text-xs">{copie}</span>}
					</div>
				</section>
			</main>
		</div>
	);
}
