import { describe, expect, test } from "bun:test";
import { avccConforme, reparerAvcc } from "../export/avcc";

const hex = (h: string) => Uint8Array.from(h.replace(/ /g, "").match(/../g)!.map((x) => Number.parseInt(x, 16)));
const enHex = (d: Uint8Array) => [...d].map((x) => x.toString(16).padStart(2, "0")).join("");

// Relevés réels (2026-12-12), même réglage d'encodeur.
const FIREFOX = hex("01640028030100196767640028acd940a02ff9610000030001001e84800f18319601000668 68ebecb22c");
const CHROMIUM = hex("01640c1effe1001367640c1eac18d01405ff2cdc0434041e1108d401000468ce3c80fdf8f800");

describe("en-tête H.264 (avcC)", () => {
	test("celui de Firefox est réparé comme le fait le studio", () => {
		expect(avccConforme(FIREFOX)).toBe(false);
		const r = reparerAvcc(FIREFOX);
		expect(r).not.toBeNull();
		expect(enHex(r!)).toBe(
			"01640028ffe100186764002 8acd940a02ff9610000030001001e84800f18319601000568ebecb22cfdf8f800".replace(/ /g, ""),
		);
		expect(avccConforme(r!)).toBe(true);
	});

	test("celui de Chromium est laissé tel quel", () => {
		expect(avccConforme(CHROMIUM)).toBe(true);
		expect(reparerAvcc(CHROMIUM)).toBeNull();
	});

	test("un en-tête irrécupérable n'est pas inventé", () => {
		expect(reparerAvcc(hex("0164002803010002414101000168"))).toBeNull();
		expect(reparerAvcc(hex("02"))).toBeNull();
	});
});
