import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { getPublicConfig } from "./api";
import { useAuthStore } from "./auth-store";

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-mark ${compact ? "compact" : ""}`} aria-label="PGA Guardian">
      <span className="brand-glyph" aria-hidden>G</span>
      <div><strong>PGA Guardian</strong><span>Personal Guardian Agent</span></div>
    </div>
  );
}

function Login() {
  const { loading, error, unlock } = useAuthStore();
  const [code, setCode] = useState("");
  const [visible, setVisible] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void unlock(code);
  };
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <BrandMark />
        <div className="auth-copy">
          <p className="eyebrow">Accès propriétaire</p>
          <h1>Bienvenue dans votre Guardian.</h1>
          <p>Saisissez votre code une seule fois. Cet iPhone restera connecté pendant six mois, sans email ni mot de passe.</p>
        </div>
        <form onSubmit={submit}>
          <label>Code Guardian
            <div className="access-code-field">
              <input
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                autoCapitalize="characters"
                spellCheck={false}
                minLength={12}
                maxLength={128}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="PGA-••••-••••-••••"
                required
                autoFocus
              />
              <button type="button" onClick={() => setVisible((current) => !current)} aria-label={visible ? "Masquer le code" : "Afficher le code"}>{visible ? "Masquer" : "Afficher"}</button>
            </div>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button full" disabled={loading}>{loading ? "Ouverture…" : "Ouvrir Guardian"}</button>
        </form>
        <p className="privacy-note">Le code n’est jamais stocké dans la PWA. La session est protégée par un cookie sécurisé et inaccessible au JavaScript.</p>
      </section>
    </main>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { initialized, authenticated, initialize } = useAuthStore();
  useEffect(() => {
    let active = true;
    void getPublicConfig()
      .then((config) => active ? initialize(config) : undefined)
      .catch(() => {
        if (active) useAuthStore.setState({ initialized: true, authenticated: false, error: "Guardian démarre encore. Touchez Ouvrir Guardian pour réessayer." });
      });
    return () => { active = false; };
  }, [initialize]);
  if (!initialized) return <main className="splash-loader"><BrandMark /><span className="loader" /></main>;
  if (!authenticated) return <Login />;
  return children;
}

export { BrandMark };
