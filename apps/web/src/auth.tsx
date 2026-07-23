import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { getPublicConfig } from "./api";
import { useAuthStore } from "./auth-store";

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-mark ${compact ? "compact" : ""}`} aria-label="VintBot">
      <img src="/icons/vintbot-solid-192.png" alt="" width="192" height="192" />
      <div><strong>VintBot</strong><span>Veille Vinted</span></div>
    </div>
  );
}

function SplashBrand() {
  return (
    <div className="splash-brand">
      <img src="/icons/vintbot-solid-192.png" alt="" width="192" height="192" />
      <strong>VintBot</strong>
    </div>
  );
}

function LaunchSnapshot() {
  return (
    <div className="launch-snapshot" aria-hidden>
      <SplashBrand />
    </div>
  );
}

function Login() {
  const { loading, error, unlock } = useAuthStore();
  const [code, setCode] = useState("");
  const [visible, setVisible] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void unlock(code.trim());
  };
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <header className="auth-header">
          <img className="auth-logo" src="/icons/vintbot-solid-192.png" alt="" width="192" height="192" />
          <h1>Bienvenue sur VintBot</h1>
          <p>Entrez votre code PGA pour accéder à vos recherches.</p>
        </header>
        <form onSubmit={submit}>
          <label>Code d’accès PGA
            <div className="access-code-field">
              <input
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                autoCapitalize="characters"
                autoCorrect="off"
                enterKeyHint="go"
                spellCheck={false}
                minLength={12}
                maxLength={128}
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="PGA-••••-••••-••••"
                aria-describedby="code-help"
                aria-invalid={Boolean(error)}
                required
                autoFocus
              />
              <button type="button" onClick={() => setVisible((current) => !current)} aria-label={visible ? "Masquer le code" : "Afficher le code"}>{visible ? "Masquer" : "Afficher"}</button>
            </div>
            <small id="code-help">Le code commence par PGA et vous a été fourni lors de la configuration.</small>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button full auth-submit" disabled={loading || code.trim().length < 12} aria-busy={loading}>
            {loading && <span className="button-loader" aria-hidden />}
            {loading ? "Connexion…" : "Continuer"}
          </button>
        </form>
        <p className="privacy-note">Votre code n’est jamais enregistré sur cet appareil.</p>
      </section>
    </main>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { initialized, authenticated, initialize } = useAuthStore();
  const [minimumSplashElapsed, setMinimumSplashElapsed] = useState(false);
  useEffect(() => {
    const showSnapshot = () => document.documentElement.classList.add("app-is-backgrounding");
    const hideSnapshot = () => document.documentElement.classList.remove("app-is-backgrounding");
    const syncSnapshot = () => document.visibilityState === "hidden" ? showSnapshot() : hideSnapshot();
    document.addEventListener("visibilitychange", syncSnapshot);
    window.addEventListener("pagehide", showSnapshot);
    window.addEventListener("pageshow", hideSnapshot);
    return () => {
      document.removeEventListener("visibilitychange", syncSnapshot);
      window.removeEventListener("pagehide", showSnapshot);
      window.removeEventListener("pageshow", hideSnapshot);
      hideSnapshot();
    };
  }, []);
  useEffect(() => {
    let active = true;
    const splashTimer = window.setTimeout(() => setMinimumSplashElapsed(true), 550);
    void getPublicConfig()
      .then((config) => active ? initialize(config) : undefined)
      .catch(() => {
        if (active) useAuthStore.setState({ initialized: true, authenticated: false, error: "VintBot démarre encore. Touchez Continuer pour réessayer." });
      });
    return () => { active = false; window.clearTimeout(splashTimer); };
  }, [initialize]);
  let content: ReactNode;
  if (!initialized || !minimumSplashElapsed) content = (
      <main className="splash-loader" aria-label="Chargement de VintBot">
        <SplashBrand />
        <span className="loader" aria-hidden />
      </main>
  );
  else if (!authenticated) content = <Login />;
  else content = children;
  return <><LaunchSnapshot />{content}</>;
}

export { BrandMark };
