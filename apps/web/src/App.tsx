import {
  useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode
} from "react";
import {
  useInfiniteQuery, useMutation, useQuery, useQueryClient
} from "@tanstack/react-query";
import { useRegisterSW } from "virtual:pwa-register/react";
import type {
  CreateSearchInput, FeedItem, FeedPage, FilterDefinition, PublicConfig, SavedSearch, SearchFilters,
  UserSettings, WorkerStatus
} from "@pga/contracts";
import { apiFetch, getPublicConfig, jsonBody } from "./api";
import { BrandMark } from "./auth";
import { useAuthStore } from "./auth-store";
import { disablePush, enablePush, getPushSubscription, isStandalone } from "./pwa";
import { type AppTab, useUiStore } from "./stores";

type IconName = "feed" | "search" | "settings" | "plus" | "bell" | "shield" | "arrow" | "refresh" | "check" | "trash" | "edit" | "close" | "external" | "offline" | "chevron" | "eye" | "sun" | "moon";

function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    feed: <><path d="M4 5.5h16M4 12h16M4 18.5h10"/><circle cx="18.5" cy="18.5" r="1.5" fill="currentColor" stroke="none"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.09A1.7 1.7 0 0 0 9 19.36a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15 1.7 1.7 0 0 0 3.08 14H3v-4h.09A1.7 1.7 0 0 0 4.64 9 1.7 1.7 0 0 0 4.3 7.1l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.63h.01A1.7 1.7 0 0 0 10 3.08V3h4v.09A1.7 1.7 0 0 0 15 4.64a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 9v.01A1.7 1.7 0 0 0 20.92 10H21v4h-.09A1.7 1.7 0 0 0 19.4 15Z"/></>,
    plus: <path d="M12 4v16M4 12h16"/>, bell: <><path d="M18 9a6 6 0 0 0-12 0c0 6.4-2.5 7-2.5 8.5h17C20.5 16 18 15.4 18 9"/><path d="M9.5 20h5"/></>,
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>, arrow: <><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></>,
    refresh: <><path d="M20 6v5h-5"/><path d="M4 18v-5h5"/><path d="M18.5 9A7 7 0 0 0 6 6.5L4 9m16 6-2 2.5A7 7 0 0 1 5.5 15"/></>,
    check: <path d="m5 12 4 4L19 6"/>, trash: <><path d="M4 7h16M10 11v6M14 11v6M9 7V4h6v3M6 7l1 14h10l1-14"/></>,
    edit: <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></>, close: <path d="m6 6 12 12M18 6 6 18"/>,
    external: <><path d="M14 3h7v7M10 14 21 3"/><path d="M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6"/></>,
    offline: <><path d="m1 1 22 22"/><path d="M16.7 11.3A5 5 0 0 0 8 14.7M5 17a4 4 0 0 0 1 7h11M18.7 18.7A4 4 0 0 0 18 11a7 7 0 0 0-11.8-4.2"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>, eye: <><path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
    sun: <><circle cx="12" cy="12" r="3.5"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
    moon: <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z"/>
  };
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{paths[name]}</svg>;
}

function formatPrice(price: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(price);
}

