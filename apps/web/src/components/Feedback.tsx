import type { IconName } from "./Icon";
import { Icon } from "./Icon";

export function EmptyState({ variant, icon, title, text }: {
  variant: "feed" | "searches";
  icon: IconName;
  title: string;
  text: string;
}) {
  return <section className={`empty-state empty-state--${variant}`} aria-labelledby={`${variant}-empty-title`}>
    <div className="empty-state-icon"><Icon name={icon} size={30}/></div>
    <h2 id={`${variant}-empty-title`}>{title}</h2>
    <p className="empty-state-copy">{text}</p>
  </section>;
}

export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <div className="error-state"><Icon name="offline" size={30}/><div><strong>Connexion interrompue</strong><p>{message} Le contenu déjà chargé reste disponible.</p></div><button onClick={retry}>Réessayer</button></div>;
}
