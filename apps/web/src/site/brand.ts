import { asset } from "@/pince/asset";
// SerCut : fork independant d'OpenCut (voir NOTICE)
export const SITE_URL = "http://127.0.0.1:3100";

export const SITE_INFO = {
	title: "SerCut",
	description:
		"Editeur video local dans le navigateur. Fork independant d'OpenCut.",
	url: SITE_URL,
	openGraphImage: "/open-graph/default.jpg",
	twitterImage: "/open-graph/default.jpg",
	favicon: "/favicon.ico",
};

export const DEFAULT_LOGO_URL = asset("/logos/opencut/svg/logo.svg");
