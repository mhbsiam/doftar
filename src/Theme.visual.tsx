import { afterEach, expect, test } from "vitest";
import App from "./App";
import { mount, settle, WIDE } from "./test/mount";
import { useSettings } from "./stores/settings";
import { accentFor } from "./util/accent";
import { FOLDER_COLORS } from "./util/folderColors";
let unmount = () => {};
afterEach(() => { unmount(); useSettings.getState().set({ theme: "system" }); });
function luminance(hex: string) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
test("neutral dark surfaces retain readable text and light mode remains unchanged", async () => {
  useSettings.getState().set({ theme: "dark" });
  ({ unmount } = await mount(<App />, WIDE));
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(token("--bg-surface")).toBe("#242424");
  for (const surface of ["--bg-window", "--bg-surface", "--bg-card", "--menu-solid"]) {
    for (const foreground of ["--text", "--text-2", "--text-3"]) expect(contrast(token(surface), token(foreground))).toBeGreaterThanOrEqual(4.5);
    for (const color of FOLDER_COLORS) expect(contrast(token(surface), accentFor(color.id, "dark").vars["--accent"])).toBeGreaterThanOrEqual(4.5);
  }
  useSettings.getState().set({ theme: "light" });
  await settle();
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(token("--bg-surface")).toBe("#f9f9f9");
  expect(token("--bg-window")).toBe("#ececec");
});
