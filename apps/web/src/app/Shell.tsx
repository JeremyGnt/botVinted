import { useLayoutEffect, useRef } from "react";
import { useUiStore } from "../stores";
import { Icon } from "../components/Icon";
import { BottomNav, BackToTop } from "../components/navigation/BottomNav";
import { FeedPage } from "../features/feed/FeedPage";
import { SearchesPage } from "../features/searches/SearchesPage";
import { SearchModal } from "../features/searches/SearchModal";
import { SettingsPage } from "../features/settings/SettingsPage";

export function Shell({ navigate }: { navigate: (path: string) => void }) {
  const { tab, openSearchModal } = useUiStore();
  const contentRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (tab !== "feed") return;
    const content = contentRef.current;
    const state = typeof window.history.state === "object" && window.history.state !== null
      ? window.history.state as Record<string, unknown>
      : {};
    const savedScrollTop = Number(state.feedScrollTop);
    if (!content || !Number.isFinite(savedScrollTop) || savedScrollTop <= 0) return;
    const restore = () => { content.scrollTop = savedScrollTop; };
    restore();
    const frame = window.requestAnimationFrame(restore);
    return () => window.cancelAnimationFrame(frame);
  }, [tab]);
  return <div className={`app-shell tab-${tab}`}><main ref={contentRef} className="app-content" key={tab}>{tab === "feed" && <FeedPage navigate={navigate}/>} {tab === "searches" && <SearchesPage/>} {tab === "settings" && <SettingsPage/>}</main>{tab === "feed" && <BackToTop scrollContainer={contentRef}/>} {tab === "searches" && <button className="floating-add" onClick={() => openSearchModal()} aria-label="Ajouter"><Icon name="plus" size={29}/></button>}<BottomNav/><SearchModal/></div>;
}
