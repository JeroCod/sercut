"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { useFileUpload } from "@/media/use-file-upload";
import { cubeToHaldCanvas, parseCubeFile } from "./cube-parser";
import { useLutsStore } from "./luts-store";
import { registreLut } from "./registry";

/**
 * Importe un fichier .cube : parse, construit l'image HALD, l'enregistre dans
 * le registre mémoire et ajoute ses métadonnées au store.
 *
 * Retourne l'identifiant créé en cas de succès, ou null en cas d'erreur (un
 * toast décrit alors le problème).
 *
 * Note : aucune persistance durable ici. Le canvas HALD vit en mémoire pour la
 * session ; il disparaît au rechargement. La persistance IndexedDB viendra plus
 * tard.
 */
export async function importerFichierCube(file: File): Promise<string | null> {
	try {
		const text = await file.text();
		const parsed = parseCubeFile(text);
		const canvas = cubeToHaldCanvas(parsed);

		const id = `imported:${genererId()}`;
		registreLut.set(id, canvas);

		const nom = file.name.replace(/\.cube$/i, "");
		useLutsStore.getState().ajouterLut({ id, nom, taille: parsed.size });

		toast.success(`LUT « ${nom} » importée (taille ${parsed.size}).`);
		return id;
	} catch (erreur) {
		const message =
			erreur instanceof Error ? erreur.message : String(erreur);
		toast.error(`Import de « ${file.name} » impossible : ${message}`);
		return null;
	}
}

/** Identifiant unique court (crypto.randomUUID si dispo, sinon repli). */
function genererId(): string {
	if (
		typeof crypto !== "undefined" &&
		typeof crypto.randomUUID === "function"
	) {
		return crypto.randomUUID();
	}
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Hook d'import : câble `useFileUpload` sur l'extension .cube et importe chaque
 * fichier choisi. `onImporte(id)` est appelé pour le dernier id créé.
 */
export function useImportLut(onImporte?: (id: string) => void) {
	async function traiter(files: File[]) {
		let dernierId: string | null = null;
		for (const file of files) {
			const id = await importerFichierCube(file);
			if (id) {
				dernierId = id;
			}
		}
		if (dernierId && onImporte) {
			onImporte(dernierId);
		}
	}

	const upload = useFileUpload({
		accept: ".cube",
		multiple: true,
		onFilesSelected: (files) => {
			void traiter(files);
		},
	});

	return upload;
}

/**
 * Bouton « Importer .cube » qui ouvre une fenêtre d'import (glisser-déposer +
 * bouton Parcourir). `onImporte(id)` reçoit l'id de la dernière LUT importée,
 * pour la sélectionner aussitôt dans l'effet.
 */
export function DialogImportLut({
	onImporte,
}: {
	onImporte?: (id: string) => void;
}) {
	const [ouvert, setOuvert] = useState(false);

	const { isDragOver, openFilePicker, fileInputProps, dragProps } =
		useImportLut((id) => {
			setOuvert(false);
			onImporte?.(id);
		});

	return (
		<Dialog open={ouvert} onOpenChange={setOuvert}>
			<DialogTrigger asChild>
				<Button type="button" variant="outline" size="sm" className="w-full">
					Importer .cube
				</Button>
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Importer une LUT .cube</DialogTitle>
					<DialogDescription>
						Glissez un fichier .cube (LUT 3D) ou choisissez-le. La LUT
						reste en mémoire pour cette session.
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div
						{...dragProps}
						className={`flex flex-col items-center justify-center gap-3 rounded-md border border-dashed p-8 text-center text-sm transition-colors ${
							isDragOver
								? "border-primary bg-accent"
								: "border-input text-muted-foreground"
						}`}
					>
						<p>Déposez votre fichier .cube ici</p>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={openFilePicker}
						>
							Parcourir
						</Button>
						<input {...fileInputProps} />
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