function relativeDate(iso: string) {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "à l’instant";
  if (seconds < 3600) return `il y a ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `il y a ${Math.floor(seconds / 3600)} h`;
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(iso));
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
    const change = () => setPath(window.location.pathname);
    window.addEventListener("popstate", change);
    return () => window.removeEventListener("popstate", change);
  }, []);
  const navigate = (next: string) => { window.history.pushState({}, "", next); setPath(new URL(next, window.location.origin).pathname); window.scrollTo(0, 0); };
  return { path, navigate };
}

function UpdatePrompt() {
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({ immediate: true });
  if (!needRefresh) return null;
  return <div className="update-prompt"><div><strong>Mise à jour prête</strong><span>Guardian vient d’être amélioré.</span></div><button onClick={() => void updateServiceWorker(true)}>Actualiser</button><button className="icon-button" onClick={() => setNeedRefresh(false)} aria-label="Fermer"><Icon name="close" /></button></div>;
}

function Toast() {
  const toast = useUiStore((state) => state.toast);
  const clear = useUiStore((state) => state.clearToast);
  useEffect(() => { if (toast) { const id = setTimeout(clear, 3200); return () => clearTimeout(id); } }, [toast, clear]);
  return toast ? <div className="toast" role="status"><Icon name="check" size={18}/>{toast}</div> : null;
}

function Header({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <header className="app-header"><div className="header-mark" aria-hidden><Icon name="shield" size={23}/></div><div className="header-copy"><p className="eyebrow">PGA Guardian</p><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action && <div className="header-action">{action}</div>}</header>;
}

function InstallCard() {
  if (isStandalone()) return null;
  return <aside className="install-card"><div className="install-icon"><Icon name="shield" /></div><div><strong>Installez Guardian</strong><p>Dans Safari, touchez Partager puis « Sur l’écran d’accueil » pour activer les notifications en veille.</p></div><span className="share-symbol">⇧</span></aside>;
}

function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const [distance, setDistance] = useState(0);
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
    if (window.scrollY <= 0 && !refreshing.current) {
      spring.current?.();
      startY.current = event.touches[0]?.clientY ?? 0;
    }
  };
  const onTouchMove = (event: React.TouchEvent) => {
    if (!startY.current || window.scrollY > 0) return;
    const delta = Math.max(0, (event.touches[0]?.clientY ?? 0) - startY.current);
    updateDistance(rubberband(delta, 150));
  };
  const onTouchEnd = () => {
    if (distance > 54 && !refreshing.current) {
      refreshing.current = true;
      settle(54, 0.8, 0.3, () => {
        void onRefresh().finally(() => { refreshing.current = false; settle(0); });
      });
    } else settle(0);
    startY.current = 0;
  };
  return <div className="pull-surface" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
    <div className={`pull-indicator ${distance > 54 ? "ready" : ""}`} style={{ height: distance }}><Icon name="refresh"/></div>{children}
  </div>;
}

function ImageCarousel({ item, large = false }: { item: FeedItem; large?: boolean }) {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const onScroll = () => {
    const element = ref.current;
    if (element) setIndex(Math.round(element.scrollLeft / Math.max(1, element.clientWidth)));
  };
  return <div className={`carousel-wrap ${large ? "large" : ""}`}>
    <div className="carousel" ref={ref} onScroll={onScroll}>
      {item.images.length ? item.images.map((image, imageIndex) => <img key={`${image.url}-${imageIndex}`} src={image.url} alt={image.alt ?? item.title} loading={imageIndex ? "lazy" : "eager"} decoding="async" />)
        : <div className="image-fallback"><Icon name="shield" size={42}/></div>}
    </div>
    {item.images.length > 1 && <div className="carousel-dots">{item.images.map((_, dot) => <span key={dot} className={dot === index ? "active" : ""}/>)}</div>}
  </div>;
}

function FeedCard({ item, navigate }: { item: FeedItem; navigate: (path: string) => void }) {
  const queryClient = useQueryClient();
  const showToast = useUiStore((state) => state.showToast);
  const [translate, setTranslate] = useState(0);
  const dragStart = useRef<{ x: number; y: number; origin: number; intent: "pending" | "horizontal" | "vertical" } | null>(null);
  const translateLive = useRef(0);
  const velocityHistory = useRef<Array<{ x: number; time: number }>>([]);
  const spring = useRef<(() => void) | null>(null);
  const updateTranslate = (value: number) => { translateLive.current = value; setTranslate(value); };
  const markRead = useMutation({
    mutationFn: (read: boolean) => apiFetch(`/api/items/${item.id}/read`, { method: "POST", ...jsonBody({ read }) }),
    onMutate: async (read) => {
      await queryClient.cancelQueries({ queryKey: ["feed"] });
      queryClient.setQueriesData<{ pages: FeedPage[] }>({ queryKey: ["feed"] }, (current) => current ? ({ ...current, pages: current.pages.map((page) => ({ ...page, items: page.items.map((candidate) => candidate.id === item.id ? { ...candidate, isRead: read, isNew: read ? false : candidate.isNew } : candidate) })) }) : current);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["feed"] })
  });
  const onPointerDown = (event: ReactPointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || event.clientX < 28) return;
    spring.current?.();
    dragStart.current = { x: event.clientX, y: event.clientY, origin: translateLive.current, intent: "pending" };
    velocityHistory.current = [{ x: event.clientX, time: performance.now() }];
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (!dragStart.current) return;
    const dx = event.clientX - dragStart.current.x;
    const dy = event.clientY - dragStart.current.y;
    if (dragStart.current.intent === "pending") {
      if (Math.hypot(dx, dy) < 10) return;
      dragStart.current.intent = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
    }
    if (dragStart.current.intent !== "horizontal") return;
    const raw = dragStart.current.origin + dx;
    const constrained = raw > 0 ? rubberband(raw, 112) : raw < -112 ? -112 + rubberband(raw + 112, 112) : raw;
    updateTranslate(constrained);
    const history = velocityHistory.current;
    history.push({ x: event.clientX, time: performance.now() });
    velocityHistory.current = history.slice(-5);
  };
  const onPointerUp = () => {
    if (!dragStart.current) return;
    const history = velocityHistory.current;
    const last = history.at(-1);
    const first = history.find((sample) => last && last.time - sample.time <= 100) ?? history[0];
    const velocity = first && last && last.time > first.time ? ((last.x - first.x) / (last.time - first.time)) * 1000 : 0;
    const projected = translateLive.current + project(velocity, 0.99);
    const commits = dragStart.current.intent === "horizontal" && Math.abs(projected + 112) < Math.abs(projected);
    if (commits) {
      markRead.mutate(true);
      showToast("Annonce marquée comme vue — touchez l’œil pour annuler");
    }
    dragStart.current = null;
    spring.current?.();
    spring.current = springValue({
      from: translateLive.current,
      target: 0,
      velocity,
      damping: Math.abs(velocity) > 120 ? 0.8 : 1,
      response: Math.abs(velocity) > 120 ? 0.3 : 0.4,
      onUpdate: (value) => updateTranslate(value > 0 ? rubberband(value, 112) : value < -112 ? -112 + rubberband(value + 112, 112) : value)
    });
  };
  return <article className={`feed-card ${item.isRead ? "read" : ""}`}>
    <div className="swipe-action"><Icon name="check"/><span>Vue</span></div>
    <div className="feed-card-inner" style={{ transform: `translateX(${translate}px)` }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <div className="card-visual"><ImageCarousel item={item}/><div className="card-meta"><div className="search-tags">{item.searches.map((search) => <span key={search.id} style={{ "--tag": search.color } as React.CSSProperties}>{search.name}</span>)}</div><span>{relativeDate(item.publishedAt)}</span></div></div>
      <div className="card-content">
        <button className="card-title" onClick={() => navigate(`/items/${item.id}`)}><span>{item.title}</span><Icon name="chevron" size={20}/></button>
        <div className="item-details"><strong>{formatPrice(item.price, item.currency)}</strong><span>{[item.brand, item.size, item.condition === "very_good" ? "Très bon état" : "Bon état"].filter(Boolean).join(" · ")}</span></div>
        <div className="card-actions"><button className="ghost-button" onClick={() => markRead.mutate(!item.isRead)} aria-label={item.isRead ? "Marquer comme non vue" : "Marquer comme vue"}><Icon name="eye" size={19}/>{item.isRead ? "Revoir" : "Marquer vue"}</button><a className="compact-primary" href={item.url} target="_blank" rel="noopener noreferrer">Voir l’article <Icon name="external" size={17}/></a></div>
      </div>
    </div>
  </article>;
}

function FeedPage({ navigate }: { navigate: (path: string) => void }) {
  const { range, setRange, searchFilter, setSearchFilter } = useUiStore();
  const searches = useQuery({ queryKey: ["searches"], queryFn: () => apiFetch<SavedSearch[]>("/api/searches"), refetchInterval: 30_000 });
  const feed = useInfiniteQuery({
    queryKey: ["feed", range, searchFilter],
    initialPageParam: "",
    queryFn: ({ pageParam }) => apiFetch<FeedPage>(`/api/feed?range=${range}&limit=20${searchFilter ? `&searchId=${encodeURIComponent(searchFilter)}` : ""}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: 15_000
  });
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  return <PullToRefresh onRefresh={() => feed.refetch()}>
    <section className="feed-overview"><Header title="Nouvelles pépites" subtitle={items.length ? `${items.length} annonce${items.length > 1 ? "s" : ""} dans votre radar` : "Votre radar personnel est actif"} action={<div className="live-pill"><span/>En veille</div>}/><InstallCard/></section>
    <section className="feed-controls" aria-label="Filtres du feed">
      <div className="segmented">{(["today", "week", "all"] as const).map((value) => <button key={value} className={range === value ? "active" : ""} onClick={() => setRange(value)}>{value === "today" ? "Aujourd’hui" : value === "week" ? "Cette semaine" : "Tout"}</button>)}</div>
      <select value={searchFilter ?? ""} onChange={(event) => setSearchFilter(event.target.value || undefined)} aria-label="Filtrer par recherche"><option value="">Toutes les recherches</option>{searches.data?.filter((search) => search.enabled).map((search) => <option key={search.id} value={search.id}>{search.name}</option>)}</select>
    </section>
    {feed.isLoading && <CardSkeletons/>}
    {feed.isError && <ErrorState message="Le feed n’a pas pu être actualisé." retry={() => void feed.refetch()}/>} 
    {!feed.isLoading && !feed.isError && !items.length && <EmptyState icon="feed" title="Le radar est calme" text="Les nouvelles annonces apparaîtront ici dès leur détection."/>}
    <section className="feed-list">{items.map((item) => <FeedCard key={item.id} item={item} navigate={navigate}/>)}</section>
    {feed.hasNextPage && <button className="load-more" onClick={() => void feed.fetchNextPage()} disabled={feed.isFetchingNextPage}>{feed.isFetchingNextPage ? "Chargement…" : "Afficher plus"}</button>}
  </PullToRefresh>;
}

