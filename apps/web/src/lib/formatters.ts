import { useEffect, useState } from "react";

export function formatPrice(price: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(price);
}

export function relativeDate(iso: string, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "à l’instant";
  if (seconds < 3600) return `il y a ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `il y a ${Math.floor(seconds / 3600)} h`;
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(iso));
}

export function useRelativeTimeClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);
  return now;
}

export function conditionLabel(condition?: string) {
  return ({
    new: "Neuf avec étiquette",
    new_without_tags: "Neuf sans étiquette",
    very_good: "Très bon état",
    good: "Bon état",
    satisfactory: "Satisfaisant"
  } as Record<string, string>)[condition ?? ""] ?? condition ?? "—";
}
