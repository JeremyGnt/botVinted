import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { FeedItem, ItemImage } from "@pga/contracts";
import { apiFetch } from "../api";
import { Icon } from "./Icon";

export function ImageCarousel({ item, large = false }: { item: FeedItem; large?: boolean }) {
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [loadedImages, setLoadedImages] = useState<Set<string>>(() => new Set());
  const [nearViewport, setNearViewport] = useState(large);
  const wrapRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const scrollFrame = useRef(0);
  const pendingSwipe = useRef<-1 | 1 | null>(null);
  const gesture = useRef<{
    pointerId: number | null;
    pointerType: string;
    x: number;
    lastX: number;
    y: number;
    scrollLeft: number;
    startIndex: number;
    axis: "undecided" | "horizontal" | "vertical";
    moved: boolean;
    suppressClick: boolean;
  }>({ pointerId: null, pointerType: "", x: 0, lastX: 0, y: 0, scrollLeft: 0, startIndex: 0, axis: "undecided", moved: false, suppressClick: false });
  const galleryFetched = typeof item.metadata?.galleryFetchedAt === "string";
  useEffect(() => {
    if (large) {
      setNearViewport(true);
      return;
    }
    const element = wrapRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [large, item.id]);
  const gallery = useQuery<{ images: ItemImage[] }>({
    queryKey: ["item-gallery", item.id],
    queryFn: () => apiFetch<{ images: ItemImage[] }>(`/api/items/${item.id}/gallery`),
    enabled: nearViewport && !galleryFetched,
    retry: false,
    staleTime: 24 * 60 * 60_000
  });
  const sourceImages = gallery.data?.images.length ? gallery.data.images : item.images;
  const images = sourceImages.filter((image) => Boolean(image.url) && !failedImages.has(image.url));
  useEffect(() => {
    const direction = pendingSwipe.current;
    const element = ref.current;
    if (!direction || images.length < 2 || !element) return;
    pendingSwipe.current = null;
    const width = Math.max(1, element.clientWidth);
    const currentIndex = Math.round(element.scrollLeft / width);
    const target = Math.max(0, Math.min(images.length - 1, currentIndex + direction));
    element.scrollTo({
      left: target * width,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    });
    setIndex(target);
  }, [images.length]);
  useEffect(() => () => window.cancelAnimationFrame(scrollFrame.current), []);
  const onScroll = () => {
    window.cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = window.requestAnimationFrame(() => {
      const element = ref.current;
      if (!element) return;
      const nextIndex = Math.round(element.scrollLeft / Math.max(1, element.clientWidth));
      setIndex((currentIndex) => currentIndex === nextIndex ? currentIndex : nextIndex);
    });
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    setNearViewport(true);
    gesture.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      x: event.clientX,
      lastX: event.clientX,
      y: event.clientY,
      scrollLeft: event.currentTarget.scrollLeft,
      startIndex: Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)),
      axis: "undecided",
      moved: false,
      suppressClick: false
    };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    const offsetX = event.clientX - current.x;
    const offsetY = event.clientY - current.y;
    const deltaX = Math.abs(offsetX);
    const deltaY = Math.abs(offsetY);
    current.lastX = event.clientX;
    if (Math.max(deltaX, deltaY) > 5) current.moved = true;
    if (current.axis === "undecided" && Math.max(deltaX, deltaY) > 8) {
      current.axis = deltaX > deltaY ? "horizontal" : "vertical";
    }
    // Touchscreens get the browser's accelerated, momentum-based scrolling.
    // Pointer-driven dragging remains available for a mouse or stylus.
    if (current.pointerType === "touch") return;
    if (current.axis !== "horizontal") return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointers and older WebKit builds can reject capture; the
        // drag still works while the pointer remains over the carousel.
      }
    }
    event.currentTarget.classList.add("is-dragging");
    if (event.cancelable) event.preventDefault();
    event.currentTarget.scrollLeft = current.scrollLeft - offsetX;
  };
  const finishGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current.pointerId !== event.pointerId) return;
    current.suppressClick = current.moved;
    if (current.axis === "horizontal" && current.pointerType === "touch") {
      const width = Math.max(1, event.currentTarget.clientWidth);
      const offsetX = current.lastX - current.x;
      const threshold = Math.min(72, width * 0.16);
      if (images.length < 2 && Math.abs(offsetX) >= threshold) {
        pendingSwipe.current = offsetX < 0 ? 1 : -1;
      }
    } else if (current.axis === "horizontal") {
      const element = event.currentTarget;
      const width = Math.max(1, element.clientWidth);
      const offsetX = event.clientX - current.x;
      const threshold = Math.min(72, width * 0.16);
      const direction = offsetX < 0 ? 1 : -1;
      const directionalTarget = current.startIndex + direction;
      if (images.length < 2 && Math.abs(offsetX) >= threshold) pendingSwipe.current = direction;
      const target = Math.max(0, Math.min(
        images.length - 1,
        event.type === "pointercancel" || Math.abs(offsetX) < threshold
          ? Math.round(element.scrollLeft / width)
          : directionalTarget
      ));
      element.classList.remove("is-dragging");
      element.scrollTo({
        left: target * width,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      });
      setIndex(target);
    }
    current.pointerId = null;
    window.setTimeout(() => { gesture.current.suppressClick = false; }, 0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // The browser may already have released it after pointercancel.
      }
    }
  };
  const preventOpenAfterSwipe = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!gesture.current.suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
    gesture.current.suppressClick = false;
  };
  return <div ref={wrapRef} className={`carousel-wrap ${large ? "large" : ""} ${images.length && !loadedImages.has(images[0]!.url) ? "is-loading" : ""}`}>
    <div className="carousel" ref={ref} onScroll={onScroll} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={finishGesture} onPointerCancel={finishGesture} onClickCapture={preventOpenAfterSwipe} role="group" aria-label={images.length > 1 ? `Photos de l’annonce, ${images.length} images` : "Photo de l’annonce"}>
      {images.length ? images.map((image, imageIndex) => <img key={`${image.url}-${imageIndex}`} src={image.url} alt={image.alt ?? item.title} loading={imageIndex ? "lazy" : "eager"} fetchPriority={imageIndex === 0 ? "high" : "auto"} decoding="async" draggable={false} referrerPolicy="no-referrer" onLoad={() => setLoadedImages((current) => new Set(current).add(image.url))} onError={() => setFailedImages((current) => new Set(current).add(image.url))} />)
        : <div className="image-fallback"><Icon name="shield" size={42}/></div>}
    </div>
    {images.length > 1 && <div className="carousel-dots">{images.map((_, dot) => <span key={dot} className={dot === index ? "active" : ""}/>)}</div>}
  </div>;
}
