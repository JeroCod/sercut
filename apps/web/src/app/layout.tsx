import { ThemeProvider } from "next-themes";
import Script from "next/script";
import "./globals.css";
import "@/pince/theme.css";
import { Toaster } from "../components/ui/sonner";
import { TooltipProvider } from "../components/ui/tooltip";
import { baseMetaData } from "./metadata";
import { webEnv } from "@/env/web";
import { inter as siteFont } from "@/pince/polices/inter";

export const metadata = baseMetaData;


export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="fr" className={`dark ${siteFont.variable}`} suppressHydrationWarning>
			<head>
				{process.env.NODE_ENV === "development" && (
					<>
						<Script
							src="//unpkg.com/react-scan/dist/auto.global.js"
							crossOrigin="anonymous"
							strategy="beforeInteractive"
						/>
					</>
				)}
			</head>
			<body className={`${siteFont.className} font-sans antialiased`}>
				<ThemeProvider
					attribute="class"
					defaultTheme="dark"
					forcedTheme="dark"
					disableTransitionOnChange={true}
				>
					<TooltipProvider>
						<Toaster />
						{/* pince : pas de mesure d'audience externe (databuddy retiré). */}
						{children}
					</TooltipProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
