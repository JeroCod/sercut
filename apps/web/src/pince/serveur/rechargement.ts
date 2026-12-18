/**
 * Rechargement voulu par pince (restauration écrite, éditeur bloqué) : la garde « Quitter le
 * site ? » d'OpenCut (`editor-provider.tsx`) se tait pour ce rechargement seulement. Rien de
 * non enregistré ne peut exister : l'éditeur était bloqué et sa sauvegarde arrêtée.
 */
let voulu = false;

export function rechargerSansQuestion(): void {
	voulu = true;
	window.location.reload();
}

export function rechargementVoulu(): boolean {
	return voulu;
}
