// Test de propagation du temps dans resolveEffectPasses.
// Step 1 : ce test échoue tant que resolveEffectPasses ne propage pas `time`.
import { describe, it, expect, mock } from "bun:test";

// Mock opencut-wasm avant tout import dynamique qui en dépend indirectement.
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => 120000,
	mediaTimeToSeconds: (v: number) => v / 120000,
	mediaTimeFromSeconds: (v: number) => v * 120000,
	roundToFrame: (v: number) => v,
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	snappedSeekTime: (v: number) => v,
}));

const { resolveEffectPasses } = await import("@/effects");
import type { EffectDefinition } from "@/effects/types";

describe("propagation du temps dans resolveEffectPasses", () => {
	it("transmet time au callback uniforms", () => {
		const definition: EffectDefinition = {
			type: "temoin",
			name: "Témoin",
			keywords: [],
			params: [],
			renderer: {
				passes: [
					{
						shader: "temoin",
						uniforms: ({ time }) => ({ u_t: time }),
					},
				],
			},
		};

		const result = resolveEffectPasses({
			definition,
			effectParams: {},
			width: 100,
			height: 100,
			time: 7,
		});

		expect(result[0].uniforms.u_t).toBe(7);
	});
});
