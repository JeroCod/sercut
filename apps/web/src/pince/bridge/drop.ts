/** Dépôt d'une création pince sur la timeline (accroche dans drag-drop-controller.ts). */
import { toast } from "sonner";
import type { MediaAsset } from "@/media/types";
import type { PinceDragData } from "@/timeline/drag";
import { importerGeneration } from "./media";

/** Importe (ou réutilise) la création, puis la confie à `poser` avec le média du projet. */
export async function deposerGeneration({
	dragData,
	poser,
}: {
	dragData: PinceDragData;
	poser: (media: MediaAsset) => void;
}): Promise<void> {
	const g = dragData.generation;
	try {
		const media = await importerGeneration(g);
		if (media) poser(media);
	} catch (e) {
		toast.error(`Création n° ${g.id} non posée`, {
			description: e instanceof Error ? e.message : String(e),
		});
	}
}

export function refuserDepotSurClip(dragData: PinceDragData): void {
	toast.info(`Création n° ${dragData.generation.id} : dépose-la à côté d'un clip`, {
		description: "Remplacer un clip par une création arrive avec le tiroir des prises.",
	});
}