function CardSkeletons() {
  return <section className="feed-list" aria-label="Chargement">{[1, 2].map((id) => <div className="feed-card skeleton-card" key={id}><div className="skeleton image"/><div className="skeleton-lines"><span/><span/><span/></div></div>)}</section>;
}

function EmptyState({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return <div className="empty-state"><div><Icon name={icon} size={32}/></div><h2>{title}</h2><p>{text}</p></div>;
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <div className="error-state"><Icon name="offline" size={30}/><div><strong>Connexion interrompue</strong><p>{message} Le contenu déjà chargé reste disponible.</p></div><button onClick={retry}>Réessayer</button></div>;
}

function SearchCard({ search, onEdit }: { search: SavedSearch; onEdit: () => void }) {
  const queryClient = useQueryClient();
  const showToast = useUiStore((state) => state.showToast);
  const update = useMutation({ mutationFn: (input: Partial<SavedSearch>) => apiFetch<SavedSearch>(`/api/searches/${search.id}`, { method: "PATCH", ...jsonBody(input) }), onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["searches"] }); } });
  const run = useMutation({ mutationFn: () => apiFetch(`/api/searches/${search.id}/run`, { method: "POST" }), onSuccess: () => { showToast("Recherche actualisée"); void queryClient.invalidateQueries({ queryKey: ["feed"] }); void queryClient.invalidateQueries({ queryKey: ["searches"] }); } });
  const archive = useMutation({ mutationFn: () => apiFetch(`/api/searches/${search.id}`, { method: "DELETE" }), onSuccess: () => { showToast("Recherche archivée"); void queryClient.invalidateQueries({ queryKey: ["searches"] }); } });
  const summary = [search.query || "Tous les articles", ...search.filters.brands, ...search.filters.sizes].slice(0, 4).join(" · ");
  return <article className={`search-card ${search.enabled ? "active" : "inactive"}`}>
    <div className="search-color" style={{ background: search.color }}/>
    <div className="search-card-main"><div className="search-card-top"><div><span className={`status-dot ${search.enabled ? "on" : ""}`}/><strong>{search.name}</strong></div><label className="switch"><input type="checkbox" checked={search.enabled} onChange={(event) => update.mutate({ enabled: event.target.checked })}/><span/></label></div>
      <p>{summary}</p><div className="search-health"><span><Icon name="refresh" size={15}/>{search.lastPolledAt ? `Vérifiée ${relativeDate(search.lastPolledAt)}` : "Initialisation…"}</span>{search.lastError && <span className="warning">Attention requise</span>}</div>
      <div className="search-actions"><button onClick={onEdit}><Icon name="edit" size={17}/>Modifier</button><button onClick={() => run.mutate()} disabled={run.isPending}><Icon name="refresh" size={17}/>{run.isPending ? "Scan…" : "Scanner"}</button><button className="danger" aria-label={`Archiver ${search.name}`} onClick={() => { if (confirm(`Archiver « ${search.name} » ?`)) archive.mutate(); }}><Icon name="trash" size={17}/></button></div>
    </div>
  </article>;
}

