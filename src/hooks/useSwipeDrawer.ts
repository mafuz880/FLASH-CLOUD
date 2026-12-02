import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import {
  MOBILE_SWIPE_DRAWER_WIDTH_PX,
  computeSwipeDrawerAxisLock,
  computeSwipeDrawerOffsetPx,
  computeSwipeDrawerProgress,
  shouldIgnoreSwipeStartTarget,
  shouldOpenSwipeDrawerOnRelease,
  type SwipeDrawerAxisLock,
} from '../utils/cloudLogic';

export interface SwipeDrawerVisualState {
  isDragging: boolean;
  offsetPx: number | null;
  backdropOpacity: number | null;
  drawerWidthPx: number;
}

interface UseSwipeDrawerOptions {
  isOpen: boolean;
  enabled: boolean;
  drawerWidthPx?: number;
  onOpen: () => void;
  onClose: () => void;
}

interface TouchTrackingState {
  active: boolean;
  isOpenAtStart: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  lastMoveTime: number;
  velocityPxMs: number;
  axisLock: SwipeDrawerAxisLock;
  drawerWidthPx: number;
}

const MOBILE_MAX_WIDTH_PX = 768;
const IDLE_TRACKING: TouchTrackingState = {
  active: false,
  isOpenAtStart: false,
  startX: 0,
  startY: 0,
  lastX: 0,
  lastTime: 0,
  lastMoveTime: 0,
  velocityPxMs: 0,
  axisLock: 'pending',
  drawerWidthPx: MOBILE_SWIPE_DRAWER_WIDTH_PX,
};

function resolveEffectiveDrawerWidth(baseWidth: number): number {
  if (typeof window === 'undefined') return baseWidth;
  return Math.max(180, Math.min(baseWidth, Math.floor(window.innerWidth * 0.85)));
}

