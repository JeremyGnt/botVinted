import type { FeedRange, SavedSearch } from "@pga/contracts";
import { create } from "zustand";

export type AppTab = "feed" | "searches" | "settings";
export type Theme = "light" | "dark";

function readInitialTheme(): Theme {
  try {
    return window.localStorage.getItem("pga-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#050505" : "#f7f7f5");
}

interface UiState {
  tab: AppTab;
  range: FeedRange;
  searchFilter: string | undefined;
  searchModalOpen: boolean;
  editingSearch: SavedSearch | null;
  toast: string | null;
  theme: Theme;
  setTab: (tab: AppTab) => void;
  setRange: (range: FeedRange) => void;
  setSearchFilter: (id?: string) => void;
  openSearchModal: (search?: SavedSearch) => void;
  closeSearchModal: () => void;
  showToast: (message: string) => void;
  clearToast: () => void;
  setTheme: (theme: Theme) => void;
}

const initialQuery = new URLSearchParams(window.location.search);
const initialTab = ["feed", "searches", "settings"].includes(initialQuery.get("tab") ?? "")
  ? initialQuery.get("tab") as AppTab
  : "feed";
const initialTheme = readInitialTheme();
applyTheme(initialTheme);

export const useUiStore = create<UiState>((set) => ({
  tab: initialTab,
  range: "today",
  searchFilter: initialQuery.get("search") ?? undefined,
  searchModalOpen: initialQuery.get("create") === "1",
  editingSearch: null,
  toast: null,
  theme: initialTheme,
  setTab: (tab) => {
    const updateTab = () => {
      const url = new URL(window.location.href);
      url.pathname = "/";
      url.searchParams.set("tab", tab);
      window.history.pushState({}, "", url);
      set({ tab });
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    if ("startViewTransition" in document && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      (document as Document & { startViewTransition: (callback: () => void) => void }).startViewTransition(updateTab);
    } else updateTab();
  },
  setRange: (range) => set({ range }),
  setSearchFilter: (searchFilter) => set({ searchFilter }),
  openSearchModal: (editingSearch) => set({ searchModalOpen: true, editingSearch: editingSearch ?? null }),
  closeSearchModal: () => set({ searchModalOpen: false, editingSearch: null }),
  showToast: (toast) => set({ toast }),
  clearToast: () => set({ toast: null }),
  setTheme: (theme) => {
    applyTheme(theme);
    try { window.localStorage.setItem("pga-theme", theme); } catch { /* Private browsing can deny storage. */ }
    set({ theme });
  }
}));
