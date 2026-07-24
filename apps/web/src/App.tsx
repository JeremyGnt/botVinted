import {
  useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject
} from "react";
import {
  useInfiniteQuery, useMutation, useQuery, useQueryClient
} from "@tanstack/react-query";
import { useRegisterSW } from "virtual:pwa-register/react";
import type {
  CreateSearchInput, FeedItem, FeedPage, ItemImage, PublicConfig, SavedSearch, SearchFilters, UserSettings,
  VintedBrandOption, VintedCategoryOption, VintedFilterCatalog, WorkerStatus
} from "@pga/contracts";
import { buildVintedSearchUrl } from "@pga/contracts";
import { apiFetch, getPublicConfig, jsonBody } from "./api";
import { BrandMark } from "./auth";
import { useAuthStore } from "./auth-store";
import { disablePush, enablePush, getPushSubscription, isStandalone } from "./pwa";
import { type AppTab, useUiStore } from "./stores";

type IconName = "feed" | "search" | "settings" | "plus" | "bell" | "bell-off" | "shield" | "arrow" | "arrow-up-right" | "send" | "refresh" | "check" | "trash" | "edit" | "copy" | "close" | "external" | "offline" | "chevron" | "eye" | "sun" | "moon" | "system";

function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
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

function formatPrice(price: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(price);
}

