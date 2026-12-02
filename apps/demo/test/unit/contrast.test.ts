import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const css = readFileSync(join(import.meta.dirname, "../../src/app/globals.css"), "utf8");
const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
const tokens = new Map(
  [...root.matchAll(/--([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? "", (m[2] ?? "").trim()]),
);

/** Resolves a hex color or a var() token; anything else (inherit, currentColor) is not a color to check. */
const resolve = (value: string): string | undefined => {
  const token = /^var\(--([a-z-]+)\)$/.exec(value.trim());
  const color = token ? tokens.get(token[1] ?? "") : value.trim();
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

describe("text colors", () => {
  test("keeps every text color at WCAG AA contrast", () => {
    const pages = [resolve("var(--paper)"), resolve("var(--soft)")];
    expect(pages.every(Boolean)).toBe(true);
    let checked = 0;
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const text = /(?:^|[;\s])color:\s*([^;]+);/.exec(body ?? "")?.[1];
      const foreground = text && resolve(text);
      if (!foreground) continue;
      const own = /background(?:-color)?:\s*([^;]+);/.exec(body ?? "")?.[1];
      const backgrounds = own && resolve(own) ? [resolve(own)] : pages;
      for (const background of backgrounds) {
        const ratio = contrast(foreground, background ?? "");
        expect(ratio, `${selector?.trim()}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThan(5);
  });
});
