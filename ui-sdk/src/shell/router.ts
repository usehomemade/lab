import { useSyncExternalStore } from "react";

// Plain history routing: "/" is the lab, "/<id>" a demo. The server sends
// index.html for every app path, so a reload or a shared link works.
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export function navigate(to: string) {
  if (to === window.location.pathname) return;
  window.history.pushState(null, "", to);
  document.getElementById("root")?.scrollTo(0, 0);
  for (const listener of listeners) listener();
}

export function usePath() {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

/** onClick for an in-app <a href>: client navigation, but new-tab clicks still work. */
export function linkClick(event: React.MouseEvent<HTMLElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const href = (event.currentTarget as HTMLAnchorElement).getAttribute("href");
  if (!href?.startsWith("/")) return;
  event.preventDefault();
  navigate(href);
}
