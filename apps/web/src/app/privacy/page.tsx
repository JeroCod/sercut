import type { Metadata } from "next";
import { BasePage } from "@/app/base-page";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = {
	title: "Confidentialité - SerCut",
	description:
		"Comment SerCut gère tes données : stockage navigateur, appels Freesound, effacement.",
	openGraph: {
		title: "Confidentialité - SerCut",
		description:
			"Comment SerCut gère tes données : stockage navigateur, appels Freesound, effacement.",
		type: "website",
	},
};

export default function PrivacyPage() {
	return (
		<BasePage
			title="Confidentialité"
			description="Résumé honnête de ce que SerCut stocke et envoie."
		>
			<section className="flex flex-col gap-3">
				<h2 className="text-2xl font-semibold">Ce qui reste sur ton appareil</h2>
				<ul className="list-disc space-y-2 pl-6">
					<li>
						Tous tes montages sont enregistrés dans <strong>IndexedDB</strong>,
						dans ton navigateur. SerCut ne télécharge aucun fichier vidéo ou audio
						vers un serveur.
					</li>
					<li>
						Tes préférences d'éditeur (panneaux, vue) sont gardées dans
						<strong> localStorage</strong>.
					</li>
					<li>
						Aucun compte, aucune inscription, aucun identifiant n'est requis pour
						utiliser SerCut.
					</li>
				</ul>
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="text-2xl font-semibold">Appels réseau effectués</h2>
				<ul className="list-disc space-y-2 pl-6">
					<li>
						<strong>Freesound</strong> : si tu lances une recherche dans l'onglet
						Sons, ta requête est envoyée à l'API Freesound. Aucun fichier de ton
						montage n'est joint.
					</li>
					<li>
						Le moteur de rendu et de décodage fonctionne entièrement en local,
						sans aucun appel externe.
					</li>
				</ul>
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="text-2xl font-semibold">Effacer tes données</h2>
				<p>
					Ouvre les paramètres de ton navigateur, puis efface les données du site
					pour supprimer tous tes montages et préférences. SerCut ne conserve rien
					côté serveur.
				</p>
			</section>

			<Separator />

			<p className="text-muted-foreground text-sm">
				Mise à jour : décembre 2026
			</p>
		</BasePage>
	);
}
