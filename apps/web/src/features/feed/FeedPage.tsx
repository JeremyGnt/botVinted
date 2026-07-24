import { useEffect, useRef, type CSSProperties } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FeedItem, FeedPage as FeedPageData, SavedSearch } from "@pga/contracts";
import { apiFetch, jsonBody } from "../../api";
import { useUiStore } from "../../stores";
import { Icon } from "../../components/Icon";
import { ImageCarousel } from "../../components/ImageCarousel";
import { PullToRefresh } from "../../components/PullToRefresh";
import { EmptyState, ErrorState } from "../../components/Feedback";
import { conditionLabel, formatPrice, relativeDate, useRelativeTimeClock } from "../../lib/formatters";

function FeedCard({ item, navigate, now }: { item: FeedItem; navigate: (path: string) => void; now: number }) {
  const queryClient = useQueryClient();
  const markRead = useMutation({
    mutationFn: (read: boolean) => apiFetch(`/api/items/${item.id}/read`, { method: "POST", ...jsonBody({ read }) }),
    onMutate: async (read) => {
      await queryClient.cancelQueries({ queryKey: ["feed"] });
      queryClient.setQueriesData<{ pages: FeedPageData[] }>({ queryKey: ["feed"] }, (current) => current ? ({ ...current, pages: current.pages.map((page) => ({ ...page, items: page.items.map((candidate) => candidate.id === item.id ? { ...candidate, isRead: read, isNew: read ? false : candidate.isNew } : candidate) })) }) : current);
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
          <div className="search-tags">{item.searches.map((search) => <span key={search.id} style={{ "--tag": search.color } as CSSProperties}>{search.name}</span>)}</div>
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

export function FeedPage({ navigate }: { navigate: (path: string) => void }) {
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
    queryFn: ({ pageParam }) => apiFetch<FeedPageData>(`/api/feed?range=all&limit=20${searchFilter ? `&searchId=${encodeURIComponent(searchFilter)}` : ""}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`),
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
