import { appMode } from "@/env/mode";
import { NextResponse } from "next/server";

// En mode local, l'authentification n'est pas disponible.
function modeLocalHandler() {
	return NextResponse.json({ error: "Authentification desactivee en mode local" }, { status: 404 });
}

async function handler(request: Request) {
	if (appMode() !== "server") return modeLocalHandler();
	const { auth } = await import("@/auth/server");
	if (!auth) return modeLocalHandler();
	const { toNextJsHandler } = await import("better-auth/next-js");
	const nextHandler = toNextJsHandler(auth);
	const method = request.method.toUpperCase();
	if (method === "GET") return nextHandler.GET(request as Parameters<typeof nextHandler.GET>[0]);
	if (method === "POST") return nextHandler.POST(request as Parameters<typeof nextHandler.POST>[0]);
	return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}

export const GET = handler;
export const POST = handler;