function relativeDate(iso: string, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "à l’instant";
  if (seconds < 3600) return `il y a ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `il y a ${Math.floor(seconds / 3600)} h`;
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(iso));
}

function useRelativeTimeClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);
  return now;
}

function conditionLabel(condition?: string) {
  return ({
    new: "Neuf avec étiquette",
    new_without_tags: "Neuf sans étiquette",
    very_good: "Très bon état",
    good: "Bon état",
    satisfactory: "Satisfaisant"
  } as Record<string, string>)[condition ?? ""] ?? condition ?? "—";
}

function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

function project(initialVelocity: number, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate);
}

function springValue({
  from, target, velocity = 0, damping = 1, response = 0.4, onUpdate, onComplete
}: {
  from: number;
  target: number;
  velocity?: number;
  damping?: number;
  response?: number;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
}) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    onUpdate(target);
    onComplete?.();
    return () => undefined;
  }
  let value = from;
  let speed = velocity;
  let frame = 0;
  let previous = performance.now();
  const omega = (Math.PI * 2) / Math.max(0.1, response);
  const tick = (now: number) => {
    const delta = Math.min((now - previous) / 1000, 1 / 30);
    previous = now;
    const acceleration = -2 * damping * omega * speed - omega * omega * (value - target);
    speed += acceleration * delta;
    value += speed * delta;
    onUpdate(value);
    if (Math.abs(speed) < 0.5 && Math.abs(target - value) < 0.5) {
      onUpdate(target);
      onComplete?.();
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

function useAppRoute() {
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

function UpdatePrompt() {
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({ immediate: true });
  if (!needRefresh) return null;
  return <div className="update-prompt"><div><strong>Mise à jour prête</strong><span>VintBot vient d’être amélioré.</span></div><button onClick={() => void updateServiceWorker(true)}>Actualiser</button><button className="icon-button" onClick={() => setNeedRefresh(false)} aria-label="Fermer"><Icon name="close" /></button></div>;
}

function Toast() {
  const toast = useUiStore((state) => state.toast);
  const clear = useUiStore((state) => state.clearToast);
  useEffect(() => { if (toast) { const id = setTimeout(clear, 3200); return () => clearTimeout(id); } }, [toast, clear]);
  return toast ? <div className="toast" role="status"><Icon name="check" size={18}/>{toast}</div> : null;
}

function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const [distance, setDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startY = useRef(0);
  const refreshing = useRef(false);
  const spring = useRef<(() => void) | null>(null);
  const latestDistance = useRef(0);
  const updateDistance = (value: number) => { latestDistance.current = value; setDistance(value); };
  const settle = (target: number, damping = 1, response = 0.4, onComplete?: () => void) => {
    spring.current?.();
    spring.current = springValue({ from: latestDistance.current, target, damping, response, onUpdate: updateDistance, onComplete });
  };
  const onTouchStart = (event: React.TouchEvent) => {
    const scrollTop = event.currentTarget.closest<HTMLElement>(".app-content")?.scrollTop ?? window.scrollY;
    if (scrollTop <= 0 && !refreshing.current) {
      spring.current?.();
      startY.current = event.touches[0]?.clientY ?? 0;
    }
  };
  const onTouchMove = (event: React.TouchEvent) => {
    const scrollTop = event.currentTarget.closest<HTMLElement>(".app-content")?.scrollTop ?? window.scrollY;
    if (!startY.current || scrollTop > 0) return;
    const delta = Math.max(0, (event.touches[0]?.clientY ?? 0) - startY.current);
    updateDistance(rubberband(delta, 150));
  };
  const onTouchEnd = () => {
    if (distance > 54 && !refreshing.current) {
      refreshing.current = true;
      setIsRefreshing(true);
      settle(54, 0.8, 0.3, () => {
        void onRefresh().finally(() => { refreshing.current = false; setIsRefreshing(false); settle(0); });
      });
    } else settle(0);
    startY.current = 0;
  };
  return <div className="pull-surface" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
    <div className={`pull-indicator ${distance > 54 ? "ready" : ""} ${isRefreshing ? "refreshing" : ""}`} style={{ height: distance }} aria-live="polite" aria-label={isRefreshing ? "Actualisation en cours" : undefined}>
      <Icon name="refresh"/>
    </div>{children}
  </div>;
}

function ImageCarousel({ item, large = false }: { item: FeedItem; large?: boolean }) {
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [loadedImages, setLoadedImages] = useState<Set<string>>(() => new Set());
  const [nearViewport, setNearViewport] = useState(large);
  const wrapRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const scrollFrame = useRef(0);
  const pendingSwipe = useRef<-1 | 1 | null>(null);
  const gesture = useRef<{
    pointerId: number | null;
    pointerType: string;
    x: number;
    lastX: number;
    y: number;
    scrollLeft: number;
    startIndex: number;
    axis: "undecided" | "horizontal" | "vertical";
    moved: boolean;
    suppressClick: boolean;
  }>({ pointerId: null, pointerType: "", x: 0, lastX: 0, y: 0, scrollLeft: 0, startIndex: 0, axis: "undecided", moved: false, suppressClick: false });
  const galleryFetched = typeof item.metadata?.galleryFetchedAt === "string";
  useEffect(() => {
    if (large) {
      setNearViewport(true);
      return;
    }
    const element = wrapRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [large, item.id]);
  const gallery = useQuery<{ images: ItemImage[] }>({
    queryKey: ["item-gallery", item.id],
    queryFn: () => apiFetch<{ images: ItemImage[] }>(`/api/items/${item.id}/gallery`),
    enabled: nearViewport && !galleryFetched,
    retry: false,
    staleTime: 24 * 60 * 60_000
  });
  const sourceImages = gallery.data?.images.length ? gallery.data.images : item.images;
  const images = sourceImages.filter((image) => Boolean(image.url) && !failedImages.has(image.url));
  useEffect(() => {
    const direction = pendingSwipe.current;
    const element = ref.current;
    if (!direction || images.length < 2 || !element) return;
    pendingSwipe.current = null;
    const width = Math.max(1, element.clientWidth);
    const currentIndex = Math.round(element.scrollLeft / width);
    const target = Math.max(0, Math.min(images.length - 1, currentIndex + direction));
    element.scrollTo({
      left: target * width,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    });
    setIndex(target);
  }, [images.length]);
  useEffect(() => () => window.cancelAnimationFrame(scrollFrame.current), []);
  const onScroll = () => {
    window.cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = window.requestAnimationFrame(() => {
      const element = ref.current;
      if (!element) return;
      const nextIndex = Math.round(element.scrollLeft / Math.max(1, element.clientWidth));
      setIndex((currentIndex) => currentIndex === nextIndex ? currentIndex : nextIndex);
    });
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    setNearViewport(true);
    gesture.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      x: event.clientX,
      lastX: event.clientX,
      y: event.clientY,
      scrollLeft: event.currentTarget.scrollLeft,
      startIndex: Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)),
      axis: "undecided",
      moved: false,
      suppressClick: false
    };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    const offsetX = event.clientX - current.x;
    const offsetY = event.clientY - current.y;
    const deltaX = Math.abs(offsetX);
    const deltaY = Math.abs(offsetY);
    current.lastX = event.clientX;
    if (Math.max(deltaX, deltaY) > 5) current.moved = true;
    if (current.axis === "undecided" && Math.max(deltaX, deltaY) > 8) {
      current.axis = deltaX > deltaY ? "horizontal" : "vertical";
    }
    // Touchscreens get the browser's accelerated, momentum-based scrolling.
    // Pointer-driven dragging remains available for a mouse or stylus.
    if (current.pointerType === "touch") return;
    if (current.axis !== "horizontal") return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointers and older WebKit builds can reject capture; the
        // drag still works while the pointer remains over the carousel.
      }
    }
    event.currentTarget.classList.add("is-dragging");
    if (event.cancelable) event.preventDefault();
    event.currentTarget.scrollLeft = current.scrollLeft - offsetX;
  };
  const finishGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    current.suppressClick = current.moved;
    if (current.axis === "horizontal" && current.pointerType === "touch") {
      const width = Math.max(1, event.currentTarget.clientWidth);
      const offsetX = current.lastX - current.x;
      const threshold = Math.min(72, width * 0.16);
      if (images.length < 2 && Math.abs(offsetX) >= threshold) {
        pendingSwipe.current = offsetX < 0 ? 1 : -1;
      }
    } else if (current.axis === "horizontal") {
      const element = event.currentTarget;
      const width = Math.max(1, element.clientWidth);
      const offsetX = event.clientX - current.x;
      const threshold = Math.min(72, width * 0.16);
      const direction = offsetX < 0 ? 1 : -1;
      const directionalTarget = current.startIndex + direction;
      if (images.length < 2 && Math.abs(offsetX) >= threshold) pendingSwipe.current = direction;
      const target = Math.max(0, Math.min(
        images.length - 1,
        event.type === "pointercancel" || Math.abs(offsetX) < threshold
          ? Math.round(element.scrollLeft / width)
          : directionalTarget
      ));
      element.classList.remove("is-dragging");
      element.scrollTo({
        left: target * width,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      });
      setIndex(target);
    }
    current.pointerId = null;
    window.setTimeout(() => { gesture.current.suppressClick = false; }, 0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // The browser may already have released it after pointercancel.
      }
    }
  };
  const preventOpenAfterSwipe = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!gesture.current.suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
    gesture.current.suppressClick = false;
  };
  return <div ref={wrapRef} className={`carousel-wrap ${large ? "large" : ""} ${images.length && !loadedImages.has(images[0]!.url) ? "is-loading" : ""}`}>
    <div className="carousel" ref={ref} onScroll={onScroll} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={finishGesture} onPointerCancel={finishGesture} onClickCapture={preventOpenAfterSwipe} role="group" aria-label={images.length > 1 ? `Photos de l’annonce, ${images.length} images` : "Photo de l’annonce"}>
      {images.length ? images.map((image, imageIndex) => <img key={`${image.url}-${imageIndex}`} src={image.url} alt={image.alt ?? item.title} loading={imageIndex ? "lazy" : "eager"} fetchPriority={imageIndex === 0 ? "high" : "auto"} decoding="async" draggable={false} referrerPolicy="no-referrer" onLoad={() => setLoadedImages((current) => new Set(current).add(image.url))} onError={() => setFailedImages((current) => new Set(current).add(image.url))} />)
        : <div className="image-fallback"><Icon name="shield" size={42}/></div>}
    </div>
    {images.length > 1 && <div className="carousel-dots">{images.map((_, dot) => <span key={dot} className={dot === index ? "active" : ""}/>)}</div>}
  </div>;
}

function FeedCard({ item, navigate, now }: { item: FeedItem; navigate: (path: string) => void; now: number }) {
  const queryClient = useQueryClient();
  const markRead = useMutation({
    mutationFn: (read: boolean) => apiFetch(`/api/items/${item.id}/read`, { method: "POST", ...jsonBody({ read }) }),
    onMutate: async (read) => {
      await queryClient.cancelQueries({ queryKey: ["feed"] });
      queryClient.setQueriesData<{ pages: FeedPage[] }>({ queryKey: ["feed"] }, (current) => current ? ({ ...current, pages: current.pages.map((page) => ({ ...page, items: page.items.map((candidate) => candidate.id === item.id ? { ...candidate, isRead: read, isNew: read ? false : candidate.isNew } : candidate) })) }) : current);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["feed"] })
  });
  const openItem = () => {
    if (!item.isRead) markRead.mutate(true);
    navigate(`/items/${item.id}`);
  };
  const detailChips = [
    item.brand || item.title,
    item.size,
    item.condition && conditionLabel(item.condition)
  ].filter((detail): detail is string => Boolean(detail));
  return <article className={`feed-card ${item.isRead ? "read" : ""}`}>
    <div className="feed-card-open" role="button" tabIndex={0} onClick={openItem} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openItem(); } }} aria-label={`Ouvrir l’annonce ${item.title}`}>
      <div className="card-visual">
        <ImageCarousel item={item}/>
        <div className="card-meta">
          <div className="search-tags">{item.searches.map((search) => <span key={search.id} style={{ "--tag": search.color } as React.CSSProperties}>{search.name}</span>)}</div>
        </div>
        <div className="card-content">
          <span className="card-age">{relativeDate(item.firstSeenAt, now)}</span>
          <strong className="card-price">{formatPrice(item.price, item.currency)}</strong>
          <div className="item-details" aria-label="Détails de l’annonce">
            {detailChips.map((detail, index) => <span key={`${detail}-${index}`}>{detail}</span>)}
          </div>
        </div>
      </div>
    </div>
    <a className="card-vinted-link" href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`Voir ${item.title} sur Vinted`} title="Voir sur Vinted" onClick={() => { if (!item.isRead) markRead.mutate(true); }}>
      <Icon name="arrow-up-right" size={23}/>
    </a>
  </article>;
}

function FeedPage({ navigate }: { navigate: (path: string) => void }) {
  const { searchFilter, setSearchFilter } = useUiStore();
  const searchFilterRef = useRef<HTMLSelectElement>(null);
  const now = useRelativeTimeClock();
  useEffect(() => {
    const releaseSelectFocus = (event: PointerEvent) => {
      const select = searchFilterRef.current;
      if (select && document.activeElement === select && event.target !== select) select.blur();
    };
    document.addEventListener("pointerdown", releaseSelectFocus, true);
    return () => document.removeEventListener("pointerdown", releaseSelectFocus, true);
  }, []);
  const searches = useQuery({ queryKey: ["searches"], queryFn: () => apiFetch<SavedSearch[]>("/api/searches"), refetchInterval: 30_000 });
  const feed = useInfiniteQuery({
    queryKey: ["feed", searchFilter],
    initialPageParam: "",
    queryFn: ({ pageParam }) => apiFetch<FeedPage>(`/api/feed?range=all&limit=20${searchFilter ? `&searchId=${encodeURIComponent(searchFilter)}` : ""}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: 15_000
  });
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  return <PullToRefresh onRefresh={() => feed.refetch()}>
    <section className="feed-controls" aria-label="Filtres du feed">
      <div className="feed-search-filter"><Icon name="search" size={19}/><select ref={searchFilterRef} value={searchFilter ?? ""} onChange={(event) => setSearchFilter(event.target.value || undefined)} aria-label="Filtrer par recherche"><option value="">Toutes les recherches</option>{searches.data?.filter((search) => search.enabled).map((search) => <option key={search.id} value={search.id}>{search.name}</option>)}</select></div>
    </section>
    {feed.isLoading && <CardSkeletons/>}
    {feed.isError && <ErrorState message="Le feed n’a pas pu être actualisé." retry={() => void feed.refetch()}/>} 
    {!feed.isLoading && !feed.isError && !items.length && <EmptyState variant="feed" icon="feed" title="Le radar est calme" text="Les nouvelles annonces apparaîtront ici dès leur détection."/>}
    <section className="feed-list">{items.map((item) => <FeedCard key={item.id} item={item} navigate={navigate} now={now}/>)}</section>
    {feed.isFetchingNextPage && <CardSkeletons count={1}/>}
    {feed.hasNextPage && !feed.isFetchingNextPage && <button className="load-more" onClick={() => void feed.fetchNextPage()}>Afficher plus</button>}
  </PullToRefresh>;
}

function CardSkeletons({ count = 2 }: { count?: number }) {
  return <section className="feed-list" aria-label="Chargement" aria-busy="true">{Array.from({ length: count }, (_, id) => <div className="feed-card skeleton-card" key={id}><div className="skeleton image"/><div className="skeleton-lines"><span/><span/><span/></div></div>)}</section>;
}

