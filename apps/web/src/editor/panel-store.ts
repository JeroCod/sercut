import { create } from "zustand";
import { persist } from "zustand/middleware";
import { PANEL_CONFIG } from "@/panels/layout";

export interface PanelSizes {
	tools: number;
	preview: number;
	mainContent: number;
	timeline: number;
}

export type PanelId = keyof PanelSizes;

interface PanelState {
	panels: PanelSizes;
	setPanel: (args: { panel: PanelId; size: number }) => void;
	setPanels: (sizes: Partial<PanelSizes>) => void;
	resetPanels: () => void;
}

/**
 * Migre un état persisté vers la version 3 (sans colonne properties).
 * - v1/v2 (état plat) : les clés `toolsPanel`, `previewPanel`, `propertiesPanel` ou
 *   `tools`, `preview`, `properties` sont lues directement.
 * - v2 (état structuré) : `panels.tools`, `panels.preview`, `panels.properties` sont lues.
 * Dans tous les cas, `preview` absorbe l'ancien `properties` pour préserver la somme des tailles.
 * Exportée pour les tests unitaires.
 */
export function migratePanelSizes(persistedState: unknown): { panels: PanelSizes } {
	const s = persistedState as
		| {
				panels?: Partial<PanelSizes & { properties?: number }> | null;
				toolsPanel?: number;
				previewPanel?: number;
				propertiesPanel?: number;
				mainContent?: number;
				timeline?: number;
				tools?: number;
				preview?: number;
				properties?: number;
		  }
		| undefined
		| null;

	if (!s) return { panels: { ...PANEL_CONFIG.panels } };

	const src = s.panels && typeof s.panels === "object" ? s.panels : (s as Record<string, number>);

	const tools = (src as Record<string, number>).tools ?? (src as Record<string, number>).toolsPanel ?? PANEL_CONFIG.panels.tools;
	const preview =
		((src as Record<string, number>).preview ?? (src as Record<string, number>).previewPanel ?? PANEL_CONFIG.panels.preview) +
		((src as Record<string, number>).properties ?? (src as Record<string, number>).propertiesPanel ?? 0);
	const mainContent = (src as Record<string, number>).mainContent ?? PANEL_CONFIG.panels.mainContent;
	const timeline = (src as Record<string, number>).timeline ?? PANEL_CONFIG.panels.timeline;

	return { panels: { tools, preview, mainContent, timeline } };
}

export const usePanelStore = create<PanelState>()(
	persist(
		(set) => ({
			...PANEL_CONFIG,
			setPanel: ({ panel, size }) =>
				set((state) => ({
					panels: {
						...state.panels,
						[panel]: size,
					},
				})),
			setPanels: (sizes) =>
				set((state) => ({
					panels: {
						...state.panels,
						...sizes,
					},
				})),
			resetPanels: () => set({ ...PANEL_CONFIG }),
		}),
		{
			name: "panel-sizes",
			version: 3,
			migrate: migratePanelSizes,
			partialize: (state) => ({
				panels: state.panels,
			}),
		},
	),
);
