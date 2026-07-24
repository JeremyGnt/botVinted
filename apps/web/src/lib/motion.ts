

export function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export function project(initialVelocity: number, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate);
}

export function springValue({
  from, target, velocity = 0, damping = 1, response = 0.4, onUpdate, onComplete
}: {
  from: number;
  target: number;
  velocity?: number;
  damping?: number;
  response?: number;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
}) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    onUpdate(target);
    onComplete?.();
    return () => undefined;
  }
  let value = from;
  let speed = velocity;
  let frame = 0;
  let previous = performance.now();
  const omega = (Math.PI * 2) / Math.max(0.1, response);
  const tick = (now: number) => {
    const delta = Math.min((now - previous) / 1000, 1 / 30);
    previous = now;
    const acceleration = -2 * damping * omega * speed - omega * omega * (value - target);
    speed += acceleration * delta;
    value += speed * delta;
    onUpdate(value);
    if (Math.abs(speed) < 0.5 && Math.abs(target - value) < 0.5) {
      onUpdate(target);
      onComplete?.();
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
