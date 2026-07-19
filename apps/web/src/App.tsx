import {
  useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode
} from "react";
import {
  useInfiniteQuery, useMutation, useQuery, useQueryClient
} from "@tanstack/react-query";
import { useRegisterSW } from "virtual:pwa-register/react";
import type {
  CreateSearchInput, FeedItem, FeedPage, PublicConfig, SavedSearch, SearchFilters, UserSettings,
  VintedBrandOption, VintedCategoryOption, VintedFilterCatalog, WorkerStatus
} from "@pga/contracts";
import { apiFetch, getPublicConfig, jsonBody } from "./api";
import { BrandMark } from "./auth";
import { useAuthStore } from "./auth-store";
import { disablePush, enablePush, getPushSubscription, isStandalone } from "./pwa";
import { type AppTab, useUiStore } from "./stores";

type IconName = "feed" | "search" | "settings" | "plus" | "bell" | "shield" | "arrow" | "refresh" | "check" | "trash" | "edit" | "close" | "external" | "offline" | "chevron" | "eye" | "sun" | "moon" | "system";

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
    moon: <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z"/>,
    system: <><rect x="4" y="4" width="16" height="12" rx="1.8"/><path d="M9 20h6M12 16v4M8 9h8"/></>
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
    const change = () => setPath(window.location.pathname);
    window.addEventListener("popstate", change);
    return () => window.removeEventListener("popstate", change);
  }, []);
  const navigate = (next: string) => {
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
  const ref = useRef<HTMLDivElement>(null);
  const images = item.images.filter((image) => Boolean(image.url) && !failedImages.has(image.url));
  const onScroll = () => {
    const element = ref.current;
    if (element) setIndex(Math.round(element.scrollLeft / Math.max(1, element.clientWidth)));
  };
  return <div className={`carousel-wrap ${large ? "large" : ""} ${images.length && !loadedImages.has(images[0]!.url) ? "is-loading" : ""}`}>
    <div className="carousel" ref={ref} onScroll={onScroll}>
      {images.length ? images.map((image, imageIndex) => <img key={`${image.url}-${imageIndex}`} src={image.url} alt={image.alt ?? item.title} loading={imageIndex ? "lazy" : "eager"} fetchPriority={imageIndex === 0 ? "high" : "auto"} decoding="async" referrerPolicy="no-referrer" onLoad={() => setLoadedImages((current) => new Set(current).add(image.url))} onError={() => setFailedImages((current) => new Set(current).add(image.url))} />)
        : <div className="image-fallback"><Icon name="shield" size={42}/></div>}
    </div>
    {images.length > 1 && <div className="carousel-dots">{images.map((_, dot) => <span key={dot} className={dot === index ? "active" : ""}/>)}</div>}
  </div>;
}

function FeedCard({ item, navigate }: { item: FeedItem; navigate: (path: string) => void }) {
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
  return <article className={`feed-card ${item.isRead ? "read" : ""}`}>
    <button type="button" className="feed-card-open" onClick={openItem} aria-label={`Ouvrir l’annonce ${item.title}`}>
      <div className="card-visual"><ImageCarousel item={item}/><div className="card-meta"><div className="search-tags">{item.searches.map((search) => <span key={search.id} style={{ "--tag": search.color } as React.CSSProperties}>{search.name}</span>)}</div><span>{relativeDate(item.publishedAt)}</span></div></div>
      <div className="card-content">
        <div className="card-title"><span>{item.title}</span><Icon name="chevron" size={20}/></div>
        <div className="item-details"><strong>{formatPrice(item.price, item.currency)}</strong><span>{[item.brand, item.size, item.condition && conditionLabel(item.condition)].filter(Boolean).join(" · ")}</span></div>
      </div>
    </button>
    <div className="card-actions"><a className="compact-primary" href={item.url} target="_blank" rel="noopener noreferrer" onClick={() => { if (!item.isRead) markRead.mutate(true); }}>Voir l’article sur Vinted <Icon name="external" size={17}/></a></div>
  </article>;
}

