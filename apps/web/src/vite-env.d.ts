/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface Navigator {
  standalone?: boolean;
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}
