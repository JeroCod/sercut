import type {
	TranscriptionModel,
	TranscriptionModelId,
} from "./types";

export const TRANSCRIPTION_MODELS: TranscriptionModel[] = [
	{
		id: "whisper-tiny",
		name: "Minuscule",
		huggingFaceId: "onnx-community/whisper-tiny",
		description: "Le plus rapide, moins précis",
	},
	{
		id: "whisper-small",
		name: "Petit",
		huggingFaceId: "onnx-community/whisper-small",
		description: "Bon équilibre entre vitesse et précision",
	},
	{
		id: "whisper-medium",
		name: "Moyen",
		huggingFaceId: "onnx-community/whisper-medium",
		description: "Plus précis, plus lent",
	},
	{
		id: "whisper-large-v3-turbo",
		name: "Large v3 Turbo",
		huggingFaceId: "onnx-community/whisper-large-v3-turbo",
		description: "Le plus précis, demande WebGPU pour être fluide",
	},
];

export const DEFAULT_TRANSCRIPTION_MODEL: TranscriptionModelId =
	"whisper-small";
