import Link from "next/link";

interface FooterLink {
	label: string;
	href: string;
}

const links: FooterLink[] = [
	{ label: "Confidentialité", href: "/privacy" },
	{ label: "Conditions d'utilisation", href: "/terms" },
];

export function Footer() {
	return (
		<footer className="bg-background border-t">
			<div className="mx-auto max-w-5xl px-8 py-6">
				<div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
					<span className="text-muted-foreground text-sm">
						© {new Date().getFullYear()} SerCut
					</span>
					<ul className="flex gap-6 text-sm">
						{links.map((link) => (
							<li key={link.href}>
								<Link
									href={link.href}
									className="text-muted-foreground hover:text-foreground transition-colors"
								>
									{link.label}
								</Link>
							</li>
						))}
					</ul>
				</div>
			</div>
		</footer>
	);
}
