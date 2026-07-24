import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { FeedItem } from "@pga/contracts";
import { apiFetch, jsonBody } from "../../api";
import { BrandMark } from "../../auth";
import { ErrorState } from "../../components/Feedback";
import { Icon } from "../../components/Icon";
import { ImageCarousel } from "../../components/ImageCarousel";
import { conditionLabel, formatPrice, relativeDate, useRelativeTimeClock } from "../../lib/formatters";

export function ItemDetail({ id, navigate }: { id: string; navigate: (path: string) => void }) {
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

export function OpenRedirect({ id, navigate }: { id: string; navigate: (path: string) => void }) {
  const item = useQuery({ queryKey: ["item", id], queryFn: () => apiFetch<FeedItem>(`/api/items/${id}`) });
  useEffect(() => { if (item.data?.url) window.location.replace(item.data.url); }, [item.data]);
  return <main className="redirect-screen"><BrandMark/><span className="loader"/><h1>Ouverture de l’article…</h1><p>Vous allez être redirigé vers Vinted dans Safari.</p>{item.data && <a className="primary-button" href={item.data.url}>Continuer</a>}{item.isError && <button className="secondary-button" onClick={() => navigate(`/items/${id}`)}>Ouvrir la fiche VintBot</button>}</main>;
}
