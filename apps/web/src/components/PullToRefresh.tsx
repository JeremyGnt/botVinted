import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import { springValue, rubberband } from "../lib/motion";
import { Icon } from "./Icon";

export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const [distance, setDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startY = useRef(0);
  const refreshing = useRef(false);
  const spring = useRef<(() => void) | null>(null);
  const latestDistance = useRef(0);
  const updateDistance = (value: number) => { latestDistance.current = value; setDistance(value); };
  const settle = (target: number, damping = 1, response = 0.4, onComplete?: () => void) => {
    spring.current?.();
    spring.current = springValue({ from: latestDistance.current, target, damping, response, onUpdate: updateDistance, onComplete });
  };
  const onTouchStart = (event: TouchEvent) => {
    const scrollTop = event.currentTarget.closest<HTMLElement>(".app-content")?.scrollTop ?? window.scrollY;
    if (scrollTop <= 0 && !refreshing.current) {
      spring.current?.();
      startY.current = event.touches[0]?.clientY ?? 0;
    }
  };
  const onTouchMove = (event: TouchEvent) => {
    const scrollTop = event.currentTarget.closest<HTMLElement>(".app-content")?.scrollTop ?? window.scrollY;
    if (!startY.current || scrollTop > 0) return;
    const delta = Math.max(0, (event.touches[0]?.clientY ?? 0) - startY.current);
    updateDistance(rubberband(delta, 150));
  };
  const onTouchEnd = () => {
    if (distance > 54 && !refreshing.current) {
      refreshing.current = true;
      setIsRefreshing(true);
      settle(54, 0.8, 0.3, () => {
        void onRefresh().finally(() => { refreshing.current = false; setIsRefreshing(false); settle(0); });
      });
    } else settle(0);
    startY.current = 0;
  };
  return <div className="pull-surface" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
    <div className={`pull-indicator ${distance > 54 ? "ready" : ""} ${isRefreshing ? "refreshing" : ""}`} style={{ height: distance }} aria-live="polite" aria-label={isRefreshing ? "Actualisation en cours" : undefined}>
      <Icon name="refresh"/>
    </div>{children}
  </div>;
}
