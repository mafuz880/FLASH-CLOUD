import React, { useCallback, useEffect, useRef, useState } from 'react';

const LONG_PRESS_DELAY_MS = 480;
const MOVE_TOLERANCE_PX = 10;

export function useCardContextMenu() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [alignMenuLeft, setAlignMenuLeft] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const pressTimerRef = useRef<number | null>(null);
  const suppressResetTimerRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const clearPressTimer = useCallback(() => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  }, []);

  const clearSuppressResetTimer = useCallback(() => {
    if (suppressResetTimerRef.current !== null) {
      window.clearTimeout(suppressResetTimerRef.current);
      suppressResetTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPressTimer();
      clearSuppressResetTimer();
    };
  }, [clearPressTimer, clearSuppressResetTimer]);

  const computeAlignment = useCallback(() => {
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      setAlignMenuLeft(rect.right < 185);
    }
  }, []);

  const openMenu = useCallback(() => {
    computeAlignment();
    window.dispatchEvent(
      new CustomEvent('flashcloud:card-menu-open', { detail: menuRef.current })
    );
    setMenuOpen(true);
  }, [computeAlignment]);

  const toggleMenu = useCallback(() => {
    if (!menuOpen) {
      computeAlignment();
      window.dispatchEvent(
        new CustomEvent('flashcloud:card-menu-open', { detail: menuRef.current })
      );
    }
    setMenuOpen((prev) => !prev);
  }, [computeAlignment, menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;

    function handleOutside(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }

    function handleOtherCardOpen(e: Event) {
      const targetMenu = (e as CustomEvent<HTMLDivElement | null>).detail;
      if (targetMenu !== menuRef.current) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('flashcloud:card-menu-open', handleOtherCardOpen);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('flashcloud:card-menu-open', handleOtherCardOpen);
    };
  }, [menuOpen]);

  const onContextMenu = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      clearPressTimer();
      openMenu();
    },
    [clearPressTimer, openMenu]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      // Only trigger long-press for primary touch/pen/mouse button and outside the open dropdown itself.
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;

      clearPressTimer();
      pressOriginRef.current = { x: e.clientX, y: e.clientY };

      pressTimerRef.current = window.setTimeout(() => {
        pressTimerRef.current = null;
        pressOriginRef.current = null;
        suppressNextClickRef.current = true;
        clearSuppressResetTimer();
        suppressResetTimerRef.current = window.setTimeout(() => {
          suppressNextClickRef.current = false;
          suppressResetTimerRef.current = null;
        }, 800);
        openMenu();
      }, LONG_PRESS_DELAY_MS);
    },
    [clearPressTimer, clearSuppressResetTimer, openMenu]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!pressOriginRef.current || pressTimerRef.current === null) return;
      const dx = e.clientX - pressOriginRef.current.x;
      const dy = e.clientY - pressOriginRef.current.y;
      if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) {
        clearPressTimer();
      }
    },
    [clearPressTimer]
  );

  const onPointerUp = useCallback(() => {
    clearPressTimer();
  }, [clearPressTimer]);

  const onPointerCancel = useCallback(() => {
    clearPressTimer();
  }, [clearPressTimer]);

  const onClickCapture = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (suppressNextClickRef.current) {
        e.preventDefault();
        e.stopPropagation();
        suppressNextClickRef.current = false;
        clearSuppressResetTimer();
      }
    },
    [clearSuppressResetTimer]
  );

  return {
    menuOpen,
    setMenuOpen,
    alignMenuLeft,
    menuRef,
    toggleMenu,
    cardInteractionProps: {
      onContextMenu,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onClickCapture,
    },
  };
}
