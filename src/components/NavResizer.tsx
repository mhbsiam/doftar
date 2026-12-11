import { useRef } from "react";
import { DEFAULT_NAV_REM, useSettings } from "../stores/settings";

const MIN = 10;
const MAX = 28;
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
const clamp = (w: number) => Math.max(MIN, Math.min(MAX, w));

export function NavResizer() {
  const width = useSettings((s) => s.navWidth);
  const drag = useRef<{ x: number; w: number; next: number } | null>(null);
  const save = (w: number) => useSettings.getState().set({ navWidth: clamp(w) });
  return (
    <div className="nav-resizer" role="separator" aria-label="Resize sidebar"
      aria-orientation="vertical" aria-valuemin={MIN} aria-valuemax={MAX}
      aria-valuenow={Math.round(width)} tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const w = e.currentTarget.parentElement!.getBoundingClientRect().width / remPx();
        drag.current = { x: e.clientX, w, next: width };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.closest(".app")?.classList.add("nav-resizing");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        d.next = clamp(d.w + (e.clientX - d.x) / remPx());
        e.currentTarget.closest<HTMLElement>(".app")?.style.setProperty("--nav-w", d.next + "rem");
      }}
      onLostPointerCapture={(e) => {
        const d = drag.current;
        drag.current = null;
        e.currentTarget.closest(".app")?.classList.remove("nav-resizing");
        if (d) save(d.next);
      }}
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        save(e.key === "Home" ? MIN : e.key === "End" ? MAX : width + (e.key === "ArrowRight" ? 1 : -1));
      }}
      onDoubleClick={() => save(DEFAULT_NAV_REM)} />
  );
}
