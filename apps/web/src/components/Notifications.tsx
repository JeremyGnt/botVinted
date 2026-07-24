import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { useUiStore } from "../stores";
import { Icon } from "./Icon";

export function UpdatePrompt() {
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({ immediate: true });
  if (!needRefresh) return null;
  return <div className="update-prompt"><div><strong>Mise à jour prête</strong><span>VintBot vient d’être amélioré.</span></div><button onClick={() => void updateServiceWorker(true)}>Actualiser</button><button className="icon-button" onClick={() => setNeedRefresh(false)} aria-label="Fermer"><Icon name="close" /></button></div>;
}

export function Toast() {
  const toast = useUiStore((state) => state.toast);
  const clear = useUiStore((state) => state.clearToast);
  useEffect(() => { if (toast) { const id = setTimeout(clear, 3200); return () => clearTimeout(id); } }, [toast, clear]);
  return toast ? <div className="toast" role="status"><Icon name="check" size={18}/>{toast}</div> : null;
}
