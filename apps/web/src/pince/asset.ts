/**
 * pince : OpenCut est servi sous un préfixe (basePath « /montage »). Next préfixe seul ses
 * liens et ses imports, pas les chaînes brutes vers `public/` (fetch, <img>, next/image).
 * `asset()` les préfixe.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function asset(path: string): string {
	if (!path.startsWith("/")) {
		throw new Error(`asset() attend un chemin absolu, reçu « ${path} »`);
	}
	return `${BASE_PATH}${path}`;
}
