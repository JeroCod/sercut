export const LANGUAGES = [
	{ code: "en", name: "Anglais" },
	{ code: "es", name: "Espagnol" },
	{ code: "it", name: "Italien" },
	{ code: "fr", name: "Français" },
	{ code: "de", name: "Allemand" },
	{ code: "pt", name: "Portugais" },
	{ code: "ru", name: "Russe" },
	{ code: "ja", name: "Japonais" },
	{ code: "zh", name: "Chinois" },
] as const;

export type Language = (typeof LANGUAGES)[number];
export type LanguageCode = Language["code"];
