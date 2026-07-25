import { useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateSearchInput,
  SearchFilters,
  VintedBrandOption,
  VintedCategoryOption,
  VintedFilterCatalog
} from "@pga/contracts";
import { apiFetch, jsonBody } from "../../api";
import { useUiStore } from "../../stores";
import { ErrorState } from "../../components/Feedback";
import { Icon } from "../../components/Icon";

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

export function SearchModal() {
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
    staleTime: 10 * 60_000,
    retry: false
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
    setLabels?: Dispatch<SetStateAction<Record<string, string>>>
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
        return <div className="brands-step"><div className="brand-search"><input value={brandSearch} onChange={(event) => setBrandSearch(event.target.value)} placeholder="Rechercher une marque" autoComplete="off"/></div>{!brandSearch && <p className="step-hint">Marques populaires sur Vinted</p>}{brandResults.isFetching && <p className="inline-loading">Recherche sur Vinted…</p>}{brandResults.isError && <div className="brand-search-error" role="alert"><p>La recherche de marques est momentanément indisponible.</p><button type="button" onClick={() => void brandResults.refetch()}>Réessayer</button></div>}{!brandResults.isFetching && !brandResults.isError && <div className="brand-results">{displayedBrandResults?.map((brand) => <button type="button" key={brand.value} className={filters.brands.includes(brand.value) ? "selected" : ""} onClick={() => toggleOption("brands", brand.value, brand.label, setBrandLabels)}><span>{brand.label}</span>{filters.brands.includes(brand.value) && <Icon name="check" size={18}/>}</button>)}{debouncedBrandSearch && displayedBrandResults?.length === 0 && <p>Aucune marque Vinted trouvée.</p>}</div>}</div>;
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
  return <div className="modal-backdrop" role="presentation"><section className="search-modal" role="dialog" aria-modal="true" aria-label={editingSearch ? "Modifier la recherche" : "Nouvelle recherche"} style={visibleViewportHeight ? { "--wizard-viewport-height": `${visibleViewportHeight}px` } as CSSProperties : undefined}>
    <header><button className={`icon-button ${isNameStep ? "wizard-close-top" : "wizard-back-top"}`} onClick={goBack} aria-label={isNameStep ? "Fermer" : `Retour vers ${headerBackLabel}`}>{isNameStep ? <Icon name="close"/> : <><Icon name="arrow"/>{showHeaderBackLabel && <span>{headerBackLabel}</span>}</>}</button>{titleInHeader && <h2>{currentStep.title}</h2>}</header>
    <div className="wizard-progress" aria-hidden><i style={{ "--wizard-progress": `${((stepIndex + 1) / searchWizardSteps.length) * 100}%` } as CSSProperties}/></div>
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
