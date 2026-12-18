"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CompteurImages } from "./compteur-images";

/**
 * Marque et onglets du studio SerCut.
 * Onglets : « Montage » (liste des projets) et « Diagnostic ».
 */
export function StudioTabs() {
	const diagnostic = usePathname() === "/diagnostic";
	return (
		<div className="flex items-center gap-4">
			<a href="/projects" className="pince-marque" title="SerCut">
				<i aria-hidden="true" />
				SerCut
			</a>
			<nav className="pince-onglets" aria-label="Studio">
				<Link
					href="/projects"
					className={diagnostic ? undefined : "on"}
					aria-current={diagnostic ? undefined : "page"}
				>
					Montage
				</Link>
			</nav>
			<Link
				href="/diagnostic"
				aria-current={diagnostic ? "page" : undefined}
				className={`text-xs ${diagnostic ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
				title="Performances et compatibilité de ce navigateur"
			>
				Diagnostic
			</Link>
			<CompteurImages />
		</div>
	);
}