function SearchesPage() {
  const openSearchModal = useUiStore((state) => state.openSearchModal);
  const searches = useQuery({ queryKey: ["searches"], queryFn: () => apiFetch<SavedSearch[]>("/api/searches"), refetchInterval: 30_000 });
  const active = searches.data?.filter((search) => search.enabled).length ?? 0;
  return <>
    <Header title="Mes recherches" subtitle={`${active} active${active > 1 ? "s" : ""} · surveillance côté serveur`} action={<button className="header-add" onClick={() => openSearchModal()}><Icon name="plus"/>Ajouter</button>}/>
    <div className="guardian-summary"><div className="guardian-orbit"><Icon name="shield" size={28}/><span/></div><div><strong>{active ? "Surveillance continue" : "Radar en pause"}</strong><p>{active ? "L’iPhone peut dormir : le worker continue sa veille." : "Activez une recherche pour relancer le radar."}</p></div></div>
    {searches.isLoading && <div className="search-list"><div className="search-card skeleton-card"/><div className="search-card skeleton-card"/></div>}
    {!searches.isLoading && !searches.data?.length && <EmptyState icon="search" title="Créez votre premier radar" text="Combinez mots-clés, exclusions, marques, tailles et prix."/>}
    <section className="search-list">{searches.data?.map((search) => <SearchCard key={search.id} search={search} onEdit={() => openSearchModal(search)}/>)}</section>
  </>;
}

const emptyFilters: SearchFilters = { brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} };
const colors = ["#54D6B7", "#6FA8FF", "#AA8BFA", "#FF9E72", "#F1C75B", "#EC7E9C"];