function EmptyState({ variant, icon, title, text }: {
  variant: "feed" | "searches";
  icon: IconName;
  title: string;
  text: string;
}) {
  return <section className={`empty-state empty-state--${variant}`} aria-labelledby={`${variant}-empty-title`}>
    <div className="empty-state-icon"><Icon name={icon} size={30}/></div>
    <h2 id={`${variant}-empty-title`}>{title}</h2>
    <p className="empty-state-copy">{text}</p>
  </section>;
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <div className="error-state"><Icon name="offline" size={30}/><div><strong>Connexion interrompue</strong><p>{message} Le contenu déjà chargé reste disponible.</p></div><button onClick={retry}>Réessayer</button></div>;
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Safari and some installed-PWA contexts expose the API but deny it;
      // keep the selection-based fallback for those cases.
    }
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw new Error("Copie indisponible");
}

function SearchCard({ search, onEdit }: { search: SavedSearch; onEdit: () => void }) {
  const queryClient = useQueryClient();
  const showToast = useUiStore((state) => state.showToast);
  const [linkCopied, setLinkCopied] = useState(false);
  const [pendingEnabled, setPendingEnabled] = useState<boolean | null>(null);
  const update = useMutation({
    mutationFn: (enabled: boolean) => apiFetch<SavedSearch>(`/api/searches/${search.id}`, { method: "PATCH", ...jsonBody({ enabled }) }),
    onMutate: (enabled) => {
      setPendingEnabled(enabled);
      const previousSearches = queryClient.getQueryData<SavedSearch[]>(["searches"]);
      queryClient.setQueryData<SavedSearch[]>(["searches"], (searches) => searches?.map((item) => item.id === search.id ? { ...item, enabled } : item));
      return { previousSearches };
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<SavedSearch[]>(["searches"], (searches) => searches?.map((item) => item.id === search.id ? updated : item));
      void queryClient.invalidateQueries({ queryKey: ["searches"] });
    },
    onError: (_error, _enabled, context) => {
      if (context?.previousSearches) queryClient.setQueryData(["searches"], context.previousSearches);
      showToast("Impossible de modifier le radar");
    },
    onSettled: () => setPendingEnabled(null)
  });
  const archive = useMutation({ mutationFn: () => apiFetch(`/api/searches/${search.id}`, { method: "DELETE" }), onSuccess: () => { showToast("Recherche archivée"); void queryClient.invalidateQueries({ queryKey: ["searches"] }); } });
  const copyLink = async () => {
    try {
      await copyText(buildVintedSearchUrl(search));
      setLinkCopied(true);
      showToast("Lien Vinted copié");
      window.setTimeout(() => setLinkCopied(false), 2_000);
    } catch {
      showToast("Impossible de copier le lien");
    }
  };
  const metadata = search.filters.providerSpecific;
  const categoryLabel = typeof metadata.categoryLabel === "string" ? metadata.categoryLabel : undefined;
  const labelValues = (key: string, fallback: string[]) => {
    const value = metadata[key];
    return value && typeof value === "object" && !Array.isArray(value)
      ? fallback.map((id) => (value as Record<string, unknown>)[id]).filter((label): label is string => typeof label === "string")
      : fallback;
  };
  const brandLabels = labelValues("brandLabels", search.filters.brands);
  const sizeLabels = labelValues("sizeLabels", search.filters.sizes);
  const priceLabel = search.filters.minPrice !== undefined && search.filters.maxPrice !== undefined
    ? `${formatPrice(search.filters.minPrice, search.filters.currency)} – ${formatPrice(search.filters.maxPrice, search.filters.currency)}`
    : search.filters.minPrice !== undefined
      ? `Dès ${formatPrice(search.filters.minPrice, search.filters.currency)}`
      : search.filters.maxPrice !== undefined
        ? `Jusqu’à ${formatPrice(search.filters.maxPrice, search.filters.currency)}`
        : undefined;
  const criteria = [
    search.query ? `« ${search.query} »` : undefined,
    categoryLabel,
    ...brandLabels,
    ...sizeLabels.map((label) => `Taille ${label}`),
    priceLabel
  ].filter((criterion): criterion is string => Boolean(criterion));
  const enabled = pendingEnabled ?? search.enabled;
  return <article className={`search-card ${enabled ? "active" : "inactive"}`} style={{ "--search-color": search.color } as React.CSSProperties}>
    <div className="search-card-main">
      <div className="search-card-top">
        <div className="search-card-identity">
          <span className="search-color" aria-hidden/>
          <div className="search-card-heading">
            <span className="search-card-state">{enabled ? "Radar actif" : "Radar en pause"}</span>
            <strong>{search.name}</strong>
          </div>
        </div>
        <div className="search-toggle"><label className="switch"><input type="checkbox" aria-label={`${enabled ? "Désactiver" : "Activer"} le radar ${search.name}`} checked={enabled} disabled={update.isPending} onChange={(event) => update.mutate(event.target.checked)}/><span/></label></div>
      </div>
      <div className={`search-criteria ${criteria.length ? "" : "empty"}`} aria-label={criteria.length ? "Filtres de la recherche" : "Aucun filtre spécifique"}>
        {criteria.length ? criteria.map((criterion, index) => <span key={`${criterion}-${index}`}>{criterion}</span>) : <span>Filtres Vinted</span>}
      </div>
      <div className="search-health">
        <span><Icon name="refresh" size={15}/>{search.lastPolledAt ? `Vérifiée ${relativeDate(search.lastPolledAt)}` : "Initialisation…"}</span>
        {search.lastError && <span className="warning">Attention requise</span>}
      </div>
      <div className="search-actions">
        <button className="search-edit-action" onClick={onEdit}><Icon name="edit" size={17}/>Modifier</button>
        <button className="search-copy-action" onClick={() => void copyLink()}><Icon name={linkCopied ? "check" : "copy"} size={17}/>{linkCopied ? "Copié !" : "Copier le lien"}</button>
        <button className="danger" aria-label={`Archiver ${search.name}`} onClick={() => { if (confirm(`Archiver « ${search.name} » ?`)) archive.mutate(); }}><Icon name="trash" size={17}/></button>
      </div>
    </div>
  </article>;
}

function SearchesPage() {
  const openSearchModal = useUiStore((state) => state.openSearchModal);
  const searches = useQuery({ queryKey: ["searches"], queryFn: () => apiFetch<SavedSearch[]>("/api/searches"), refetchInterval: 30_000 });
  return <>
    {searches.isLoading && <div className="search-list"><div className="search-card skeleton-card"/><div className="search-card skeleton-card"/></div>}
    {!searches.isLoading && !searches.data?.length && <EmptyState
      variant="searches"
      icon="search"
      title="Créez votre premier radar"
      text="Reprenez les filtres essentiels de Vinted : catégorie, marque, taille, état et prix."
    />}
    <section className="search-list">{searches.data?.map((search) => <SearchCard key={search.id} search={search} onEdit={() => openSearchModal(search)}/>)}</section>
  </>;
}

const emptyFilters: SearchFilters = { brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} };

// Sélection éditorialisée depuis les marques populaires de Vinted. Les identifiants
// sont ceux du catalogue Vinted, afin que ces choix restent directement utilisables
// comme filtres de recherche.
const popularVintedBrands: VintedBrandOption[] = [
  { value: "53", label: "Nike", slug: "nike" },
  { value: "14", label: "adidas", slug: "adidas" },
  { value: "7", label: "H&M", slug: "hm" },
  { value: "12", label: "Zara", slug: "zara" },
  { value: "140", label: "Bershka", slug: "bershka" },
  { value: "10", label: "Levi's", slug: "levis" },
  { value: "88", label: "Ralph Lauren", slug: "ralph-lauren" },
  { value: "94", label: "Tommy Hilfiger", slug: "tommy-hilfiger" },
  { value: "2319", label: "The North Face", slug: "the-north-face" }
];
const colors = ["#54D6B7", "#6FA8FF", "#AA8BFA", "#FF9E72", "#F1C75B", "#EC7E9C"];

const searchWizardSteps = [
  { id: "name", title: "Ton alerte", description: "" },
  { id: "category", title: "Catégories", description: "" },
  { id: "sizes", title: "Taille", description: "" },
  { id: "brands", title: "Marques", description: "" },
  { id: "conditions", title: "État", description: "" },
  { id: "colors", title: "Couleurs", description: "" },
  { id: "price", title: "Fourchette de prix", description: "Les prix indiqués ne comprennent ni les frais de port, ni les frais de la plateforme." },
  { id: "keywords", title: "Mots-clés", description: "Maximum 2 mots, comme dans la barre de recherche Vinted." },
  { id: "summary", title: "Résumé", description: "" }
] as const;

function stringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function categoryTrail(categories: VintedCategoryOption[], id?: string): VintedCategoryOption[] {
  const byId = new Map(categories.map((category) => [category.value, category]));
  const trail: VintedCategoryOption[] = [];
  let current = id ? byId.get(id) : undefined;
  while (current) {
    trail.unshift(current);
    current = current.parent ? byId.get(current.parent) : undefined;
  }
  return trail;
}

function sizeGroupForCategory(sizeGroups: VintedFilterCatalog["sizeGroups"], category?: VintedCategoryOption) {
  if (!category) return undefined;
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const path = normalize(category.path.join(" "));
  const root = normalize(category.path[0] ?? "");
  const findDescription = (pattern: RegExp) => sizeGroups.find((group) => pattern.test(normalize(group.description ?? "")));
  const isChild = /enfant|bebe/.test(root);
  const isMan = /homme/.test(root);

  if (/chaussure|basket|botte|sandale|mocassin|sneaker/.test(path)) {
    if (isChild) return findDescription(/chaussures pour enfants/);
    if (isMan) return findDescription(/^chaussures hommes$/);
    return findDescription(/^chaussures$/);
  }
  if (/soutien.gorge/.test(path)) return findDescription(/soutiens.gorge/);
  if (isMan && /pantalon|jean/.test(path)) return findDescription(/pantalons homme/);
  if (isMan && /chemise/.test(path)) return findDescription(/chemises homme/);
  if (isMan && /costume|blazer/.test(path)) return findDescription(/vestes de costume/);
  if (/bague/.test(path)) return sizeGroups.find((group) => group.value === "52") ?? findDescription(/^bagues$/);
  if (/montre/.test(path)) return findDescription(/^montres$/);
  if (/chapeau|bonnet|casquette/.test(path)) return findDescription(isChild ? /chapeaux enfant/ : /chapeaux adulte/);
  if (/ceinture/.test(path)) return findDescription(isChild ? /ceintures enfant/ : isMan ? /ceintures homme/ : /ceintures femme/);
  if (/chaussette/.test(path)) return findDescription(isChild ? /chaussettes enfant/ : isMan ? /chaussettes homme/ : /chaussettes femme/);
  if (/gant/.test(path)) return findDescription(/gants adulte/);
  if (/couche/.test(path)) return findDescription(/^couches$/);
  if (/siege auto/.test(path)) return findDescription(/sieges auto bebe/);
  if (/coussin/.test(path)) return findDescription(/tailles de coussins/);
  if (/taie/.test(path)) return findDescription(/taies d.oreiller/);
  if (/couverture/.test(path)) return findDescription(/tailles de couvertures/);
  if (/couette/.test(path)) return findDescription(/tailles de couette/);
  if (/rideau/.test(path)) return findDescription(/longueur de rideau/);
  if (/lit|literie/.test(path)) return findDescription(isChild ? /literie bebe/ : /^literie$/);
  if (isChild) return findDescription(/tailles enfants et bebes/);
  if (isMan) return findDescription(/tailles hommes/);
  if (/femme/.test(root)) return sizeGroups.find((group) => normalize(group.description ?? "") === "tailles");
  return undefined;
}

