import { describe, expect, test } from "bun:test";
import { migratePanelSizes } from "../../editor/panel-store";
import { PANEL_CONFIG } from "../../panels/layout";

describe("migratePanelSizes (version 3 : sans properties)", () => {
	test("(a) état v2 avec properties : preview absorbe properties, pas de clé properties", () => {
		const etat = { panels: { tools: 23, preview: 52, properties: 25, mainContent: 50, timeline: 50 } };
		const result = migratePanelSizes(etat);
		const panels = result.panels as unknown as Record<string, number>;
		expect(panels.tools).toBe(23);
		expect(panels.preview).toBe(77);
		expect(panels.mainContent).toBe(50);
		expect(panels.timeline).toBe(50);
		expect("properties" in panels).toBe(false);
	});

	test("(b) état plat ancien : preview absorbe properties", () => {
		const etat = { tools: 20, preview: 40, properties: 40 };
		const result = migratePanelSizes(etat);
		const panels = result.panels as unknown as Record<string, number>;
		expect(panels.preview).toBe(80);
		expect("properties" in panels).toBe(false);
	});

	test("(c) undefined → défauts PANEL_CONFIG.panels", () => {
		const result = migratePanelSizes(undefined);
		const panels = result.panels as unknown as Record<string, number>;
		expect(panels.tools).toBe(PANEL_CONFIG.panels.tools);
		expect(panels.preview).toBe(PANEL_CONFIG.panels.preview);
		expect(panels.mainContent).toBe(PANEL_CONFIG.panels.mainContent);
		expect(panels.timeline).toBe(PANEL_CONFIG.panels.timeline);
		expect("properties" in panels).toBe(false);
	});
});