function FeedPage({ navigate }: { navigate: (path: string) => void }) {
  const { searchFilter, setSearchFilter } = useUiStore();
  const searchFilterRef = useRef<HTMLSelectElement>(null);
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
    <section className="feed-list">{items.map((item) => <FeedCard key={item.id} item={item} navigate={navigate}/>)}</section>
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

function SearchCard({ search, onEdit }: { search: SavedSearch; onEdit: () => void }) {
  const queryClient = useQueryClient();
  const showToast = useUiStore((state) => state.showToast);
  const update = useMutation({ mutationFn: (input: Partial<SavedSearch>) => apiFetch<SavedSearch>(`/api/searches/${search.id}`, { method: "PATCH", ...jsonBody(input) }), onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["searches"] }); } });
  const run = useMutation({ mutationFn: () => apiFetch(`/api/searches/${search.id}/run`, { method: "POST" }), onSuccess: () => { showToast("Recherche actualisée"); void queryClient.invalidateQueries({ queryKey: ["feed"] }); void queryClient.invalidateQueries({ queryKey: ["searches"] }); } });
  const archive = useMutation({ mutationFn: () => apiFetch(`/api/searches/${search.id}`, { method: "DELETE" }), onSuccess: () => { showToast("Recherche archivée"); void queryClient.invalidateQueries({ queryKey: ["searches"] }); } });
  const metadata = search.filters.providerSpecific;
  const categoryLabel = typeof metadata.categoryLabel === "string" ? metadata.categoryLabel : undefined;
  const labelValues = (key: string, fallback: string[]) => {
    const value = metadata[key];
    return value && typeof value === "object" && !Array.isArray(value)
      ? fallback.map((id) => (value as Record<string, unknown>)[id]).filter((label): label is string => typeof label === "string")
      : fallback;
  };
  const summary = [search.query, categoryLabel, ...labelValues("brandLabels", search.filters.brands), ...labelValues("sizeLabels", search.filters.sizes)].filter(Boolean).slice(0, 4).join(" · ");
  return <article className={`search-card ${search.enabled ? "active" : "inactive"}`} style={{ "--search-color": search.color } as React.CSSProperties}>
    <div className="search-card-main"><div className="search-card-top"><div><span className="search-color" aria-hidden/><strong>{search.name}</strong></div><label className="switch"><input type="checkbox" checked={search.enabled} disabled={update.isPending} onChange={(event) => update.mutate({ enabled: event.target.checked })}/><span/></label></div>
      <p>{summary || "Filtres Vinted"}</p><div className="search-health"><span><Icon name="refresh" size={15}/>{search.lastPolledAt ? `Vérifiée ${relativeDate(search.lastPolledAt)}` : "Initialisation…"}</span>{search.lastError && <span className="warning">Attention requise</span>}</div>
      <div className="search-actions"><button onClick={onEdit}><Icon name="edit" size={17}/>Modifier</button><button onClick={() => run.mutate()} disabled={run.isPending}><Icon name="refresh" size={17}/>{run.isPending ? "Scan…" : "Scanner"}</button><button className="danger" aria-label={`Archiver ${search.name}`} onClick={() => { if (confirm(`Archiver « ${search.name} » ?`)) archive.mutate(); }}><Icon name="trash" size={17}/></button></div>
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
const colors = ["#54D6B7", "#6FA8FF", "#AA8BFA", "#FF9E72", "#F1C75B", "#EC7E9C"];