function SearchModal() {
  const { searchModalOpen, editingSearch, closeSearchModal, showToast } = useUiStore();
  const queryClient = useQueryClient();
  const definitions = useQuery({ queryKey: ["filter-definitions"], queryFn: () => apiFetch<VintedFilterCatalog>("/api/filter-definitions"), enabled: searchModalOpen, staleTime: 60 * 60_000 });
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [color, setColor] = useState(colors[0]!);
  const [enabled, setEnabled] = useState(true);
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);
  const [stepIndex, setStepIndex] = useState(0);
  const [returnToSummaryAfterEdit, setReturnToSummaryAfterEdit] = useState(false);
  const [stepError, setStepError] = useState("");
  const [categoryParentId, setCategoryParentId] = useState<string>();
  const [brandSearch, setBrandSearch] = useState("");
  const [debouncedBrandSearch, setDebouncedBrandSearch] = useState("");
  const [colorSearch, setColorSearch] = useState("");
  const [categoryLabel, setCategoryLabel] = useState("");
  const [brandLabels, setBrandLabels] = useState<Record<string, string>>({});
  const [sizeLabels, setSizeLabels] = useState<Record<string, string>>({});
  const [colorLabels, setColorLabels] = useState<Record<string, string>>({});
  const [visibleViewportHeight, setVisibleViewportHeight] = useState<number>();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const keepNameKeyboardOpen = useRef(false);
  const keyboardWasOpen = useRef(false);
  const brandResults = useQuery({
    queryKey: ["vinted-brands", debouncedBrandSearch],
    queryFn: () => apiFetch<VintedBrandOption[]>(`/api/brands?q=${encodeURIComponent(debouncedBrandSearch)}`),
    enabled: searchModalOpen && stepIndex === 3 && debouncedBrandSearch.length > 0,
    staleTime: 10 * 60_000
  });
  const displayedBrandResults = debouncedBrandSearch ? brandResults.data : popularVintedBrands;
  const categories = definitions.data?.categories ?? [];
  const visibleCategories = useMemo(
    () => categories.filter((category) => category.parent === categoryParentId && category.label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() !== "articles de createurs"),
    [categories, categoryParentId]
  );
  const browseTrail = useMemo(() => categoryTrail(categories, categoryParentId), [categories, categoryParentId]);
  useEffect(() => {
    if (!searchModalOpen) return;
    const metadata = editingSearch?.filters.providerSpecific ?? {};
    setName(editingSearch?.name ?? ""); setQuery(editingSearch?.query ?? "");
    setColor(editingSearch?.color ?? colors[0]!); setEnabled(editingSearch?.enabled ?? true);
    setFilters(editingSearch ? structuredClone(editingSearch.filters) : structuredClone(emptyFilters));
    setCategoryLabel(typeof metadata.categoryLabel === "string" ? metadata.categoryLabel : "");
    setBrandLabels(stringMap(metadata.brandLabels)); setSizeLabels(stringMap(metadata.sizeLabels)); setColorLabels(stringMap(metadata.colorLabels));
    setStepIndex(0); setReturnToSummaryAfterEdit(false); setStepError(""); setCategoryParentId(undefined); setBrandSearch(""); setDebouncedBrandSearch(""); setColorSearch("");
    keepNameKeyboardOpen.current = true;
    keyboardWasOpen.current = false;
  }, [searchModalOpen, editingSearch]);
  useEffect(() => {
    if (!searchModalOpen) return;
    const timer = window.setTimeout(() => setDebouncedBrandSearch(brandSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [brandSearch, searchModalOpen]);
  useEffect(() => {
    if (!searchModalOpen) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateHeight = () => {
      const height = Math.round(viewport.height);
      const keyboardOpen = window.innerHeight - height > 100;
      setVisibleViewportHeight(height);
      if (stepIndex === 0 && keepNameKeyboardOpen.current && keyboardWasOpen.current && !keyboardOpen) {
        requestAnimationFrame(() => {
          const input = nameInputRef.current;
          if (keepNameKeyboardOpen.current && input) {
            input.blur();
            input.focus({ preventScroll: true });
          }
        });
      }
      keyboardWasOpen.current = keyboardOpen;
    };
    updateHeight();
    viewport.addEventListener("resize", updateHeight);
    viewport.addEventListener("scroll", updateHeight);
    return () => {
      viewport.removeEventListener("resize", updateHeight);
      viewport.removeEventListener("scroll", updateHeight);
      setVisibleViewportHeight(undefined);
    };
  }, [searchModalOpen, stepIndex]);
  useEffect(() => {
    if (!categoryLabel && filters.category) {
      const selected = definitions.data?.categories.find((category) => category.value === filters.category);
      if (selected) setCategoryLabel(selected.path.join(" › "));
    }
  }, [definitions.data, categoryLabel, filters.category]);
  const mutation = useMutation({
    mutationFn: (input: CreateSearchInput) => editingSearch
      ? apiFetch(`/api/searches/${editingSearch.id}`, { method: "PATCH", ...jsonBody(input) })
      : apiFetch("/api/searches", { method: "POST", ...jsonBody(input) }),
    onSuccess: () => { showToast(editingSearch ? "Recherche mise à jour" : "Radar créé — baseline en cours"); closeSearchModal(); void queryClient.invalidateQueries({ queryKey: ["searches"] }); },
  });
  if (!searchModalOpen) return null;
  const clearCategory = () => {
    setFilters((current) => ({ ...current, category: undefined, sizes: [] }));
    setCategoryLabel("");
    setSizeLabels({});
    setStepError("");
  };
  const selectCategory = (category: VintedCategoryOption) => {
    if (filters.category === category.value) {
      clearCategory();
      return;
    }
    if (filters.category !== category.value) setSizeLabels({});
    setFilters((current) => ({ ...current, category: category.value, sizes: current.category === category.value ? current.sizes : [] }));
    setCategoryLabel(category.path.join(" › "));
    setStepError("");
  };
  const toggleOption = (
    key: "brands" | "sizes" | "conditions" | "colors",
    value: string,
    label?: string,
    setLabels?: React.Dispatch<React.SetStateAction<Record<string, string>>>
  ) => {
    setFilters((current) => {
      const selected = current[key];
      return { ...current, [key]: selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value] };
    });
    if (label && setLabels) setLabels((current) => {
      const next = { ...current };
      if (filters[key].includes(value)) delete next[value]; else next[value] = label;
      return next;
    });
  };
  const previousStep = () => {
    setStepError("");
    if (stepIndex === 1 && categoryParentId) {
      setCategoryParentId(categories.find((category) => category.value === categoryParentId)?.parent);
      return;
    }
    if (returnToSummaryAfterEdit) {
      setReturnToSummaryAfterEdit(false);
      setStepIndex(searchWizardSteps.length - 1);
      return;
    }
    if (stepIndex === 1) keepNameKeyboardOpen.current = true;
    setStepIndex((current) => Math.max(0, current - 1));
  };
  const goBack = () => {
    if (stepIndex === 0) {
      keepNameKeyboardOpen.current = false;
      closeSearchModal();
      return;
    }
    previousStep();
  };
  const nextStep = () => {
    if (stepIndex === 0 && name.trim().length < 2) { setStepError("Le nom de ton alerte est obligatoire (2 caractères minimum)."); return; }
    if (stepIndex === 1 && !filters.category) { setStepError("Choisissez un type de produit Vinted."); return; }
    if (stepIndex === 6 && filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
      setStepError("Le prix minimum doit être inférieur au prix maximum."); return;
    }
    if (stepIndex === 0) keepNameKeyboardOpen.current = false;
    setQuery((current) => current.trim());
    setStepError("");
    if (returnToSummaryAfterEdit) {
      setReturnToSummaryAfterEdit(false);
      setStepIndex(searchWizardSteps.length - 1);
      return;
    }
    setStepIndex((current) => Math.min(searchWizardSteps.length - 1, current + 1));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (stepIndex < searchWizardSteps.length - 1) { nextStep(); return; }
    if (!filters.category) { setStepIndex(1); setStepError("Choisissez un type de produit Vinted."); return; }
    const providerSpecific = {
      ...filters.providerSpecific,
      categoryLabel,
      brandLabels,
      sizeLabels,
      colorLabels
    };
    mutation.mutate({
      name: name.trim(), query: query.trim(), includeTerms: [], includeMode: "all", excludeTerms: [], market: "FR", enabled, color,
      filters: { ...filters, providerSpecific }
    });
  };
  const currentStep = searchWizardSteps[stepIndex]!;
  const isNameStep = currentStep.id === "name";
  const titleInHeader = true;
  const showHeaderBackLabel = currentStep.id === "category" && Boolean(categoryParentId);
  const headerBackLabel = (() => {
    if (currentStep.id === "category" && categoryParentId) {
      return browseTrail.length > 1 ? browseTrail.at(-2)?.label : "Catégories";
    }
    return stepIndex === 0 ? "Alertes" : searchWizardSteps[stepIndex - 1]!.title;
  })();
  const canSkipStep = stepIndex > 1 && stepIndex < searchWizardSteps.length - 1;
  const currentStepHasValue = (() => {
    switch (currentStep.id) {
      case "sizes": return filters.sizes.length > 0;
      case "brands": return filters.brands.length > 0;
      case "conditions": return filters.conditions.length > 0;
      case "colors": return filters.colors.length > 0;
      case "price": return filters.minPrice !== undefined || filters.maxPrice !== undefined;
      case "keywords": return query.trim().length > 0;
      default: return true;
    }
  })();
  const selectedCategory = categories.find((category) => category.value === filters.category);
  const sizeGroup = sizeGroupForCategory(definitions.data?.sizeGroups ?? [], selectedCategory);
  const conditionLabels = Object.fromEntries((definitions.data?.conditions ?? []).map((condition) => [condition.value, condition.label]));
  const renderStep = () => {
    switch (currentStep.id) {
      case "name":
        return <input ref={nameInputRef} className="alert-name-input" aria-label="Nom de ton alerte" value={name} onChange={(event) => { setName(event.target.value); setStepError(""); }} onBlur={() => { if (!keepNameKeyboardOpen.current) return; requestAnimationFrame(() => { const input = nameInputRef.current; if (keepNameKeyboardOpen.current && input && document.activeElement !== input) input.focus({ preventScroll: true }); }); }} placeholder="Nom de ton alerte" minLength={2} maxLength={80} required autoFocus enterKeyHint="next"/>;
      case "category":
        {
          const allCategorySelected = Boolean(categoryParentId && filters.category === categoryParentId);
          const selectedMainCategory = selectedCategory?.path[0];
          const mainCategoryLocked = !categoryParentId && Boolean(selectedMainCategory);
        return <div className="category-browser">
          {definitions.isLoading && <FilterSkeleton/>}
          {definitions.isError && <ErrorState message="Les catégories Vinted n’ont pas pu être chargées." retry={() => void definitions.refetch()}/>}
          {!definitions.isLoading && <>
            <div className={`category-list ${categoryParentId ? "has-all-option" : ""} ${allCategorySelected ? "all-selected" : ""} ${mainCategoryLocked ? "main-category-locked" : ""}`}>
              {categoryParentId && <button type="button" className={filters.category === categoryParentId ? "selected" : ""} onClick={() => { const category = categories.find((option) => option.value === categoryParentId); if (category) selectCategory(category); }}><span>Tout</span>{filters.category === categoryParentId && <Icon name="check" size={18}/>}</button>}
              {visibleCategories.map((category) => {
                const isMainCategory = !categoryParentId && category.label === selectedMainCategory;
                const isSelected = filters.category === category.value || isMainCategory;
                return <button type="button" key={category.value} className={isSelected ? "selected" : ""} disabled={allCategorySelected || (mainCategoryLocked && !isMainCategory)} onClick={() => isSelected ? clearCategory() : category.hasChildren ? setCategoryParentId(category.value) : selectCategory(category)}><span>{category.label}</span>{category.hasChildren ? <Icon name="chevron" size={18}/> : isSelected ? <Icon name="check" size={18}/> : null}</button>;
              })}
            </div>
          </>}
        </div>;
        }
      case "sizes":
        return <div className="sizes-step">{sizeGroup?.description && <p className="size-group-label">{sizeGroup.description}</p>}<div className="size-list">{sizeGroup?.options.map((option) => <button type="button" key={option.value} className={filters.sizes.includes(option.value) ? "selected" : ""} onClick={() => toggleOption("sizes", option.value, option.label, setSizeLabels)}><span>{option.label}</span>{filters.sizes.includes(option.value) && <Icon name="check" size={17}/>}</button>)}</div></div>;
      case "brands":
        return <div className="brands-step"><div className="brand-search"><input value={brandSearch} onChange={(event) => setBrandSearch(event.target.value)} placeholder="Rechercher une marque" autoComplete="off"/></div>{!brandSearch && <p className="step-hint">Marques populaires sur Vinted</p>}{brandResults.isFetching && <p className="inline-loading">Recherche sur Vinted…</p>}{!brandResults.isFetching && <div className="brand-results">{displayedBrandResults?.map((brand) => <button type="button" key={brand.value} className={filters.brands.includes(brand.value) ? "selected" : ""} onClick={() => toggleOption("brands", brand.value, brand.label, setBrandLabels)}><span>{brand.label}</span>{filters.brands.includes(brand.value) && <Icon name="check" size={18}/>}</button>)}{debouncedBrandSearch && displayedBrandResults?.length === 0 && <p>Aucune marque Vinted trouvée.</p>}</div>}</div>;
      case "conditions":
        return <div className="filter-chips vertical">{definitions.data?.conditions.map((option) => <button type="button" key={option.value} className={filters.conditions.includes(option.value) ? "selected" : ""} onClick={() => toggleOption("conditions", option.value)}>{option.label}{filters.conditions.includes(option.value) && <Icon name="check" size={17}/>}</button>)}</div>;
      case "colors": {
        const normalizedQuery = colorSearch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        const matchingColors = definitions.data?.colors.filter((option) => option.label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(normalizedQuery));
        return <div className="vinted-colors-step"><div className="color-search"><input aria-label="Rechercher une couleur" value={colorSearch} onChange={(event) => setColorSearch(event.target.value)} placeholder="Rechercher une couleur" autoComplete="off"/></div><div className="vinted-colors">{matchingColors?.map((option) => <button type="button" key={option.value} className={filters.colors.includes(option.value) ? "selected" : ""} onClick={() => toggleOption("colors", option.value, option.label, setColorLabels)}><i style={{ background: option.hex || "conic-gradient(#ef4444, #eab308, #22c55e, #3b82f6, #a855f7, #ef4444)" }}/><span>{option.label}</span>{filters.colors.includes(option.value) && <Icon name="check" size={17}/>}</button>)}{matchingColors?.length === 0 && <p>Aucune couleur trouvée.</p>}</div></div>;
      }
      case "price":
        return <div className="price-range"><div className="price-input"><input aria-label="Prix minimum" type="number" inputMode="decimal" min="0" step="0.01" value={filters.minPrice ?? ""} onChange={(event) => setFilters((current) => ({ ...current, minPrice: event.target.value === "" ? undefined : Number(event.target.value) }))} placeholder="Prix minimum"/><span>€</span></div><div className="price-input"><input aria-label="Prix maximum" type="number" inputMode="decimal" min="0" step="0.01" value={filters.maxPrice ?? ""} onChange={(event) => setFilters((current) => ({ ...current, maxPrice: event.target.value === "" ? undefined : Number(event.target.value) }))} placeholder="Prix maximum"/><span>€</span></div></div>;
      case "keywords": {
        const wordCount = query.trim() ? query.trim().split(/\s+/).length : 0;
        return <div className="keywords-field"><div className="input-with-icon"><Icon name="search" size={19}/><input aria-label="Mots-clés" value={query} onChange={(event) => { const normalized = event.target.value.replace(/\s+/g, " ").replace(/^ /, ""); if (!normalized.trim() || normalized.trim().split(" ").length <= 2) setQuery(normalized); }} placeholder="Ex. veste vintage" maxLength={80}/></div><small>{wordCount}/2 mots · envoyés dans la barre de recherche Vinted.</small></div>;
      }
      case "summary": {
        const editStep = (index: number) => { setStepError(""); setReturnToSummaryAfterEdit(true); setStepIndex(index); };
        const categoryValue = categoryLabel || selectedCategory?.path.join(" › ") || "Choisir une catégorie";
        const selectedSizes = filters.sizes.map((id) => sizeLabels[id] ?? id);
        const selectedBrands = filters.brands.map((id) => brandLabels[id] ?? id);
        const selectedConditions = filters.conditions.map((id) => conditionLabels[id] ?? id);
        const selectedColors = filters.colors.map((id) => colorLabels[id] ?? id);
        const summaryRow = (label: string, value: string[], empty: string, index: number) => <section className="summary-edit-section" key={label}><p>{label}</p><button type="button" className="summary-edit-row" onClick={() => editStep(index)}><span className="summary-values">{value.length ? value.map((item) => <i key={item}>{item}</i>) : <em>{empty}</em>}</span><Icon name="chevron" size={20}/></button></section>;
        return <div className="wizard-summary"><label className="summary-name"><span>Nom</span><input aria-label="Nom de l’alerte" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nom de ton alerte" maxLength={80}/></label>{summaryRow("Catégorie", [categoryValue], "Choisir une catégorie", 1)}{summaryRow("Tailles", selectedSizes, "Toutes les tailles", 2)}{summaryRow("Marques", selectedBrands, "Toutes les marques", 3)}{summaryRow("État", selectedConditions, "Tous les états", 4)}{summaryRow("Couleurs", selectedColors, "Toutes les couleurs", 5)}<section className="summary-edit-section"><p>Prix</p><div className="price-range summary-price-range"><div className="price-input"><input aria-label="Prix minimum" type="number" inputMode="decimal" min="0" step="0.01" value={filters.minPrice ?? ""} onChange={(event) => setFilters((current) => ({ ...current, minPrice: event.target.value === "" ? undefined : Number(event.target.value) }))} placeholder="Prix min."/><span>€</span></div><div className="price-input"><input aria-label="Prix maximum" type="number" inputMode="decimal" min="0" step="0.01" value={filters.maxPrice ?? ""} onChange={(event) => setFilters((current) => ({ ...current, maxPrice: event.target.value === "" ? undefined : Number(event.target.value) }))} placeholder="Prix max."/><span>€</span></div></div></section>{summaryRow("Mots-clés", query ? [query] : [], "Ajouter des mots-clés", 7)}</div>;
      }
    }
  };
  return <div className="modal-backdrop" role="presentation"><section className="search-modal" role="dialog" aria-modal="true" aria-label={editingSearch ? "Modifier la recherche" : "Nouvelle recherche"} style={visibleViewportHeight ? { "--wizard-viewport-height": `${visibleViewportHeight}px` } as React.CSSProperties : undefined}>
    <header><button className={`icon-button ${isNameStep ? "wizard-close-top" : "wizard-back-top"}`} onClick={goBack} aria-label={isNameStep ? "Fermer" : `Retour vers ${headerBackLabel}`}>{isNameStep ? <Icon name="close"/> : <><Icon name="arrow"/>{showHeaderBackLabel && <span>{headerBackLabel}</span>}</>}</button>{titleInHeader && <h2>{currentStep.title}</h2>}</header>
    <div className="wizard-progress" aria-hidden><i style={{ "--wizard-progress": `${((stepIndex + 1) / searchWizardSteps.length) * 100}%` } as React.CSSProperties}/></div>
    <form id="search-form" className={`wizard-form ${currentStep.description ? "has-description" : "no-description"}`} onSubmit={submit}>
      {!titleInHeader && <h2 className="wizard-step-title">{currentStep.title}</h2>}
      {currentStep.description && <p className="wizard-description">{currentStep.description}</p>}
      <div className="wizard-content">{renderStep()}</div>
      {(stepError || mutation.isError) && <p className="form-error" role="alert">{stepError || (mutation.error instanceof Error ? mutation.error.message : "Enregistrement impossible")}</p>}
    </form>
    <footer className="wizard-actions">{currentStep.id === "summary" && <button type="button" className="summary-notification" onClick={() => setEnabled((current) => !current)} aria-pressed={enabled}><Icon name={enabled ? "bell" : "bell-off"} size={19}/>{enabled ? "Notifications activées" : "Notifications désactivées"}</button>}<button form="search-form" className="primary-button" disabled={mutation.isPending || (stepIndex === 1 && definitions.isLoading)}>{mutation.isPending ? "Enregistrement…" : stepIndex === searchWizardSteps.length - 1 ? editingSearch ? "Mettre à jour" : "Créer l’alerte" : canSkipStep && !currentStepHasValue ? "Passer" : "Continuer"}</button></footer>
  </section></div>;
}

function FilterSkeleton() {
  return <div className="filter-skeleton" aria-label="Chargement des filtres" aria-busy="true"><span className="skeleton"/><div><i className="skeleton"/><i className="skeleton"/><i className="skeleton"/></div><span className="skeleton short"/><div><i className="skeleton"/><i className="skeleton"/></div></div>;
}

function SettingsPage() {
  const config = useAuthStore((state) => state.config) as PublicConfig;
  const signOut = useAuthStore((state) => state.signOut);
  const showToast = useUiStore((state) => state.showToast);
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => apiFetch<UserSettings>("/api/settings") });
  const status = useQuery({ queryKey: ["status"], queryFn: () => apiFetch<WorkerStatus>("/api/status"), refetchInterval: 30_000 });
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  useEffect(() => { void getPushSubscription().then((subscription) => setPushEnabled(Boolean(subscription))); }, []);
  const updateSettings = useMutation({ mutationFn: (input: Partial<UserSettings>) => apiFetch<UserSettings>("/api/settings", { method: "PATCH", ...jsonBody(input) }), onSuccess: (data) => { queryClient.setQueryData(["settings"], data); showToast("Préférences enregistrées"); } });
  const pushDestination = settings.data?.pushDestination ?? "guardian";
  const togglePush = async () => {
    setPushBusy(true);
    try {
      if (pushEnabled) { await disablePush(); setPushEnabled(false); showToast("Notifications désactivées"); }
      else {
        if (!config.vapidPublicKey) throw new Error("Ajoutez les clés VAPID au serveur avant d’activer le push.");
        await enablePush(config.vapidPublicKey); setPushEnabled(true); showToast("Notifications activées");
      }
    } catch (error) { showToast(error instanceof Error ? error.message : "Activation impossible"); }
    finally { setPushBusy(false); }
  };
  const testPush = async () => {
    try { await apiFetch("/api/push/test", { method: "POST" }); showToast("Notification de test envoyée"); }
    catch (error) { showToast(error instanceof Error ? error.message : "Test impossible"); }
  };
  return <>
    <section className="settings-section"><h2>Apparence</h2><div className="theme-options" role="group" aria-label="Choisir l’apparence">
      <button className={theme === "system" ? "selected" : ""} onClick={() => setTheme("system")} aria-pressed={theme === "system"}><span className="theme-preview system"><Icon name="system" size={18}/></span><span><strong>Système</strong><small>Suit automatiquement l’apparence de l’iPhone</small></span>{theme === "system" && <Icon name="check" size={18}/>}</button>
      <button className={theme === "light" ? "selected" : ""} onClick={() => setTheme("light")} aria-pressed={theme === "light"}><span className="theme-preview light"><Icon name="sun" size={18}/></span><span><strong>Clair</strong><small>Fond papier et contrastes doux</small></span>{theme === "light" && <Icon name="check" size={18}/>}</button>
      <button className={theme === "dark" ? "selected" : ""} onClick={() => setTheme("dark")} aria-pressed={theme === "dark"}><span className="theme-preview dark"><Icon name="moon" size={18}/></span><span><strong>Sombre</strong><small>Noir, blanc et gris uniquement</small></span>{theme === "dark" && <Icon name="check" size={18}/>}</button>
    </div></section>
    <section className="settings-section"><h2>Notifications</h2>
      {settings.isLoading ? <SettingCardSkeleton/> : <div className="setting-card featured notification-setting-card"><div className="setting-icon notification-setting-icon"><Icon name={pushEnabled ? "bell" : "bell-off"}/></div><div><strong>Web Push iPhone</strong><span>{!isStandalone() ? "Installez la PWA avant l’activation" : pushEnabled ? "Actives sur cet appareil" : "Prêtes à être activées"}</span></div><button className={`${pushEnabled ? "secondary-button" : "primary-button"} notification-setting-button`} onClick={() => void togglePush()} disabled={pushBusy}>{pushBusy ? "…" : pushEnabled ? "Désactiver" : "Activer"}</button></div>}
      {!isStandalone() && <div className="install-steps"><span>1</span><p>Ouvrez cette page dans <strong>Safari</strong>.</p><span>2</span><p>Touchez <strong>Partager</strong> puis « Sur l’écran d’accueil ».</p><span>3</span><p>Ouvrez l’icône VintBot et revenez ici.</p></div>}
      {pushEnabled && <button className="settings-action" onClick={() => void testPush()}><span><Icon name="send"/>Envoyer une notification de test</span><Icon name="chevron"/></button>}
    </section>
    <section className="settings-section"><h2>Ouverture d’une alerte</h2>{settings.isLoading ? <ChoiceCardsSkeleton/> : <div className="choice-cards" role="radiogroup" aria-label="Destination des alertes"><button role="radio" aria-checked={pushDestination === "guardian"} className={pushDestination === "guardian" ? "selected" : ""} onClick={() => updateSettings.mutate({ pushDestination: "guardian" })}><Icon name="shield"/><strong>Dans l’app</strong><span>Fiche VintBot avec photos et détails</span></button><button role="radio" aria-checked={pushDestination === "vinted"} className={pushDestination === "vinted" ? "selected" : ""} onClick={() => updateSettings.mutate({ pushDestination: "vinted" })}><Icon name="external"/><strong>Dans Safari</strong><span>Ouvrir directement l’annonce Vinted</span></button></div>}</section>
    <section className="settings-section"><h2>Santé du service</h2>{status.isLoading ? <StatusSkeleton/> : <><div className="status-grid"><StatusMetric label="Provider" value={status.data?.provider.ok ? "Opérationnel" : "Dégradé"} good={status.data?.provider.ok}/><StatusMetric label="Radars actifs" value={String(status.data?.activeSearches ?? "—")}/><StatusMetric label="Latence p50" value={status.data?.latencyP50Ms ? `${status.data.latencyP50Ms} ms` : "—"}/><StatusMetric label="File push" value={String(status.data?.outboxPending ?? "—")} good={status.data?.outboxPending === 0}/></div><p className="status-note"><span className="status-dot on"/>Dernier passage {status.data?.lastTickAt ? relativeDate(status.data.lastTickAt) : "en attente"} · cycle {config.pollIntervalSeconds}s</p></>}</section>
    <section className="settings-section"><h2>Stockage local</h2>{settings.isLoading ? <SettingCardSkeleton/> : <div className="settings-action static"><span><Icon name="offline"/><div><strong>Feed hors ligne</strong><small>{settings.data?.offlineItemLimit ?? 500} annonces · rétention serveur {settings.data?.feedRetentionDays ?? 90} jours</small></div></span><Icon name="check"/></div>}</section>
    <button className="logout-button" onClick={() => void signOut()}>Verrouiller VintBot et effacer le cache local</button>
    <footer className="app-footer"><img src="/icons/vintbot-solid-192.png" alt="" width="192" height="192"/><span>VintBot 1.0 · Conçu pour iPhone</span></footer>
  </>;
}

