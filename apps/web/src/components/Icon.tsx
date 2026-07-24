import type { ReactNode } from "react";

export type IconName = "feed" | "search" | "settings" | "plus" | "bell" | "bell-off" | "shield" | "arrow" | "arrow-up-right" | "send" | "refresh" | "check" | "trash" | "edit" | "copy" | "close" | "external" | "offline" | "chevron" | "eye" | "sun" | "moon" | "system";

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    feed: <><path d="M4 5.5h16M4 12h16M4 18.5h10"/><circle cx="18.5" cy="18.5" r="1.5" fill="currentColor" stroke="none"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.09A1.7 1.7 0 0 0 9 19.36a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15 1.7 1.7 0 0 0 3.08 14H3v-4h.09A1.7 1.7 0 0 0 4.64 9 1.7 1.7 0 0 0 4.3 7.1l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.63h.01A1.7 1.7 0 0 0 10 3.08V3h4v.09A1.7 1.7 0 0 0 15 4.64a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 9v.01A1.7 1.7 0 0 0 20.92 10H21v4h-.09A1.7 1.7 0 0 0 19.4 15Z"/></>,
    plus: <path d="M12 4v16M4 12h16"/>, bell: <><path d="M18 9a6 6 0 0 0-12 0c0 6.4-2.5 7-2.5 8.5h17C20.5 16 18 15.4 18 9"/><path d="M9.5 20h5"/></>, "bell-off": <><path d="M18 9a6 6 0 0 0-8.4-5.5M6.1 6.2A6.1 6.1 0 0 0 6 9c0 6.4-2.5 7-2.5 8.5h13"/><path d="M9.5 20h5M3 3l18 18"/></>,
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>, arrow: <><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></>,
    "arrow-up-right": <><path d="M7 17 17 7"/><path d="M8 7h9v9"/></>,
    send: <><path d="m21 3-7.5 18-3.8-8.7L3 9.5Z"/><path d="M9.7 12.3 21 3"/></>,
    refresh: <><path d="M20 6v5h-5"/><path d="M4 18v-5h5"/><path d="M18.5 9A7 7 0 0 0 6 6.5L4 9m16 6-2 2.5A7 7 0 0 1 5.5 15"/></>,
    check: <path d="m5 12 4 4L19 6"/>, trash: <><path d="M4 7h16M10 11v6M14 11v6M9 7V4h6v3M6 7l1 14h10l1-14"/></>,
    edit: <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></>, close: <path d="m6 6 12 12M18 6 6 18"/>,
    copy: <><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
    external: <><path d="M14 3h7v7M10 14 21 3"/><path d="M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6"/></>,
    offline: <><path d="m1 1 22 22"/><path d="M16.7 11.3A5 5 0 0 0 8 14.7M5 17a4 4 0 0 0 1 7h11M18.7 18.7A4 4 0 0 0 18 11a7 7 0 0 0-11.8-4.2"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>, eye: <><path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
    sun: <><circle cx="12" cy="12" r="3.5"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
    moon: <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z"/>,
    system: <><rect x="4" y="4" width="16" height="12" rx="1.8"/><path d="M9 20h6M12 16v4M8 9h8"/></>
  };
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{paths[name]}</svg>;
}
