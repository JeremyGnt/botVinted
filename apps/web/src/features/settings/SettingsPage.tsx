import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PublicConfig, UserSettings, WorkerStatus } from "@pga/contracts";
import { apiFetch, jsonBody } from "../../api";
import { useAuthStore } from "../../auth-store";
import { disablePush, enablePush, getPushSubscription, isStandalone } from "../../pwa";
import { useUiStore } from "../../stores";
import { Icon } from "../../components/Icon";
import { relativeDate } from "../../lib/formatters";

export function SettingsPage() {
  const config = useAuthStore((state) => state.config) as PublicConfig;
  const account = useAuthStore((state) => state.account);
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
    <section className="settings-section"><h2>Compte</h2>
      <div className="setting-card account-setting-card">
        <div className="setting-icon"><Icon name="shield"/></div>
        <div><strong>{account?.email ?? "Compte VintBot"}</strong><span>{account?.isAdmin ? "Administrateur · recherches historiques rattachées" : "Compte personnel · recherches privées"}</span></div>
        {account?.isAdmin && <span className="account-admin-badge">Admin</span>}
      </div>
    </section>
    <section className="settings-section"><h2>Apparence</h2><div className="theme-options" role="group" aria-label="Choisir l’apparence">
      <button className={theme === "system" ? "selected" : ""} onClick={() => setTheme("system")} aria-pressed={theme === "system"}><span className="theme-preview system"><Icon name="system" size={18}/></span><span><strong>Système</strong><small>Suit automatiquement l’apparence de l’iPhone</small></span>{theme === "system" && <Icon name="check" size={18}/>}</button>
      <button className={theme === "light" ? "selected" : ""} onClick={() => setTheme("light")} aria-pressed={theme === "light"}><span className="theme-preview light"><Icon name="sun" size={18}/></span><span><strong>Clair</strong><small>Fond papier et contrastes doux</small></span>{theme === "light" && <Icon name="check" size={18}/>}</button>
      <button className={theme === "dark" ? "selected" : ""} onClick={() => setTheme("dark")} aria-pressed={theme === "dark"}><span className="theme-preview dark"><Icon name="moon" size={18}/></span><span><strong>Sombre</strong><small>Noir, blanc et gris uniquement</small></span>{theme === "dark" && <Icon name="check" size={18}/>}</button>
    </div></section>
    <section className="settings-section"><h2>Notifications</h2>
      {settings.isLoading ? <SettingCardSkeleton/> : <div className="setting-card featured notification-setting-card"><div className="setting-icon notification-setting-icon"><Icon name={pushEnabled ? "bell" : "bell-off"}/></div><div><strong>Web Push iPhone</strong><span>{!isStandalone() ? "Installez la PWA avant l’activation" : pushEnabled ? "Actives sur cet appareil" : "Prêtes à être activées"}</span></div><button className={`${pushEnabled ? "secondary-button" : "primary-button"} notification-setting-button`} onClick={() => void togglePush()} disabled={pushBusy}>{pushBusy ? "…" : pushEnabled ? "Désactiver" : "Activer"}</button></div>}
      {!isStandalone() && <div className="install-steps"><span>1</span><p>Ouvrez cette page dans <strong>Safari</strong>.</p><span>2</span><p>Touchez <strong>Partager</strong> puis « Sur l’écran d’accueil ».</p><span>3</span><p>Ouvrez l’icône VintBot et revenez ici.</p></div>}
      {pushEnabled && <button className="settings-action test-push-action" onClick={() => void testPush()}><span><Icon name="send"/>Envoyer une notification de test</span><Icon name="chevron"/></button>}
    </section>
    <section className="settings-section"><h2>Ouverture d’une alerte</h2>{settings.isLoading ? <ChoiceCardsSkeleton/> : <div className="choice-cards" role="radiogroup" aria-label="Destination des alertes"><button role="radio" aria-checked={pushDestination === "guardian"} className={pushDestination === "guardian" ? "selected" : ""} onClick={() => updateSettings.mutate({ pushDestination: "guardian" })}><Icon name="shield"/><strong>Dans l’app</strong><span>Fiche VintBot avec photos et détails</span></button><button role="radio" aria-checked={pushDestination === "vinted"} className={pushDestination === "vinted" ? "selected" : ""} onClick={() => updateSettings.mutate({ pushDestination: "vinted" })}><Icon name="external"/><strong>Dans Safari</strong><span>Ouvrir directement l’annonce Vinted</span></button></div>}</section>
    <section className="settings-section"><h2>Santé du service</h2>{status.isLoading ? <StatusSkeleton/> : <><div className="status-grid"><StatusMetric label="Provider" value={status.data?.provider.ok ? "Opérationnel" : "Dégradé"} good={status.data?.provider.ok}/><StatusMetric label="Radars actifs" value={String(status.data?.activeSearches ?? "—")}/><StatusMetric label="Latence p50" value={status.data?.latencyP50Ms ? `${status.data.latencyP50Ms} ms` : "—"}/><StatusMetric label="File push" value={String(status.data?.outboxPending ?? "—")} good={status.data?.outboxPending === 0}/></div><p className="status-note"><span className="status-dot on"/>Dernier passage {status.data?.lastTickAt ? relativeDate(status.data.lastTickAt) : "en attente"} · cycle {config.pollIntervalSeconds}s</p></>}</section>
    <section className="settings-section"><h2>Stockage local</h2>{settings.isLoading ? <SettingCardSkeleton/> : <div className="settings-action static"><span><Icon name="offline"/><div><strong>Feed hors ligne</strong><small>{settings.data?.offlineItemLimit ?? 500} annonces · rétention serveur {settings.data?.feedRetentionDays ?? 90} jours</small></div></span><Icon name="check"/></div>}</section>
    <button className="logout-button" onClick={() => void signOut()}>Se déconnecter et effacer les données de cet appareil</button>
    <footer className="app-footer"><img src="/icons/vintbot-solid-192.png" alt="" width="192" height="192"/><span>VintBot 1.0 · Conçu pour iPhone</span></footer>
  </>;
}

function SettingCardSkeleton() { return <div className="setting-card skeleton-card setting-card-skeleton" aria-label="Chargement" aria-busy="true"><i className="skeleton"/><div><i className="skeleton"/><i className="skeleton short"/></div><i className="skeleton action"/></div>; }
function ChoiceCardsSkeleton() { return <div className="choice-cards" aria-label="Chargement" aria-busy="true"><div className="skeleton-card choice-card-skeleton"/><div className="skeleton-card choice-card-skeleton"/></div>; }
function StatusSkeleton() { return <div className="status-grid status-skeleton" aria-label="Chargement" aria-busy="true">{[0, 1, 2, 3].map((id) => <div key={id}><i className="skeleton"/><i className="skeleton short"/></div>)}</div>; }

function StatusMetric({ label, value, good }: { label: string; value: string; good?: boolean }) { return <div><span>{label}</span><strong className={good ? "good" : ""}>{value}</strong></div>; }
