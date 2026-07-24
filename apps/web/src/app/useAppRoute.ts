import { useEffect, useState } from "react";

export function useAppRoute() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    window.history.scrollRestoration = "manual";
    const change = () => setPath(window.location.pathname);
    window.addEventListener("popstate", change);
    return () => window.removeEventListener("popstate", change);
  }, []);
  const navigate = (next: string) => {
    const feed = document.querySelector<HTMLElement>(".tab-feed .app-content");
    if (feed) {
      const currentState = typeof window.history.state === "object" && window.history.state !== null
        ? window.history.state as Record<string, unknown>
        : {};
      window.history.replaceState({ ...currentState, feedScrollTop: feed.scrollTop }, "", window.location.href);
    }
    window.history.pushState({}, "", next);
    setPath(new URL(next, window.location.origin).pathname);
    window.scrollTo({ top: 0, behavior: "auto" });
  };
  return { path, navigate };
}
