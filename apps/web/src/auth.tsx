import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { getPublicConfig } from "./api";
import { useAuthStore } from "./auth-store";
import { syncExistingPushSubscription } from "./pwa";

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
  const { loading, error, notice, signIn, signUp, unlockAdmin, clearFeedback } = useAuthStore();
  const [mode, setMode] = useState<"signin" | "signup" | "admin">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [visible, setVisible] = useState(false);
  const selectMode = (nextMode: typeof mode) => {
    setMode(nextMode);
    setVisible(false);
    clearFeedback();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mode === "admin") void unlockAdmin(code.trim());
    else if (mode === "signup") void signUp(email, password, passwordConfirmation);
    else void signIn(email, password);
  };
  const passwordValid = password.length >= 10;
  const formValid = mode === "admin"
    ? code.trim().length >= 12
    : email.trim().length > 3 && passwordValid && (mode !== "signup" || password === passwordConfirmation);
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <header className="auth-header">
          <img className="auth-logo" src="/icons/vintbot-solid-192.png" alt="" width="192" height="192" />
          <h1>Bienvenue sur VintBot</h1>
          <p>Connectez-vous pour retrouver uniquement vos recherches et vos annonces.</p>
        </header>
        {mode !== "admin" && (
          <div className="auth-mode-switch" role="tablist" aria-label="Choisir le mode d’accès">
            <button type="button" role="tab" aria-selected={mode === "signin"} onClick={() => selectMode("signin")}>Connexion</button>
            <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => selectMode("signup")}>Créer un compte</button>
          </div>
        )}
        <form onSubmit={submit}>
          {mode === "admin" ? (
            <label>Code administrateur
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
                  aria-invalid={Boolean(error)}
                  required
                  autoFocus
                />
                <button type="button" onClick={() => setVisible((current) => !current)} aria-label={visible ? "Masquer le code" : "Afficher le code"}>{visible ? "Masquer" : "Afficher"}</button>
              </div>
              <small>Accès de secours réservé au compte administrateur historique.</small>
            </label>
          ) : (
            <>
              <label>Adresse e-mail
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="vous@exemple.com"
                  aria-invalid={Boolean(error)}
                  required
                  autoFocus
                />
              </label>
              <label>{mode === "signup" ? "Créer un mot de passe" : "Mot de passe"}
                <div className="access-code-field">
                  <input
                    type={visible ? "text" : "password"}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    enterKeyHint={mode === "signup" ? "next" : "go"}
                    minLength={10}
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="10 caractères minimum"
                    aria-invalid={Boolean(error)}
                    required
                  />
                  <button type="button" onClick={() => setVisible((current) => !current)} aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}>{visible ? "Masquer" : "Afficher"}</button>
                </div>
              </label>
              {mode === "signup" && (
                <label>Confirmer le mot de passe
                  <input
                    type={visible ? "text" : "password"}
                    autoComplete="new-password"
                    enterKeyHint="go"
                    minLength={10}
                    maxLength={128}
                    value={passwordConfirmation}
                    onChange={(event) => setPasswordConfirmation(event.target.value)}
                    aria-invalid={Boolean(passwordConfirmation && password !== passwordConfirmation)}
                    required
                  />
                  <small>Chaque nouveau compte démarre vide et ne voit que ses propres recherches.</small>
                </label>
              )}
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && <p className="form-notice" role="status">{notice}</p>}
          <button className="primary-button full auth-submit" disabled={loading || !formValid} aria-busy={loading}>
            {loading && <span className="button-loader" aria-hidden />}
            {loading ? "Patientez…" : mode === "signup" ? "Créer mon compte" : "Se connecter"}
          </button>
        </form>
        <button className="admin-access-link" type="button" onClick={() => selectMode(mode === "admin" ? "signin" : "admin")}>
          {mode === "admin" ? "Retour à la connexion" : "Accès administrateur par code"}
        </button>
        <p className="privacy-note">Session protégée sur cet appareil · données séparées par compte.</p>
      </section>
    </main>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { initialized, authenticated, account, initialize } = useAuthStore();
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
    const confirmation = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (confirmation.has("access_token")) {
      const confirmed = confirmation.get("type") === "signup";
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
      if (confirmed) useAuthStore.setState({ notice: "Adresse confirmée. Vous pouvez maintenant vous connecter." });
    }
    let active = true;
    const splashTimer = window.setTimeout(() => setMinimumSplashElapsed(true), 550);
    void getPublicConfig()
      .then((config) => active ? initialize(config) : undefined)
      .catch(() => {
        if (active) useAuthStore.setState({ initialized: true, authenticated: false, error: "VintBot démarre encore. Touchez Continuer pour réessayer." });
      });
    return () => { active = false; window.clearTimeout(splashTimer); };
  }, [initialize]);
  useEffect(() => {
    if (!authenticated || !account) return;
    void syncExistingPushSubscription().catch(() => undefined);
  }, [authenticated, account]);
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
