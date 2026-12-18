import { appMode } from "@/env/mode";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const submitSchema = z.object({
	message: z
		.string()
		.min(1, "Message is required"),
});

export async function POST(request: NextRequest) {
	// En mode local, le feedback n'est pas disponible (pas de base de donnees).
	if (appMode() !== "server") {
		return NextResponse.json({ error: "Feedback desactive en mode local" }, { status: 404 });
	}

	const { checkRateLimit } = await import("@/auth/rate-limit");
	const { submitFeedback, MAX_MESSAGE_LENGTH } = await import("@/feedback");

	const schema = submitSchema.extend({
		message: z.string().min(1, "Message is required").max(MAX_MESSAGE_LENGTH, "Message too long"),
	});

	const { limited } = await checkRateLimit({ request });
	if (limited) {
		return NextResponse.json({ error: "Too many requests" }, { status: 429 });
	}

	const body = await request.json();
	const result = schema.safeParse(body);

	if (!result.success) {
		return NextResponse.json(
			{ error: "Invalid input", details: result.error.flatten().fieldErrors },
			{ status: 400 },
		);
	}

	const entry = await submitFeedback(result.data);
	return NextResponse.json({ entry }, { status: 201 });
}