function SettingCardSkeleton() { return <div className="setting-card skeleton-card setting-card-skeleton" aria-label="Chargement" aria-busy="true"><i className="skeleton"/><div><i className="skeleton"/><i className="skeleton short"/></div><i className="skeleton action"/></div>; }
function ChoiceCardsSkeleton() { return <div className="choice-cards" aria-label="Chargement" aria-busy="true"><div className="skeleton-card choice-card-skeleton"/><div className="skeleton-card choice-card-skeleton"/></div>; }
function StatusSkeleton() { return <div className="status-grid status-skeleton" aria-label="Chargement" aria-busy="true">{[0, 1, 2, 3].map((id) => <div key={id}><i className="skeleton"/><i className="skeleton short"/></div>)}</div>; }

function StatusMetric({ label, value, good }: { label: string; value: string; good?: boolean }) { return <div><span>{label}</span><strong className={good ? "good" : ""}>{value}</strong></div>; }

function ItemDetail({ id, navigate }: { id: string; navigate: (path: string) => void }) {
  const queryClient = useQueryClient();
  const now = useRelativeTimeClock();
  const item = useQuery({ queryKey: ["item", id], queryFn: () => apiFetch<FeedItem>(`/api/items/${id}`) });
  const seller = useQuery({
    queryKey: ["item-seller", id],
    queryFn: () => apiFetch<Pick<FeedItem, "sellerName" | "sellerRating" | "sellerReviewCount">>(`/api/items/${id}/seller`),
    enabled: Boolean(item.data),
    retry: false
  });
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    const frame = window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: "auto" }));
    return () => window.cancelAnimationFrame(frame);
  }, [id]);
  useEffect(() => {
    if (item.data && !item.data.isRead) void apiFetch(`/api/items/${id}/read`, { method: "POST", ...jsonBody({ read: true }) }).then(() => void queryClient.invalidateQueries({ queryKey: ["feed"] }));
  }, [item.data, id, queryClient]);
  if (item.isLoading) return <main className="detail-page"><div className="detail-header"><button className="round-back" onClick={() => history.back()} aria-label="Retour"><Icon name="arrow"/></button></div><DetailSkeleton/></main>;
  if (!item.data) return <main className="detail-page"><ErrorState message="Cette annonce n’est plus disponible." retry={() => void item.refetch()}/></main>;
  const data = item.data;
  const sellerData = seller.data ?? data;
  const reviewCount = sellerData.sellerReviewCount;
  const ratingLabel = typeof sellerData.sellerRating === "number"
    ? `★ ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(sellerData.sellerRating)}/5${typeof reviewCount === "number" ? ` · ${new Intl.NumberFormat("fr-FR").format(reviewCount)} avis` : ""}`
    : reviewCount === 0 ? "Aucun avis" : seller.isFetching ? "Chargement de la note…" : "Note indisponible";
  return <main className="detail-page">
    <section className="detail-hero" aria-label={`Aperçu de ${data.title}`}>
      <div className="detail-header">
        <button className="round-back" onClick={() => { if (history.length > 1) history.back(); else navigate("/"); }} aria-label="Retour"><Icon name="arrow"/></button>
      </div>
      <ImageCarousel item={data} large/>
      <div className="detail-hero-meta">
        <span className="detail-hero-age">{relativeDate(data.firstSeenAt, now)}</span>
        <strong className="detail-hero-price">{formatPrice(data.price, data.currency)}</strong>
      </div>
      <a className="card-vinted-link detail-vinted-link" href={data.url} target="_blank" rel="noopener noreferrer" aria-label={`Voir ${data.title} sur Vinted`} title="Voir sur Vinted">
        <Icon name="arrow-up-right" size={23}/>
      </a>
    </section>
    <section className="detail-content">
      <header className="detail-summary">
        <h1>{data.title}</h1>
      </header>
      <section className="detail-information" aria-labelledby="detail-information-title">
        <h2 id="detail-information-title">Informations</h2>
        <div className="detail-facts-grid" aria-label="Informations de l’annonce">
          <span aria-label={`Marque : ${data.brand ?? "non renseignée"}`}>{data.brand ?? "—"}</span>
          <span aria-label={`Taille : ${data.size ?? "non renseignée"}`}>{data.size ?? "—"}</span>
          <span aria-label={`État : ${conditionLabel(data.condition)}`}>{conditionLabel(data.condition)}</span>
          <span aria-label={`Note : ${ratingLabel}`}>{ratingLabel}</span>
        </div>
      </section>
      <section className="detail-description" aria-labelledby="detail-description-title">
        <h2 id="detail-description-title">Description</h2>
        <p className="description">{data.description}</p>
      </section>
    </section>
  </main>;
}

