import { effectsRegistry } from "../registry";
import { bloomEffectDefinition } from "./bloom";
import { blurEffectDefinition } from "./blur";
import { chromaticEffectDefinition } from "./chromatic";
import { crtEffectDefinition } from "./crt";
import { glitchEffectDefinition } from "./glitch";
import { grainEffectDefinition } from "./grain";
import { lutEffectDefinition } from "./lut";
import { motionBlurEffectDefinition } from "./motion-blur";
import { pixelateEffectDefinition } from "./pixelate";
import { radialBlurEffectDefinition } from "./radial-blur";
import { sharpenEffectDefinition } from "./sharpen";

const defaultEffects = [blurEffectDefinition, pixelateEffectDefinition, chromaticEffectDefinition, sharpenEffectDefinition, motionBlurEffectDefinition, radialBlurEffectDefinition, grainEffectDefinition, glitchEffectDefinition, bloomEffectDefinition, crtEffectDefinition, lutEffectDefinition];

export function registerDefaultEffects(): void {
	for (const definition of defaultEffects) {
		if (effectsRegistry.has(definition.type)) {
			continue;
		}
		effectsRegistry.register({
			key: definition.type,
			definition,
		});
	}
}