function isHorizontalScrollAncestor(
  target: HTMLElement | null,
  boundary: HTMLElement | null
): boolean {
  let cur: HTMLElement | null = target;
  while (cur && cur !== boundary) {
    if (cur.scrollWidth > cur.clientWidth + 2) {
      const style = window.getComputedStyle(cur);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    cur = cur.parentElement;
  }
  return false;
}

export function useSwipeDrawer({
  isOpen,
  enabled,
  drawerWidthPx = MOBILE_SWIPE_DRAWER_WIDTH_PX,
  onOpen,
  onClose,
}: UseSwipeDrawerOptions) {
  const [swipeState, setSwipeState] = useState<SwipeDrawerVisualState>({
    isDragging: false,
    offsetPx: null,
    backdropOpacity: null,
    drawerWidthPx,
  });

  const trackingRef = useRef<TouchTrackingState>(IDLE_TRACKING);

  const resetSwipe = useCallback(() => {
    trackingRef.current = IDLE_TRACKING;
    setSwipeState((prev) =>
      prev.isDragging || prev.offsetPx !== null || prev.backdropOpacity !== null
        ? {
            isDragging: false,
            offsetPx: null,
            backdropOpacity: null,
            drawerWidthPx: prev.drawerWidthPx,
          }
        : prev
    );
  }, []);

  useEffect(() => {
    if (!enabled) {
      resetSwipe();
    }
  }, [enabled, resetSwipe]);

  const onTouchStart = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      if (!enabled) return;
      if (typeof window === 'undefined' || window.innerWidth >= MOBILE_MAX_WIDTH_PX) {
        return;
      }
      if (e.touches.length !== 1) {
        resetSwipe();
        return;
      }

      const targetEl = e.target instanceof HTMLElement ? e.target : null;
      const boundaryEl = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
      const ignore = shouldIgnoreSwipeStartTarget({
        tagName: targetEl?.tagName,
        isEditable: Boolean(targetEl?.isContentEditable),
        inDialogOrMenu: Boolean(targetEl?.closest('[role="dialog"], [role="menu"]')),
        inHorizontalScroll: !isOpen && isHorizontalScrollAncestor(targetEl, boundaryEl),
        optOutSwipe: Boolean(targetEl?.closest('[data-no-drawer-swipe="true"]')),
      });

      if (ignore) {
        trackingRef.current = IDLE_TRACKING;
        return;
      }

      const touch = e.touches[0];
      const now = performance.now();
      const effectiveWidth = resolveEffectiveDrawerWidth(drawerWidthPx);
      trackingRef.current = {
        active: true,
        isOpenAtStart: isOpen,
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastTime: now,
        lastMoveTime: now,
        velocityPxMs: 0,
        axisLock: 'pending',
        drawerWidthPx: effectiveWidth,
      };
    },
    [enabled, isOpen, drawerWidthPx, resetSwipe]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const track = trackingRef.current;
      if (!track.active || !enabled) return;

      if (e.touches.length !== 1) {
        resetSwipe();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - track.startX;
      const dy = touch.clientY - track.startY;

      if (track.axisLock === 'pending') {
        const nextLock = computeSwipeDrawerAxisLock(dx, dy, track.isOpenAtStart);
        if (nextLock === 'vertical' || nextLock === 'ignore') {
          trackingRef.current = IDLE_TRACKING;
          return;
        }
        if (nextLock === 'pending') {
          return;
        }
        track.axisLock = 'horizontal';
        track.lastX = touch.clientX;
        track.lastTime = performance.now();
        track.lastMoveTime = track.lastTime;
      }

      const now = performance.now();
      const dt = now - track.lastTime;
      if (dt >= 6) {
        const instantVel = (touch.clientX - track.lastX) / dt;
        track.velocityPxMs =
          track.velocityPxMs === 0 ? instantVel : track.velocityPxMs * 0.35 + instantVel * 0.65;
        track.lastX = touch.clientX;
        track.lastTime = now;
      }
      track.lastMoveTime = now;

      const offsetPx = computeSwipeDrawerOffsetPx(dx, track.isOpenAtStart, track.drawerWidthPx);
      const progress = computeSwipeDrawerProgress(offsetPx, track.drawerWidthPx);

      setSwipeState({
        isDragging: true,
        offsetPx,
        backdropOpacity: progress,
        drawerWidthPx: track.drawerWidthPx,
      });
    },
    [enabled, resetSwipe]
  );

  const finishSwipe = useCallback(
    (e: React.TouchEvent<HTMLElement>, cancelled: boolean) => {
      const track = trackingRef.current;
      trackingRef.current = IDLE_TRACKING;

      if (!track.active || track.axisLock !== 'horizontal') {
        return;
      }

      setSwipeState({
        isDragging: false,
        offsetPx: null,
        backdropOpacity: null,
        drawerWidthPx: track.drawerWidthPx,
      });

      if (cancelled) {
        return;
      }

      const endTouch = e.changedTouches[0];
      const clientX = endTouch ? endTouch.clientX : track.lastX;
      const dx = clientX - track.startX;
      const offsetPx = computeSwipeDrawerOffsetPx(dx, track.isOpenAtStart, track.drawerWidthPx);
      const staleVelocity = performance.now() - track.lastMoveTime > 90;
      const effectiveVelocity = staleVelocity ? 0 : track.velocityPxMs;

      const openOnRelease = shouldOpenSwipeDrawerOnRelease({
        isOpen: track.isOpenAtStart,
        offsetPx,
        velocityPxMs: effectiveVelocity,
        drawerWidthPx: track.drawerWidthPx,
      });

      if (openOnRelease) {
        onOpen();
      } else {
        onClose();
      }
    },
    [onOpen, onClose]
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      finishSwipe(e, false);
    },
    [finishSwipe]
  );

  const onTouchCancel = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      finishSwipe(e, true);
    },
    [finishSwipe]
  );

  return {
    swipeState,
    touchHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
  };
}