function SearchModal() {
  const { searchModalOpen, editingSearch, closeSearchModal, showToast } = useUiStore();
  const queryClient = useQueryClient();
  const definitions = useQuery({ queryKey: ["filter-definitions"], queryFn: () => apiFetch<FilterDefinition[]>("/api/filter-definitions"), enabled: searchModalOpen });
  const modalRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const sheetSpring = useRef<(() => void) | null>(null);
  const sheetGesture = useRef<{ startY: number; origin: number; current: number; history: Array<{ y: number; time: number }> } | null>(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [includes, setIncludes] = useState("");
  const [excludes, setExcludes] = useState("");
  const [includeMode, setIncludeMode] = useState<"all" | "any">("all");
  const [color, setColor] = useState(colors[0]!);
  const [enabled, setEnabled] = useState(true);
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);
  const [section, setSection] = useState<"essentials" | "filters">("essentials");
  useEffect(() => {
    if (!searchModalOpen) return;
    setName(editingSearch?.name ?? ""); setQuery(editingSearch?.query ?? "");
    setIncludes(editingSearch?.includeTerms.join(", ") ?? ""); setExcludes(editingSearch?.excludeTerms.join(", ") ?? "");
    setIncludeMode(editingSearch?.includeMode ?? "all"); setColor(editingSearch?.color ?? colors[0]!); setEnabled(editingSearch?.enabled ?? true);
    setFilters(editingSearch ? structuredClone(editingSearch.filters) : structuredClone(emptyFilters)); setSection("essentials");
  }, [searchModalOpen, editingSearch]);
  useEffect(() => {
    if (!searchModalOpen) return;
    const frame = requestAnimationFrame(() => {
      const modal = modalRef.current;
      if (!modal) return;
      const start = Math.min(72, modal.getBoundingClientRect().height * 0.12);
      const apply = (value: number) => {
        const progress = Math.max(0, Math.min(1, value / Math.max(1, modal.getBoundingClientRect().height)));
        modal.style.transform = `translate3d(0, ${value}px, 0) scale(${1 - progress * 0.015})`;
        backdropRef.current?.style.setProperty("--sheet-progress", String(progress));
      };
      apply(start);
      sheetSpring.current = springValue({ from: start, target: 0, damping: 1, response: 0.35, onUpdate: apply });
    });
    return () => { cancelAnimationFrame(frame); sheetSpring.current?.(); };
  }, [searchModalOpen]);
  const mutation = useMutation({
    mutationFn: (input: CreateSearchInput) => editingSearch
      ? apiFetch(`/api/searches/${editingSearch.id}`, { method: "PATCH", ...jsonBody(input) })
      : apiFetch("/api/searches", { method: "POST", ...jsonBody(input) }),
    onSuccess: () => { showToast(editingSearch ? "Recherche mise à jour" : "Radar créé — baseline en cours"); closeSearchModal(); void queryClient.invalidateQueries({ queryKey: ["searches"] }); },
  });
  if (!searchModalOpen) return null;
  const applySheetPosition = (value: number) => {
    const modal = modalRef.current;
    if (!modal) return;
    const height = Math.max(1, modal.getBoundingClientRect().height);
    const progress = Math.max(0, Math.min(1, value / height));
    modal.style.transform = `translate3d(0, ${value}px, 0) scale(${1 - progress * 0.015})`;
    modal.style.opacity = String(1 - progress * 0.18);
    backdropRef.current?.style.setProperty("--sheet-progress", String(progress));
  };
  const springSheetTo = (from: number, target: number, velocity = 0, onComplete?: () => void) => {
    sheetSpring.current?.();
    sheetSpring.current = springValue({
      from, target, velocity,
      damping: Math.abs(velocity) > 120 ? 0.8 : 1,
      response: Math.abs(velocity) > 120 ? 0.3 : 0.4,
      onUpdate: applySheetPosition,
      onComplete
    });
  };
  const dismissModal = () => {
    const modal = modalRef.current;
    if (!modal) { closeSearchModal(); return; }
    const matrix = new DOMMatrixReadOnly(getComputedStyle(modal).transform);
    springSheetTo(matrix.m42, modal.getBoundingClientRect().height, 0, closeSearchModal);
  };
  const onSheetPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const modal = modalRef.current;
    if (!modal) return;
    sheetSpring.current?.();
    const current = new DOMMatrixReadOnly(getComputedStyle(modal).transform).m42;
    applySheetPosition(current);
    sheetGesture.current = { startY: event.clientY, origin: current, current, history: [{ y: event.clientY, time: performance.now() }] };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onSheetPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = sheetGesture.current;
    const modal = modalRef.current;
    if (!gesture || !modal) return;
    const delta = event.clientY - gesture.startY;
    if (Math.abs(delta) < 10 && gesture.current === gesture.origin) return;
    const raw = gesture.origin + delta;
    gesture.current = raw < 0 ? rubberband(raw, modal.getBoundingClientRect().height) : raw;
    gesture.history = [...gesture.history, { y: event.clientY, time: performance.now() }].slice(-5);
    applySheetPosition(gesture.current);
  };
  const onSheetPointerUp = () => {
    const gesture = sheetGesture.current;
    const modal = modalRef.current;
    if (!gesture || !modal) return;
    const last = gesture.history.at(-1);
    const first = gesture.history.find((sample) => last && last.time - sample.time <= 100) ?? gesture.history[0];
    const velocity = first && last && last.time > first.time ? ((last.y - first.y) / (last.time - first.time)) * 1000 : 0;
    const height = modal.getBoundingClientRect().height;
    const endpoint = gesture.current + project(velocity, 0.99);
    const dismiss = Math.abs(endpoint - height) < Math.abs(endpoint);
    sheetGesture.current = null;
    springSheetTo(gesture.current, dismiss ? height : 0, velocity, dismiss ? closeSearchModal : undefined);
  };
  const setFilter = (key: string, value: unknown) => setFilters((current) => ({ ...current, [key]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    mutation.mutate({
      name, query, includeTerms: includes.split(",").map((value) => value.trim()).filter(Boolean), includeMode,
      excludeTerms: excludes.split(",").map((value) => value.trim()).filter(Boolean), market: "FR", enabled, color, filters
    });
  };
  return <div className="modal-backdrop" ref={backdropRef} role="presentation"><section ref={modalRef} className="search-modal" role="dialog" aria-modal="true" aria-label={editingSearch ? "Modifier la recherche" : "Nouvelle recherche"}>
    <div className="sheet-handle-zone" onPointerDown={onSheetPointerDown} onPointerMove={onSheetPointerMove} onPointerUp={onSheetPointerUp} onPointerCancel={onSheetPointerUp}><div className="sheet-handle"/></div><header><button className="icon-button" onClick={dismissModal} aria-label="Fermer"><Icon name="close"/></button><div><p className="eyebrow">Radar personnel</p><h2>{editingSearch ? "Modifier la recherche" : "Nouvelle recherche"}</h2></div><button className="save-top" form="search-form" type="submit" disabled={mutation.isPending}>Enregistrer</button></header>
    <div className="modal-tabs"><button className={section === "essentials" ? "active" : ""} onClick={() => setSection("essentials")}>Essentiel</button><button className={section === "filters" ? "active" : ""} onClick={() => setSection("filters")}>Filtres avancés</button></div>
    <form id="search-form" onSubmit={submit}>
      {section === "essentials" ? <>
        <label>Nom du radar<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex. Salomon XT-6 sous 100 €" minLength={2} maxLength={80} required autoFocus/></label>
        <label>Recherche principale<div className="input-with-icon"><Icon name="search" size={19}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Mots recherchés"/></div></label>
        <fieldset><legend>Mots-clés obligatoires</legend><div className="inline-control"><select value={includeMode} onChange={(event) => setIncludeMode(event.target.value as "all" | "any")}><option value="all">Tous</option><option value="any">Au moins un</option></select><input value={includes} onChange={(event) => setIncludes(event.target.value)} placeholder="gore-tex, noir, homme"/></div><small>Séparez les termes par une virgule.</small></fieldset>
        <label>Exclusions<input value={excludes} onChange={(event) => setExcludes(event.target.value)} placeholder="enfant, abîmé, réplique"/><small>Comparaison sans casse ni accents sur le titre et la description.</small></label>
        <fieldset><legend>Couleur du radar</legend><div className="color-picker">{colors.map((option) => <button type="button" key={option} className={color === option ? "selected" : ""} style={{ background: option }} onClick={() => setColor(option)} aria-label={`Couleur ${option}`}>{color === option && <Icon name="check" size={18}/>}</button>)}</div></fieldset>
        <label className="toggle-row"><div><strong>Activer immédiatement</strong><span>La première collecte crée une baseline sans notification.</span></div><span className="switch"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)}/><span/></span></label>
      </> : <div className="dynamic-filters">
        {definitions.isLoading && <span className="loader"/>}
        {definitions.data?.map((definition) => <DynamicFilter key={definition.key} definition={definition} filters={filters} setFilter={setFilter}/>) }
      </div>}
      {mutation.isError && <p className="form-error" role="alert">{mutation.error instanceof Error ? mutation.error.message : "Enregistrement impossible"}</p>}
      <button className="primary-button full modal-submit" disabled={mutation.isPending}>{mutation.isPending ? "Enregistrement…" : editingSearch ? "Mettre à jour le radar" : "Créer le radar"}</button>
    </form>
  </section></div>;
}

