import { useEffect, useRef } from 'react';

const MAX_ACTIVE_RIPPLES = 8;
const RIPPLE_DURATION_MS = 420;
const DOT_DURATION_MS = 300;

export function TapRippleOverlay() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) return;

    const spawnRipple = (x: number, y: number) => {
      const container = containerRef.current;
      if (!container) return;

      // Keep active ripple nodes bounded during rapid tapping
      while (container.childElementCount >= MAX_ACTIVE_RIPPLES * 2) {
        container.firstElementChild?.remove();
      }

      const ring = document.createElement('span');
      ring.className =
        'fixed top-0 left-0 w-10 h-10 rounded-full border-2 border-[#5423B8]/65 bg-[#7C3AED]/10 pointer-events-none will-change-transform';

      const dot = document.createElement('span');
      dot.className =
        'fixed top-0 left-0 w-2.5 h-2.5 rounded-full bg-[#5423B8]/55 pointer-events-none will-change-transform';

      container.appendChild(ring);
      container.appendChild(dot);

      const baseTranslate = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;

      if (typeof ring.animate === 'function' && typeof dot.animate === 'function') {
        const ringAnim = ring.animate(
          [
            { transform: `${baseTranslate} scale(0.22)`, opacity: 0.9 },
            { transform: `${baseTranslate} scale(1.08)`, opacity: 0 },
          ],
          {
            duration: RIPPLE_DURATION_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          }
        );

        const dotAnim = dot.animate(
          [
            { transform: `${baseTranslate} scale(0.55)`, opacity: 0.85 },
            { transform: `${baseTranslate} scale(1.25)`, opacity: 0 },
          ],
          {
            duration: DOT_DURATION_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          }
        );

        ringAnim.onfinish = () => ring.remove();
        dotAnim.onfinish = () => dot.remove();
      }

      window.setTimeout(() => {
        if (ring.isConnected) ring.remove();
        if (dot.isConnected) dot.remove();
      }, RIPPLE_DURATION_MS + 100);
    };

    let lastRippleTime = 0;
    let lastRippleX = -999;
    let lastRippleY = -999;

    const triggerRippleAt = (x: number, y: number, fromContextMenu = false) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x === 0 && y === 0) return;

      const now = performance.now();
      if (
        fromContextMenu &&
        now - lastRippleTime < 150 &&
        Math.hypot(x - lastRippleX, y - lastRippleY) < 16
      ) {
        return;
      }
      lastRippleTime = now;
      lastRippleX = x;
      lastRippleY = y;
      spawnRipple(x, y);
    };

    const handlePointerDown = (e: PointerEvent) => {
      // Trigger on any mouse click (left, right, middle) or touch/pen tap inside the viewport
      if (e.clientX === 0 && e.clientY === 0 && !e.pointerType) return;
      triggerRippleAt(e.clientX, e.clientY, false);
    };

    const handleContextMenu = (e: MouseEvent) => {
      triggerRippleAt(e.clientX, e.clientY, true);
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('contextmenu', handleContextMenu, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('contextmenu', handleContextMenu, true);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="tap-ripple-overlay"
      aria-hidden="true"
      className="fixed inset-0 z-[9999] pointer-events-none overflow-hidden"
    />
  );
}
