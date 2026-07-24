import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { buildVintedSearchUrl, type SavedSearch } from "@pga/contracts";
import { apiFetch, jsonBody } from "../../api";
import { useUiStore } from "../../stores";
import { EmptyState, ErrorState } from "../../components/Feedback";
import { Icon } from "../../components/Icon";
import { conditionLabel, formatPrice, relativeDate } from "../../lib/formatters";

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
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingEnabled, setPendingEnabled] = useState<boolean | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (event: globalThis.PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);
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
      showToast(updated.enabled ? "Alerte activée" : "Alerte désactivée");
    },
    onError: (_error, _enabled, context) => {
      if (context?.previousSearches) queryClient.setQueryData(["searches"], context.previousSearches);
      showToast("Impossible de modifier le radar");
    },
    onSettled: () => setPendingEnabled(null)
  });
  const archive = useMutation({
    mutationFn: () => apiFetch(`/api/searches/${search.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setMenuOpen(false);
      showToast("Recherche archivée");
      void queryClient.invalidateQueries({ queryKey: ["searches"] });
    },
    onError: () => showToast("Impossible d’archiver la recherche")
  });
  const copyLink = async () => {
    try {
      await copyText(buildVintedSearchUrl(search));
      setLinkCopied(true);
      setMenuOpen(false);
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
  const colorLabels = labelValues("colorLabels", search.filters.colors);
  const selectedConditions = search.filters.conditions.map(conditionLabel);
  const category = categoryLabel?.split(" › ").at(-1) ?? categoryLabel;
  const price = search.filters.minPrice !== undefined && search.filters.maxPrice !== undefined
    ? `${formatPrice(search.filters.minPrice, search.filters.currency)} – ${formatPrice(search.filters.maxPrice, search.filters.currency)}`
    : search.filters.maxPrice !== undefined
      ? `Jusqu’à ${formatPrice(search.filters.maxPrice, search.filters.currency)}`
      : search.filters.minPrice !== undefined
        ? `Dès ${formatPrice(search.filters.minPrice, search.filters.currency)}`
        : "Tous les prix";
  const filterTags = [
    ...brandLabels,
    ...sizeLabels.map((size) => `Taille ${size}`),
    ...selectedConditions,
    ...colorLabels
  ];
  const addedAt = new Intl.DateTimeFormat("fr-FR", { month: "short", year: "numeric" }).format(new Date(search.createdAt));
  const enabled = pendingEnabled ?? search.enabled;
  const menuId = `search-menu-${search.id}`;
  return <article className={`search-card ${enabled ? "active" : "inactive"} ${menuOpen ? "menu-open" : ""}`} style={{ "--search-color": search.color } as CSSProperties}>
    <header className="search-card-header">
      <div className="search-card-title">
        <span className="search-color" aria-hidden/>
        <div>
          <h2>{search.name}</h2>
          <p>Ajoutée {addedAt}</p>
        </div>
      </div>
      <div className="search-card-menu" ref={menuRef}>
        <button type="button" className="search-menu-trigger" aria-label={`Actions pour ${search.name}`} aria-expanded={menuOpen} aria-controls={menuId} onClick={() => setMenuOpen((open) => !open)}>
          <span aria-hidden>•••</span>
        </button>
        {menuOpen && <div className="search-menu-popover" id={menuId} role="menu">
          <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onEdit(); }}><Icon name="edit" size={18}/>Modifier</button>
          <button type="button" role="menuitem" onClick={() => void copyLink()}><Icon name={linkCopied ? "check" : "copy"} size={18}/>{linkCopied ? "Lien copié" : "Copier le lien"}</button>
          <button type="button" role="menuitem" className="danger" disabled={archive.isPending} onClick={() => { if (confirm(`Archiver « ${search.name} » ?`)) archive.mutate(); }}><Icon name="trash" size={18}/>Archiver</button>
        </div>}
      </div>
    </header>
    <p className="search-card-price">{price}</p>
    <div className="search-card-filters">
      <span className="search-filter-primary">{category || "Tous les articles"}</span>
      {search.query && <span>{search.query}</span>}
      {filterTags.slice(0, 3).map((tag, index) => <span key={`${tag}-${index}`}>{tag}</span>)}
      {filterTags.length > 3 && <span>+{filterTags.length - 3}</span>}
    </div>
    <footer className="search-card-footer">
      <span className={search.lastError ? "search-poll warning" : "search-poll"}>
        <Icon name={search.lastError ? "offline" : "refresh"} size={15}/>
        {search.lastError ? "Attention requise" : search.lastPolledAt ? `Vérifiée ${relativeDate(search.lastPolledAt)}` : "Initialisation…"}
      </span>
      <button type="button" className={`search-state-button ${enabled ? "on" : "off"}`} aria-label={`${enabled ? "Désactiver" : "Activer"} le radar ${search.name}`} aria-pressed={enabled} disabled={update.isPending} onClick={() => update.mutate(!enabled)}>
        <Icon name={enabled ? "bell" : "bell-off"} size={16}/>
        Alerte {enabled ? "on" : "off"}
      </button>
    </footer>
  </article>;
}

export function SearchesPage() {
  const openSearchModal = useUiStore((state) => state.openSearchModal);
  const [view, setView] = useState<"on" | "off">("on");
  const searches = useQuery({ queryKey: ["searches"], queryFn: () => apiFetch<SavedSearch[]>("/api/searches"), refetchInterval: 30_000 });
  const activeSearches = searches.data?.filter((search) => search.enabled) ?? [];
  const inactiveSearches = searches.data?.filter((search) => !search.enabled) ?? [];
  const visibleSearches = view === "on" ? activeSearches : inactiveSearches;
  return <section className="searches-page">
    <header className="searches-page-header">
      <div>
        <p className="eyebrow">Vos alertes</p>
        <h1>Recherches</h1>
        <p>{activeSearches.length} {activeSearches.length > 1 ? "alertes actives" : "alerte active"}</p>
      </div>
      <div className="search-view-toggle" aria-label="Afficher les recherches" role="group">
        <button type="button" className={view === "on" ? "active" : ""} aria-pressed={view === "on"} onClick={() => setView("on")}>On <span>{activeSearches.length}</span></button>
        <button type="button" className={view === "off" ? "active" : ""} aria-pressed={view === "off"} onClick={() => setView("off")}>Off <span>{inactiveSearches.length}</span></button>
      </div>
    </header>
    {searches.isError && <ErrorState message="Vos recherches n’ont pas pu être chargées." retry={() => void searches.refetch()}/>}
    {searches.isLoading && <div className="search-list" aria-label="Chargement des recherches"><div className="search-card skeleton-card"/><div className="search-card skeleton-card"/></div>}
    {!searches.isLoading && !searches.data?.length && <EmptyState
      variant="searches"
      icon="search"
      title="Créez votre premier radar"
      text="Reprenez les filtres essentiels de Vinted : catégorie, marque, taille, état et prix."
    />}
    {!searches.isLoading && Boolean(searches.data?.length) && !visibleSearches.length && <div className="search-view-empty">
      <Icon name={view === "on" ? "bell-off" : "bell"} size={24}/>
      <strong>Aucune alerte {view === "on" ? "active" : "désactivée"}</strong>
      <p>{view === "on" ? "Activez une recherche depuis l’onglet Off." : "Toutes vos recherches sont actuellement actives."}</p>
    </div>}
    <div className="search-list">{visibleSearches.map((search) => <SearchCard key={search.id} search={search} onEdit={() => openSearchModal(search)}/>)}</div>
  </section>;
}