function DetailSkeleton() { return <div className="detail-skeleton" aria-label="Chargement de l’annonce" aria-busy="true"><div className="skeleton image"/><section><i className="skeleton tag"/><i className="skeleton title"/><i className="skeleton price"/><div className="skeleton-facts">{[0, 1, 2, 3].map((id) => <i className="skeleton" key={id}/>)}</div><i className="skeleton description"/><i className="skeleton description short"/></section></div>; }

function OpenRedirect({ id, navigate }: { id: string; navigate: (path: string) => void }) {
  const item = useQuery({ queryKey: ["item", id], queryFn: () => apiFetch<FeedItem>(`/api/items/${id}`) });
  useEffect(() => { if (item.data?.url) window.location.replace(item.data.url); }, [item.data]);
  return <main className="redirect-screen"><BrandMark/><span className="loader"/><h1>Ouverture de l’article…</h1><p>Vous allez être redirigé vers Vinted dans Safari.</p>{item.data && <a className="primary-button" href={item.data.url}>Continuer</a>}{item.isError && <button className="secondary-button" onClick={() => navigate(`/items/${id}`)}>Ouvrir la fiche VintBot</button>}</main>;
}

function BottomNav() {
  const { tab, setTab } = useUiStore();
  const tabs: Array<{ id: AppTab; label: string; icon: IconName }> = [{ id: "feed", label: "Feed", icon: "feed" }, { id: "searches", label: "Recherches", icon: "search" }, { id: "settings", label: "Réglages", icon: "settings" }];
  const activeIndex = tabs.findIndex((item) => item.id === tab);
  const [sliderPosition, setSliderPosition] = useState(activeIndex * 100);
  const position = useRef(activeIndex * 100);
  const spring = useRef<(() => void) | null>(null);
  const gesture = useRef({ pointerId: -1, startX: 0, lastX: 0, lastTime: 0, velocity: 0, dragging: false });
  const suppressClick = useRef(false);
  const locallySelected = useRef<number | null>(null);

  const updateSlider = (value: number) => {
    position.current = value;
    setSliderPosition(value);
  };
  const animateTo = (target: number, velocity = 0) => {
    spring.current?.();
    spring.current = springValue({ from: position.current, target, velocity, damping: velocity ? 0.88 : 1, response: 0.32, onUpdate: updateSlider });
  };
  const selectIndex = (index: number, velocity = 0) => {
    const next = Math.max(0, Math.min(tabs.length - 1, index));
    animateTo(next * 100, velocity);
    locallySelected.current = next;
    setTab(tabs[next]!.id);
  };

  useEffect(() => {
    if (locallySelected.current === activeIndex) {
      locallySelected.current = null;
      return;
    }
    animateTo(activeIndex * 100);
  // The selected tab is the source of truth when navigation changes outside this control.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);
  useEffect(() => () => spring.current?.(), []);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    spring.current?.();
    event.currentTarget.setPointerCapture(event.pointerId);
    const now = performance.now();
    gesture.current = { pointerId: event.pointerId, startX: event.clientX, lastX: event.clientX, lastTime: now, velocity: 0, dragging: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    const delta = event.clientX - current.startX;
    if (!current.dragging && Math.abs(delta) < 8) return;
    const nav = event.currentTarget.closest<HTMLElement>(".bottom-nav");
    const slider = nav?.querySelector<HTMLElement>(".bottom-nav-slider");
    if (!nav || !slider) return;
    current.dragging = true;
    const navBounds = nav.getBoundingClientRect();
    const sliderWidth = Math.max(1, slider.getBoundingClientRect().width);
    const sliderOffset = Number.parseFloat(window.getComputedStyle(slider).left) || 0;
    // The slider is translated by percentages of its own width: map its centre directly to the finger.
    const raw = (event.clientX - navBounds.left - sliderOffset - sliderWidth / 2) / sliderWidth * 100;
    const bounded = raw < 0 ? rubberband(raw, 100) : raw > 200 ? 200 + rubberband(raw - 200, 100) : raw;
    const now = performance.now();
    const elapsed = Math.max(1, now - current.lastTime);
    current.velocity = (event.clientX - current.lastX) / elapsed * 1000 / sliderWidth * 100;
    current.lastX = event.clientX;
    current.lastTime = now;
    updateSlider(bounded);
  };
  const finishGesture = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    gesture.current.pointerId = -1;
    if (!current.dragging) return;
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    const endpoint = cancelled ? position.current : position.current + project(current.velocity, 0.99);
    selectIndex(Math.round(Math.max(0, Math.min(200, endpoint)) / 100), current.velocity);
  };

  return <nav className="bottom-nav" aria-label="Navigation principale" style={{ "--nav-slider-position": `${sliderPosition}%` } as React.CSSProperties}>
    <span className="bottom-nav-slider" aria-hidden/>
    {tabs.map((item, index) => {
      const isActive = tab === item.id;
      return <button key={item.id} className={isActive ? "active" : ""} aria-current={isActive ? "page" : undefined}
        onPointerDown={isActive ? onPointerDown : undefined}
        onPointerMove={isActive ? onPointerMove : undefined}
        onPointerUp={isActive ? finishGesture : undefined}
        onPointerCancel={isActive ? (event) => finishGesture(event, true) : undefined}
        onClick={(event) => { if (suppressClick.current) { event.preventDefault(); return; } selectIndex(index); }}><Icon name={item.icon}/><span>{item.label}</span></button>;
    })}
  </nav>;
}

function BackToTop({ scrollContainer }: { scrollContainer: RefObject<HTMLElement | null> }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const container = scrollContainer.current;
    const scrollTarget: HTMLElement | Window = container ?? window;
    let frame = 0;
    const updateVisibility = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setVisible((container?.scrollTop ?? window.scrollY) > 480));
    };
    updateVisibility();
    scrollTarget.addEventListener("scroll", updateVisibility, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scrollTarget.removeEventListener("scroll", updateVisibility);
    };
  }, [scrollContainer]);
  if (!visible) return null;
  const scrollToTop = () => (scrollContainer.current ?? window).scrollTo({
    top: 0,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
  });
  return <button type="button" className="back-to-top" onClick={scrollToTop} aria-label="Remonter en haut du feed"><Icon name="arrow" size={22}/></button>;
}

function Shell({ navigate }: { navigate: (path: string) => void }) {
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

export function App() {
  const { path, navigate } = useAppRoute();
  const itemMatch = path.match(/^\/items\/([^/]+)$/);
  const openMatch = path.match(/^\/open\/([^/]+)$/);
  return <><UpdatePrompt/>{itemMatch ? <ItemDetail id={itemMatch[1]!} navigate={navigate}/> : openMatch ? <OpenRedirect id={openMatch[1]!} navigate={navigate}/> : <Shell navigate={navigate}/>}<Toast/></>;
}