const searchWizardSteps = [
  { id: "name", title: "Titre de l’alerte", description: "Donnez un nom reconnaissable à votre alerte." },
  { id: "category", title: "Type de produit", description: "Parcourez toutes les catégories et sous-catégories Vinted." },
  { id: "sizes", title: "Tailles", description: "Choisissez un groupe, puis une ou plusieurs tailles Vinted." },
  { id: "brands", title: "Marques", description: "Recherchez une marque dans le catalogue Vinted." },
  { id: "conditions", title: "État", description: "Sélectionnez un ou plusieurs états proposés par Vinted." },
  { id: "colors", title: "Couleurs", description: "Sélectionnez les couleurs Vinted à surveiller." },
  { id: "price", title: "Fourchette de prix", description: "Indiquez un prix minimum, maximum, ou les deux." },
  { id: "keywords", title: "Mots-clés", description: "Maximum 2 mots, comme dans la barre de recherche Vinted." },
  { id: "summary", title: "Résumé", description: "Vérifiez votre alerte avant de l’enregistrer." }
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

function SearchModal() {
  const { searchModalOpen, editingSearch, closeSearchModal, showToast } = useUiStore();
  const queryClient = useQueryClient();
  const definitions = useQuery({ queryKey: ["filter-definitions"], queryFn: () => apiFetch<VintedFilterCatalog>("/api/filter-definitions"), enabled: searchModalOpen, staleTime: 60 * 60_000 });
  const modalRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const sheetSpring = useRef<(() => void) | null>(null);
  const sheetGesture = useRef<{ startY: number; origin: number; current: number; history: Array<{ y: number; time: number }> } | null>(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [color, setColor] = useState(colors[0]!);
  const [enabled, setEnabled] = useState(true);
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);
  const [stepIndex, setStepIndex] = useState(0);
  const [stepError, setStepError] = useState("");
  const [categoryParentId, setCategoryParentId] = useState<string>();
  const [sizeGroupId, setSizeGroupId] = useState("");
  const [brandSearch, setBrandSearch] = useState("");
  const [debouncedBrandSearch, setDebouncedBrandSearch] = useState("");
  const [categoryLabel, setCategoryLabel] = useState("");
  const [brandLabels, setBrandLabels] = useState<Record<string, string>>({});
  const [sizeLabels, setSizeLabels] = useState<Record<string, string>>({});
  const [colorLabels, setColorLabels] = useState<Record<string, string>>({});
  const brandResults = useQuery({
    queryKey: ["vinted-brands", debouncedBrandSearch],
    queryFn: () => apiFetch<VintedBrandOption[]>(`/api/brands?q=${encodeURIComponent(debouncedBrandSearch)}`),
    enabled: searchModalOpen && stepIndex === 3 && debouncedBrandSearch.length >= 2,
    staleTime: 10 * 60_000
  });
  const categories = definitions.data?.categories ?? [];
  const visibleCategories = useMemo(
    () => categories.filter((category) => category.parent === categoryParentId),
    [categories, categoryParentId]
  );
  const browseTrail = useMemo(() => categoryTrail(categories, categoryParentId), [categories, categoryParentId]);
  const sizeGroup = definitions.data?.sizeGroups.find((group) => group.value === sizeGroupId) ?? definitions.data?.sizeGroups[0];
  useEffect(() => {
    if (!searchModalOpen) return;
    const metadata = editingSearch?.filters.providerSpecific ?? {};
    setName(editingSearch?.name ?? ""); setQuery(editingSearch?.query ?? "");
    setColor(editingSearch?.color ?? colors[0]!); setEnabled(editingSearch?.enabled ?? true);
    setFilters(editingSearch ? structuredClone(editingSearch.filters) : structuredClone(emptyFilters));
    setCategoryLabel(typeof metadata.categoryLabel === "string" ? metadata.categoryLabel : "");
    setBrandLabels(stringMap(metadata.brandLabels)); setSizeLabels(stringMap(metadata.sizeLabels)); setColorLabels(stringMap(metadata.colorLabels));
    setStepIndex(0); setStepError(""); setCategoryParentId(undefined); setSizeGroupId(""); setBrandSearch(""); setDebouncedBrandSearch("");
  }, [searchModalOpen, editingSearch]);
  useEffect(() => {
    if (!searchModalOpen) return;
    const timer = window.setTimeout(() => setDebouncedBrandSearch(brandSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [brandSearch, searchModalOpen]);
  useEffect(() => {
    if (!sizeGroupId && definitions.data?.sizeGroups[0]) setSizeGroupId(definitions.data.sizeGroups[0].value);
    if (!categoryLabel && filters.category) {
      const selected = definitions.data?.categories.find((category) => category.value === filters.category);
      if (selected) setCategoryLabel(selected.path.join(" › "));
    }
  }, [definitions.data, sizeGroupId, categoryLabel, filters.category]);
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
  const selectCategory = (category: VintedCategoryOption) => {
    setFilters((current) => ({ ...current, category: category.value }));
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
    setStepIndex((current) => Math.max(0, current - 1));
  };
  const nextStep = () => {
    if (stepIndex === 0 && name.trim().length < 2) { setStepError("Le titre de l’alerte est obligatoire (2 caractères minimum)."); return; }
    if (stepIndex === 1 && !filters.category) { setStepError("Choisissez un type de produit Vinted."); return; }
    if (stepIndex === 6 && filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
      setStepError("Le prix minimum doit être inférieur au prix maximum."); return;
    }
    setQuery((current) => current.trim());
    setStepError("");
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
  const selectedCategory = categories.find((category) => category.value === filters.category);
  const conditionLabels = Object.fromEntries((definitions.data?.conditions ?? []).map((condition) => [condition.value, condition.label]));
  const renderStep = () => {
    switch (currentStep.id) {
      case "name":
        return <label className="wizard-field">Nom de l’alerte<input value={name} onChange={(event) => { setName(event.target.value); setStepError(""); }} placeholder="Ex. Nike vintage" minLength={2} maxLength={80} required autoFocus/><small>Obligatoire · visible dans votre liste d’alertes.</small></label>;
      case "category":
        return <div className="category-browser">
          {definitions.isLoading && <FilterSkeleton/>}
          {definitions.isError && <ErrorState message="Les catégories Vinted n’ont pas pu être chargées." retry={() => void definitions.refetch()}/>}
          {!definitions.isLoading && <>
            <nav className="category-breadcrumb" aria-label="Chemin de catégorie"><button type="button" onClick={() => setCategoryParentId(undefined)}>Catégories</button>{browseTrail.map((category) => <button type="button" key={category.value} onClick={() => setCategoryParentId(category.value)}><Icon name="chevron" size={13}/>{category.label}</button>)}</nav>
            {categoryParentId && <button type="button" className={`choose-current-category ${filters.category === categoryParentId ? "selected" : ""}`} onClick={() => { const category = categories.find((option) => option.value === categoryParentId); if (category) selectCategory(category); }}><span><small>Choisir ce type</small><strong>{browseTrail.at(-1)?.label}</strong></span>{filters.category === categoryParentId ? <Icon name="check"/> : <Icon name="plus"/>}</button>}
            <div className="category-list">{visibleCategories.map((category) => <button type="button" key={category.value} className={filters.category === category.value ? "selected" : ""} onClick={() => category.hasChildren ? setCategoryParentId(category.value) : selectCategory(category)}><span>{category.label}</span>{category.hasChildren ? <Icon name="chevron" size={18}/> : filters.category === category.value ? <Icon name="check" size={18}/> : null}</button>)}</div>
            {selectedCategory && <p className="selection-note"><Icon name="check" size={16}/>Type choisi : {selectedCategory.path.join(" › ")}</p>}
          </>}
        </div>;
      case "sizes":
        return <div className="wizard-stack"><label className="wizard-field">Groupe de tailles<select value={sizeGroup?.value ?? ""} onChange={(event) => setSizeGroupId(event.target.value)}>{definitions.data?.sizeGroups.map((group) => <option key={group.value} value={group.value}>{group.label}{group.description && group.description !== group.label ? ` — ${group.description}` : ""}</option>)}</select></label><fieldset><legend>Tailles Vinted</legend><div className="filter-chips">{sizeGroup?.options.map((option) => <button type="button" key={option.value} className={filters.sizes.includes(option.value) ? "selected" : ""} onClick={() => toggleOption("sizes", option.value, option.label, setSizeLabels)}>{option.label}</button>)}</div></fieldset></div>;
      case "brands":
        return <div className="wizard-stack"><label className="wizard-field">Search<div className="input-with-icon"><Icon name="search" size={19}/><input value={brandSearch} onChange={(event) => setBrandSearch(event.target.value)} placeholder="Search" autoComplete="off" autoFocus/></div><small>Entrez au moins 2 caractères. Les résultats viennent directement de Vinted.</small></label>{filters.brands.length > 0 && <div className="selected-options">{filters.brands.map((id) => <button type="button" key={id} onClick={() => toggleOption("brands", id, brandLabels[id], setBrandLabels)}>{brandLabels[id] ?? id}<Icon name="close" size={14}/></button>)}</div>}{brandResults.isFetching && <p className="inline-loading">Recherche sur Vinted…</p>}{debouncedBrandSearch.length >= 2 && !brandResults.isFetching && <div className="brand-results">{brandResults.data?.map((brand) => <button type="button" key={brand.value} className={filters.brands.includes(brand.value) ? "selected" : ""} onClick={() => toggleOption("brands", brand.value, brand.label, setBrandLabels)}><span><strong>{brand.label}</strong>{brand.itemCount !== undefined && <small>{new Intl.NumberFormat("fr-FR").format(brand.itemCount)} articles</small>}</span>{filters.brands.includes(brand.value) && <Icon name="check" size={18}/>}</button>)}{brandResults.data?.length === 0 && <p>Aucune marque Vinted trouvée.</p>}</div>}</div>;
      case "conditions":
        return <fieldset><legend>États Vinted</legend><div className="filter-chips vertical">{definitions.data?.conditions.map((option) => <button type="button" key={option.value} className={filters.conditions.includes(option.value) ? "selected" : ""} onClick={() => toggleOption("conditions", option.value)}>{option.label}{filters.conditions.includes(option.value) && <Icon name="check" size={17}/>}</button>)}</div></fieldset>;
      case "colors":
        return <fieldset><legend>Couleurs Vinted</legend><div className="vinted-colors">{definitions.data?.colors.map((option) => <button type="button" key={option.value} className={filters.colors.includes(option.value) ? "selected" : ""} onClick={() => toggleOption("colors", option.value, option.label, setColorLabels)}><i style={{ background: option.hex || "conic-gradient(#ef4444, #eab308, #22c55e, #3b82f6, #a855f7, #ef4444)" }}/><span>{option.label}</span>{filters.colors.includes(option.value) && <Icon name="check" size={17}/>}</button>)}</div></fieldset>;
      case "price":
        return <div className="price-range"><label className="wizard-field">Prix minimum<div className="price-input"><input type="number" inputMode="decimal" min="0" step="0.01" value={filters.minPrice ?? ""} onChange={(event) => setFilters((current) => ({ ...current, minPrice: event.target.value === "" ? undefined : Number(event.target.value) }))} placeholder="0"/><span>€</span></div></label><label className="wizard-field">Prix maximum<div className="price-input"><input type="number" inputMode="decimal" min="0" step="0.01" value={filters.maxPrice ?? ""} onChange={(event) => setFilters((current) => ({ ...current, maxPrice: event.target.value === "" ? undefined : Number(event.target.value) }))} placeholder="Sans limite"/><span>€</span></div></label></div>;
      case "keywords": {
        const wordCount = query.trim() ? query.trim().split(/\s+/).length : 0;
        return <label className="wizard-field">Mots-clés<div className="input-with-icon"><Icon name="search" size={19}/><input value={query} onChange={(event) => { const normalized = event.target.value.replace(/\s+/g, " ").replace(/^ /, ""); if (!normalized.trim() || normalized.trim().split(" ").length <= 2) setQuery(normalized); }} placeholder="Ex. veste vintage" maxLength={80} autoFocus/></div><small>{wordCount}/2 mots · envoyés dans la barre de recherche Vinted.</small></label>;
      }
      case "summary":
        return <div className="wizard-summary"><div className="summary-list"><span><small>Titre</small><strong>{name}</strong></span><span><small>Type de produit</small><strong>{categoryLabel || selectedCategory?.path.join(" › ")}</strong></span><span><small>Tailles</small><strong>{filters.sizes.map((id) => sizeLabels[id] ?? id).join(", ") || "Toutes"}</strong></span><span><small>Marques</small><strong>{filters.brands.map((id) => brandLabels[id] ?? id).join(", ") || "Toutes"}</strong></span><span><small>État</small><strong>{filters.conditions.map((id) => conditionLabels[id] ?? id).join(", ") || "Tous"}</strong></span><span><small>Couleurs</small><strong>{filters.colors.map((id) => colorLabels[id] ?? id).join(", ") || "Toutes"}</strong></span><span><small>Prix</small><strong>{filters.minPrice === undefined && filters.maxPrice === undefined ? "Tous" : `${filters.minPrice ?? 0} € – ${filters.maxPrice === undefined ? "sans limite" : `${filters.maxPrice} €`}`}</strong></span><span><small>Mots-clés</small><strong>{query || "Aucun"}</strong></span></div><fieldset><legend>Couleur de l’alerte</legend><div className="color-picker">{colors.map((option) => <button type="button" key={option} className={color === option ? "selected" : ""} style={{ background: option }} onClick={() => setColor(option)} aria-label={`Couleur ${option}`}>{color === option && <Icon name="check" size={18}/>}</button>)}</div></fieldset><label className="toggle-row"><div><strong>Activer immédiatement</strong><span>La première collecte crée une baseline sans notification.</span></div><span className="switch"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)}/><span/></span></label></div>;
    }
  };
  return <div className="modal-backdrop" ref={backdropRef} role="presentation"><section ref={modalRef} className="search-modal" role="dialog" aria-modal="true" aria-label={editingSearch ? "Modifier la recherche" : "Nouvelle recherche"}>
    <div className="sheet-handle-zone" onPointerDown={onSheetPointerDown} onPointerMove={onSheetPointerMove} onPointerUp={onSheetPointerUp} onPointerCancel={onSheetPointerUp}><div className="sheet-handle"/></div><header><button className="icon-button" onClick={dismissModal} aria-label="Fermer"><Icon name="close"/></button><div><p className="eyebrow">{editingSearch ? "Modifier l’alerte" : "Nouvelle alerte"}</p><h2>{currentStep.title}</h2></div><span className="wizard-count">{stepIndex + 1}/{searchWizardSteps.length}</span></header>
    <div className="wizard-progress" aria-hidden>{searchWizardSteps.map((step, index) => <i key={step.id} className={index <= stepIndex ? "active" : ""}/>)}</div>
    <form id="search-form" className="wizard-form" onSubmit={submit}>
      <p className="wizard-description">{currentStep.description}</p>
      <div className="wizard-content">{renderStep()}</div>
      {(stepError || mutation.isError) && <p className="form-error" role="alert">{stepError || (mutation.error instanceof Error ? mutation.error.message : "Enregistrement impossible")}</p>}
      <footer className="wizard-actions">{stepIndex > 0 && <button type="button" className="secondary-button" onClick={previousStep}>Retour</button>}<span/>{stepIndex > 1 && stepIndex < searchWizardSteps.length - 1 && <button type="button" className="skip-button" onClick={() => { setStepError(""); setStepIndex((current) => current + 1); }}>Passer</button>}<button className="primary-button" disabled={mutation.isPending || (stepIndex === 1 && definitions.isLoading)}>{mutation.isPending ? "Enregistrement…" : stepIndex === searchWizardSteps.length - 1 ? editingSearch ? "Mettre à jour" : "Créer l’alerte" : "Continuer"}</button></footer>
    </form>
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
      {settings.isLoading ? <SettingCardSkeleton/> : <div className="setting-card featured"><div className="setting-icon"><Icon name="bell"/></div><div><strong>Web Push iPhone</strong><span>{!isStandalone() ? "Installez la PWA avant l’activation" : pushEnabled ? "Actives sur cet appareil" : "Prêtes à être activées"}</span></div><button className={pushEnabled ? "secondary-button" : "primary-button"} onClick={() => void togglePush()} disabled={pushBusy}>{pushBusy ? "…" : pushEnabled ? "Désactiver" : "Activer"}</button></div>}
      {!isStandalone() && <div className="install-steps"><span>1</span><p>Ouvrez cette page dans <strong>Safari</strong>.</p><span>2</span><p>Touchez <strong>Partager</strong> puis « Sur l’écran d’accueil ».</p><span>3</span><p>Ouvrez l’icône VintBot et revenez ici.</p></div>}
      {pushEnabled && <button className="settings-action" onClick={() => void testPush()}><span><Icon name="bell"/>Envoyer une notification de test</span><Icon name="chevron"/></button>}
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
  const item = useQuery({ queryKey: ["item", id], queryFn: () => apiFetch<FeedItem>(`/api/items/${id}`) });
  useEffect(() => {
    if (item.data && !item.data.isRead) void apiFetch(`/api/items/${id}/read`, { method: "POST", ...jsonBody({ read: true }) }).then(() => void queryClient.invalidateQueries({ queryKey: ["feed"] }));
  }, [item.data, id, queryClient]);
  if (item.isLoading) return <main className="detail-page"><div className="detail-header"><button className="round-back" onClick={() => history.back()} aria-label="Retour"><Icon name="arrow"/></button><BrandMark compact/></div><DetailSkeleton/></main>;
  if (!item.data) return <main className="detail-page"><ErrorState message="Cette annonce n’est plus disponible." retry={() => void item.refetch()}/></main>;
  const data = item.data;
  return <main className="detail-page"><div className="detail-header"><button className="round-back" onClick={() => { if (history.length > 1) history.back(); else navigate("/"); }} aria-label="Retour"><Icon name="arrow"/></button><BrandMark compact/><a href={data.url} target="_blank" rel="noopener noreferrer" className="round-back" aria-label="Ouvrir sur Vinted"><Icon name="external"/></a></div><ImageCarousel item={data} large/><section className="detail-content"><div className="search-tags">{data.searches.map((search) => <span key={search.id} style={{ "--tag": search.color } as React.CSSProperties}>{search.name}</span>)}</div><div className="detail-title"><div><p>{relativeDate(data.publishedAt)}</p><h1>{data.title}</h1></div><strong>{formatPrice(data.price, data.currency)}</strong></div><div className="detail-facts"><span><small>Marque</small>{data.brand ?? "—"}</span><span><small>Taille</small>{data.size ?? "—"}</span><span><small>État</small>{conditionLabel(data.condition)}</span><span><small>Vendeur</small>{data.sellerName ?? "—"}</span></div><h2>Description</h2><p className="description">{data.description}</p><a className="primary-button full sticky-cta" href={data.url} target="_blank" rel="noopener noreferrer">Voir l’article sur Vinted <Icon name="external" size={19}/></a></section></main>;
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
  const gesture = useRef({ pointerId: -1, startX: 0, startPosition: 0, lastX: 0, lastTime: 0, velocity: 0, dragging: false });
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
    gesture.current = { pointerId: event.pointerId, startX: event.clientX, startPosition: position.current, lastX: event.clientX, lastTime: now, velocity: 0, dragging: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    const delta = event.clientX - current.startX;
    if (!current.dragging && Math.abs(delta) < 8) return;
    current.dragging = true;
    const width = Math.max(1, event.currentTarget.getBoundingClientRect().width - 11.2);
    const raw = current.startPosition + delta / (width / tabs.length) * 100;
    const bounded = raw < 0 ? rubberband(raw, 100) : raw > 200 ? 200 + rubberband(raw - 200, 100) : raw;
    const now = performance.now();
    const elapsed = Math.max(1, now - current.lastTime);
    current.velocity = (event.clientX - current.lastX) / elapsed * 1000 / (width / tabs.length) * 100;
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

  return <nav className="bottom-nav" aria-label="Navigation principale" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={finishGesture} onPointerCancel={(event) => finishGesture(event, true)} style={{ "--nav-slider-position": `${sliderPosition}%` } as React.CSSProperties}>
    <span className="bottom-nav-slider" aria-hidden/>
    {tabs.map((item, index) => <button key={item.id} className={tab === item.id ? "active" : ""} aria-current={tab === item.id ? "page" : undefined} onClick={(event) => { if (suppressClick.current) { event.preventDefault(); return; } selectIndex(index); }}><Icon name={item.icon}/><span>{item.label}</span></button>)}
  </nav>;
}

function Shell({ navigate }: { navigate: (path: string) => void }) {
  const { tab, openSearchModal } = useUiStore();
  return <div className={`app-shell tab-${tab}`}><main className="app-content" key={tab}>{tab === "feed" && <FeedPage navigate={navigate}/>} {tab === "searches" && <SearchesPage/>} {tab === "settings" && <SettingsPage/>}</main>{tab !== "settings" && <button className="floating-add" onClick={() => openSearchModal()} aria-label="Ajouter"><Icon name="plus" size={29}/></button>}<BottomNav/><SearchModal/></div>;
}

export function App() {
  const { path, navigate } = useAppRoute();
  const itemMatch = path.match(/^\/items\/([^/]+)$/);
  const openMatch = path.match(/^\/open\/([^/]+)$/);
  return <><UpdatePrompt/>{itemMatch ? <ItemDetail id={itemMatch[1]!} navigate={navigate}/> : openMatch ? <OpenRedirect id={openMatch[1]!} navigate={navigate}/> : <Shell navigate={navigate}/>}<Toast/></>;
}