function DynamicFilter({ definition, filters, setFilter }: { definition: FilterDefinition; filters: SearchFilters; setFilter: (key: string, value: unknown) => void }) {
  const value = (filters as unknown as Record<string, unknown>)[definition.key];
  if (definition.type === "multi") {
    const selected = Array.isArray(value) ? value as string[] : [];
    return <fieldset><legend>{definition.label}</legend><div className="filter-chips">{definition.options?.map((option) => <button type="button" key={option.value} className={selected.includes(option.value) ? "selected" : ""} onClick={() => setFilter(definition.key, selected.includes(option.value) ? selected.filter((item) => item !== option.value) : [...selected, option.value])}>{option.label}</button>)}</div></fieldset>;
  }
  if (definition.type === "single") return <label>{definition.label}<select value={typeof value === "string" ? value : ""} onChange={(event) => setFilter(definition.key, event.target.value || undefined)}><option value="">Tous</option>{definition.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
  if (definition.type === "number") return <label>{definition.label}<div className="price-input"><input type="number" inputMode="decimal" min="0" value={typeof value === "number" ? value : ""} onChange={(event) => setFilter(definition.key, event.target.value ? Number(event.target.value) : undefined)}/><span>{definition.unit}</span></div></label>;
  return <label>{definition.label}<input value={typeof value === "string" ? value : ""} onChange={(event) => setFilter(definition.key, event.target.value || undefined)}/></label>;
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
    <Header title="Réglages" subtitle="Installation, notifications et santé du Guardian"/>
    <section className="settings-section"><h2>Apparence</h2><div className="theme-options" role="group" aria-label="Choisir l’apparence">
      <button className={theme === "light" ? "selected" : ""} onClick={() => setTheme("light")} aria-pressed={theme === "light"}><span className="theme-preview light"><Icon name="sun" size={18}/></span><span><strong>Clair</strong><small>Fond papier et contrastes doux</small></span>{theme === "light" && <Icon name="check" size={18}/>}</button>
      <button className={theme === "dark" ? "selected" : ""} onClick={() => setTheme("dark")} aria-pressed={theme === "dark"}><span className="theme-preview dark"><Icon name="moon" size={18}/></span><span><strong>Sombre</strong><small>Noir, blanc et gris uniquement</small></span>{theme === "dark" && <Icon name="check" size={18}/>}</button>
    </div></section>
    <section className="settings-section"><h2>Notifications</h2>
      <div className="setting-card featured"><div className="setting-icon"><Icon name="bell"/></div><div><strong>Web Push iPhone</strong><span>{!isStandalone() ? "Installez la PWA avant l’activation" : pushEnabled ? "Actives sur cet appareil" : "Prêtes à être activées"}</span></div><button className={pushEnabled ? "secondary-button" : "primary-button"} onClick={() => void togglePush()} disabled={pushBusy}>{pushBusy ? "…" : pushEnabled ? "Désactiver" : "Activer"}</button></div>
      {!isStandalone() && <div className="install-steps"><span>1</span><p>Ouvrez cette page dans <strong>Safari</strong>.</p><span>2</span><p>Touchez <strong>Partager</strong> puis « Sur l’écran d’accueil ».</p><span>3</span><p>Ouvrez l’icône Guardian et revenez ici.</p></div>}
      {pushEnabled && <button className="settings-action" onClick={() => void testPush()}><span><Icon name="bell"/>Envoyer une notification de test</span><Icon name="chevron"/></button>}
    </section>
    <section className="settings-section"><h2>Ouverture d’une alerte</h2><div className="choice-cards"><button className={settings.data?.pushDestination === "guardian" ? "selected" : ""} onClick={() => updateSettings.mutate({ pushDestination: "guardian" })}><Icon name="shield"/><strong>Fiche Guardian</strong><span>Contexte, photos et état de lecture</span></button><button className={settings.data?.pushDestination === "vinted" ? "selected" : ""} onClick={() => updateSettings.mutate({ pushDestination: "vinted" })}><Icon name="external"/><strong>Vinted direct</strong><span>Redirection immédiate vers Safari</span></button></div></section>
    <section className="settings-section"><h2>Santé du service</h2><div className="status-grid"><StatusMetric label="Provider" value={status.data?.provider.ok ? "Opérationnel" : "Dégradé"} good={status.data?.provider.ok}/><StatusMetric label="Radars actifs" value={String(status.data?.activeSearches ?? "—")}/><StatusMetric label="Latence p50" value={status.data?.latencyP50Ms ? `${status.data.latencyP50Ms} ms` : "—"}/><StatusMetric label="File push" value={String(status.data?.outboxPending ?? "—")} good={status.data?.outboxPending === 0}/></div><p className="status-note"><span className="status-dot on"/>Dernier passage {status.data?.lastTickAt ? relativeDate(status.data.lastTickAt) : "en attente"} · cycle {config.pollIntervalSeconds}s</p></section>
    <section className="settings-section"><h2>Stockage local</h2><div className="settings-action static"><span><Icon name="offline"/><div><strong>Feed hors ligne</strong><small>{settings.data?.offlineItemLimit ?? 500} annonces · rétention serveur {settings.data?.feedRetentionDays ?? 90} jours</small></div></span><Icon name="check"/></div></section>
    <button className="logout-button" onClick={() => void signOut()}>Verrouiller Guardian et effacer le cache local</button>
    <footer className="app-footer"><span className="app-footer-mark" aria-hidden>G</span><span>PGA Guardian 1.0 · Conçu pour iPhone</span></footer>
  </>;
}

function StatusMetric({ label, value, good }: { label: string; value: string; good?: boolean }) { return <div><span>{label}</span><strong className={good ? "good" : ""}>{value}</strong></div>; }

function ItemDetail({ id, navigate }: { id: string; navigate: (path: string) => void }) {
  const queryClient = useQueryClient();
  const item = useQuery({ queryKey: ["item", id], queryFn: () => apiFetch<FeedItem>(`/api/items/${id}`) });
  useEffect(() => {
    if (item.data && !item.data.isRead) void apiFetch(`/api/items/${id}/read`, { method: "POST", ...jsonBody({ read: true }) }).then(() => void queryClient.invalidateQueries({ queryKey: ["feed"] }));
  }, [item.data, id, queryClient]);
  if (item.isLoading) return <main className="detail-page"><div className="detail-header"><button className="round-back" onClick={() => history.back()} aria-label="Retour"><Icon name="arrow"/></button><BrandMark compact/></div><CardSkeletons/></main>;
  if (!item.data) return <main className="detail-page"><ErrorState message="Cette annonce n’est plus disponible." retry={() => void item.refetch()}/></main>;
  const data = item.data;
  return <main className="detail-page"><div className="detail-header"><button className="round-back" onClick={() => { if (history.length > 1) history.back(); else navigate("/"); }} aria-label="Retour"><Icon name="arrow"/></button><BrandMark compact/><a href={data.url} target="_blank" rel="noopener noreferrer" className="round-back" aria-label="Ouvrir sur Vinted"><Icon name="external"/></a></div><ImageCarousel item={data} large/><section className="detail-content"><div className="search-tags">{data.searches.map((search) => <span key={search.id} style={{ "--tag": search.color } as React.CSSProperties}>{search.name}</span>)}</div><div className="detail-title"><div><p>{relativeDate(data.publishedAt)}</p><h1>{data.title}</h1></div><strong>{formatPrice(data.price, data.currency)}</strong></div><div className="detail-facts"><span><small>Marque</small>{data.brand ?? "—"}</span><span><small>Taille</small>{data.size ?? "—"}</span><span><small>État</small>{data.condition === "very_good" ? "Très bon" : "Bon"}</span><span><small>Vendeur</small>{data.sellerName ?? "—"}</span></div><h2>Description</h2><p className="description">{data.description}</p><a className="primary-button full sticky-cta" href={data.url} target="_blank" rel="noopener noreferrer">Voir l’article sur Vinted <Icon name="external" size={19}/></a></section></main>;
}

function OpenRedirect({ id, navigate }: { id: string; navigate: (path: string) => void }) {
  const item = useQuery({ queryKey: ["item", id], queryFn: () => apiFetch<FeedItem>(`/api/items/${id}`) });
  useEffect(() => { if (item.data?.url) window.location.replace(item.data.url); }, [item.data]);
  return <main className="redirect-screen"><BrandMark/><span className="loader"/><h1>Ouverture de l’article…</h1><p>Vous allez être redirigé vers Vinted dans Safari.</p>{item.data && <a className="primary-button" href={item.data.url}>Continuer</a>}{item.isError && <button className="secondary-button" onClick={() => navigate(`/items/${id}`)}>Ouvrir la fiche Guardian</button>}</main>;
}

function BottomNav() {
  const { tab, setTab } = useUiStore();
  const tabs: Array<{ id: AppTab; label: string; icon: IconName }> = [{ id: "feed", label: "Feed", icon: "feed" }, { id: "searches", label: "Recherches", icon: "search" }, { id: "settings", label: "Réglages", icon: "settings" }];
  return <nav className="bottom-nav" aria-label="Navigation principale">{tabs.map((item) => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}><Icon name={item.icon}/><span>{item.label}</span></button>)}</nav>;
}

function Shell({ navigate }: { navigate: (path: string) => void }) {
  const { tab, openSearchModal } = useUiStore();
  return <div className={`app-shell tab-${tab}`}><main className="app-content">{tab === "feed" && <FeedPage navigate={navigate}/>} {tab === "searches" && <SearchesPage/>} {tab === "settings" && <SettingsPage/>}</main>{tab !== "settings" && <button className="floating-add" onClick={() => openSearchModal()} aria-label="Créer une recherche"><Icon name="plus" size={29}/></button>}<BottomNav/><SearchModal/></div>;
}

export function App() {
  const { path, navigate } = useAppRoute();
  const itemMatch = path.match(/^\/items\/([^/]+)$/);
  const openMatch = path.match(/^\/open\/([^/]+)$/);
  return <><UpdatePrompt/>{itemMatch ? <ItemDetail id={itemMatch[1]!} navigate={navigate}/> : openMatch ? <OpenRedirect id={openMatch[1]!} navigate={navigate}/> : <Shell navigate={navigate}/>}<Toast/></>;
}
