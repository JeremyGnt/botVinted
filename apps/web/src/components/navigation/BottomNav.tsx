import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { type AppTab, useUiStore } from "../../stores";
import { Icon, type IconName } from "../Icon";
import { project, rubberband, springValue } from "../../lib/motion";

export function BottomNav() {
  const { tab, setTab } = useUiStore();
  const tabs: Array<{ id: AppTab; label: string; icon: IconName }> = [{ id: "feed", label: "Feed", icon: "feed" }, { id: "searches", label: "Recherches", icon: "search" }, { id: "settings", label: "Réglages", icon: "settings" }];
  const activeIndex = tabs.findIndex((item) => item.id === tab);
  const [sliderPosition, setSliderPosition] = useState(activeIndex * 100);
  const position = useRef(activeIndex * 100);
  const spring = useRef<(() => void) | null>(null);
  const gesture = useRef({ pointerId: -1, startX: 0, lastX: 0, lastTime: 0, velocity: 0, dragging: false });
  const suppressClick = useRef(false);
  const locallySelected = useRef<number | null>(null);

  const updateSlider = (value: number) => {
    position.current = value;
    setSliderPosition(value);
  };
  const animateTo = (target: number, velocity = 0) => {
    spring.current?.();
    spring.current = springValue({ from: position.current, target, velocity, damping: velocity ? 0.88 : 1, response: 0.32, onUpdate: updateSlider });
  };
  const selectIndex = (index: number, velocity = 0) => {
    const next = Math.max(0, Math.min(tabs.length - 1, index));
    animateTo(next * 100, velocity);
    locallySelected.current = next;
    setTab(tabs[next]!.id);
  };

  useEffect(() => {
    if (locallySelected.current === activeIndex) {
      locallySelected.current = null;
      return;
    }
    animateTo(activeIndex * 100);
  // The selected tab is the source of truth when navigation changes outside this control.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);
  useEffect(() => () => spring.current?.(), []);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    spring.current?.();
    event.currentTarget.setPointerCapture(event.pointerId);
    const now = performance.now();
    gesture.current = { pointerId: event.pointerId, startX: event.clientX, lastX: event.clientX, lastTime: now, velocity: 0, dragging: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    const delta = event.clientX - current.startX;
    if (!current.dragging && Math.abs(delta) < 8) return;
    const nav = event.currentTarget.closest<HTMLElement>(".bottom-nav");
    const slider = nav?.querySelector<HTMLElement>(".bottom-nav-slider");
    if (!nav || !slider) return;
    current.dragging = true;
    const navBounds = nav.getBoundingClientRect();
    const sliderWidth = Math.max(1, slider.getBoundingClientRect().width);
    const sliderOffset = Number.parseFloat(window.getComputedStyle(slider).left) || 0;
    // The slider is translated by percentages of its own width: map its centre directly to the finger.
    const raw = (event.clientX - navBounds.left - sliderOffset - sliderWidth / 2) / sliderWidth * 100;
    const bounded = raw < 0 ? rubberband(raw, 100) : raw > 200 ? 200 + rubberband(raw - 200, 100) : raw;
    const now = performance.now();
    const elapsed = Math.max(1, now - current.lastTime);
    current.velocity = (event.clientX - current.lastX) / elapsed * 1000 / sliderWidth * 100;
    current.lastX = event.clientX;
    current.lastTime = now;
    updateSlider(bounded);
  };
  const finishGesture = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    gesture.current.pointerId = -1;
    if (!current.dragging) return;
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    const endpoint = cancelled ? position.current : position.current + project(current.velocity, 0.99);
    selectIndex(Math.round(Math.max(0, Math.min(200, endpoint)) / 100), current.velocity);
  };

  return <nav className="bottom-nav" aria-label="Navigation principale" style={{ "--nav-slider-position": `${sliderPosition}%` } as CSSProperties}>
    <span className="bottom-nav-slider" aria-hidden/>
    {tabs.map((item, index) => {
      const isActive = tab === item.id;
      return <button key={item.id} className={isActive ? "active" : ""} aria-current={isActive ? "page" : undefined}
        onPointerDown={isActive ? onPointerDown : undefined}
        onPointerMove={isActive ? onPointerMove : undefined}
        onPointerUp={isActive ? finishGesture : undefined}
        onPointerCancel={isActive ? (event) => finishGesture(event, true) : undefined}
        onClick={(event) => { if (suppressClick.current) { event.preventDefault(); return; } selectIndex(index); }}><Icon name={item.icon}/><span>{item.label}</span></button>;
    })}
  </nav>;
}

export function BackToTop({ scrollContainer }: { scrollContainer: RefObject<HTMLElement | null> }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const container = scrollContainer.current;
    const scrollTarget: HTMLElement | Window = container ?? window;
    let frame = 0;
    const updateVisibility = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setVisible((container?.scrollTop ?? window.scrollY) > 480));
    };
    updateVisibility();
    scrollTarget.addEventListener("scroll", updateVisibility, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scrollTarget.removeEventListener("scroll", updateVisibility);
    };
  }, [scrollContainer]);
  if (!visible) return null;
  const scrollToTop = () => (scrollContainer.current ?? window).scrollTo({
    top: 0,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
  });
  return <button type="button" className="back-to-top" onClick={scrollToTop} aria-label="Remonter en haut du feed"><Icon name="arrow" size={22}/></button>;
}
