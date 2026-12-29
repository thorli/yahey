// What the check finds, for its list, the number on its tab and the publish dialog.
import { useMemo, useSyncExternalStore } from "react";
import { checkConfig, reachFindings } from "@hpe/core";
import type { Finding } from "@hpe/core";
import { useEditor } from "./context";

export interface Reach { links: Record<string, number | "down">; icons: ReadonlySet<string> }
/* Outside the components: a check goes on while another area is open or the panels are hidden.
   The result belongs to addresses, not to entries, so it stays right after edits. */
let reachState: { reach: Reach | null; progress: { done: number; total: number } | null; error: string } = { reach: null, progress: null, error: "" };
const listeners = new Set<() => void>();
export const setReachState = (change: Partial<typeof reachState>) => { reachState = { ...reachState, ...change }; listeners.forEach((l) => l()); };
const onReachState = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useReach = () => useSyncExternalStore(onReachState, () => reachState, () => reachState);

export function useFindings(): Finding[] {
  const { cfg } = useEditor();
  const { reach } = useReach();
  return useMemo(() => [...(reach ? reachFindings(cfg, reach.links, reach.icons) : []), ...checkConfig(cfg)], [cfg, reach]);
}

/** How many are probably wrong. Hints do not count: many are fine as they are, and a number that never goes away is soon ignored */
export const useWarnCount = () => useFindings().filter((f) => f.level === "warn").length;

/** Opens the check in the main area. Backups have a main area of their own, and in a narrow window the panels step aside */
export function useOpenCheck(): () => void {
  const { nav, setNav, setUi } = useEditor();
  return () => {
    if (nav === "backups") setNav("dash");
    setUi({ mainView: "check", ...(matchMedia("(max-width: 899px)").matches ? { collapsed: true } : {}) });
  };
}
