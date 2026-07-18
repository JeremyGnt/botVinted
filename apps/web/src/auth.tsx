import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { getPublicConfig } from "./api";
import { useAuthStore } from "./auth-store";

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-mark ${compact ? "compact" : ""}`} aria-label="PGA Guardian">
      <img src="/icons/icon-192.png" alt="" />
      <div><strong>PGA Guardian</strong><span>Personal Guardian Agent</span></div>
    </div>
  );
}

function Login() {
  const { pendingEmail, loading, error, sendOtp, verifyOtp } = useAuthStore();
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pendingEmail) void verifyOtp(token);
    else void sendOtp(email);
  };
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <BrandMark />
        <div className="auth-copy">
          <p className="eyebrow">Accès propriétaire</p>
          <h1>{pendingEmail ? "Consultez votre email" : "Votre veille, rien qu’à vous."}</h1>
          <p>{pendingEmail ? `Utilisez le lien sécurisé reçu à ${pendingEmail}, ou saisissez le code si l’email en contient un.` : "Recevez un lien sécurisé ou un code par email pour ouvrir votre espace."}</p>
        </div>
        <form onSubmit={submit}>
          {pendingEmail ? (
            <label>Code email<input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={token} onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))} placeholder="••••••" required autoFocus /></label>
          ) : (
            <label>Adresse propriétaire<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="vous@example.com" required autoFocus /></label>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button full" disabled={loading}>{loading ? "Vérification…" : pendingEmail ? "Valider le code" : "Recevoir mon accès"}</button>
        </form>
        <p className="privacy-note">Aucun mot de passe stocké. Votre session reste dans cette PWA.</p>
      </section>
    </main>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { initialized, config, accessToken, error, initialize } = useAuthStore();
  useEffect(() => { void getPublicConfig().then(initialize); }, [initialize]);
  if (!initialized) return <main className="splash-loader"><BrandMark /><span className="loader" /></main>;
  if (error && !config?.demoMode) return <Login />;
  if (!config?.demoMode && !accessToken) return <Login />;
  return children;
}

export { BrandMark };
