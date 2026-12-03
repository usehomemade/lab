import { type RefObject, useCallback, useEffect, useRef } from "react";

export function useAgentFlash(ref: RefObject<HTMLElement | null>) {
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.removeAttribute("data-agent-flash");
    void el.offsetWidth;
    el.setAttribute("data-agent-flash", "");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => el.removeAttribute("data-agent-flash"), 1400);
    el.closest(".drum-machine-root")?.dispatchEvent(new CustomEvent("drum-machine-agent"));
  }, [ref]);
}
