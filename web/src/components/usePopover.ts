import { useEffect, useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

const GAP = 4;
const MARGIN = 8;

/**
 * Places an open popover panel under (or, without room, above) its trigger with fixed positioning, so cards with
 * overflow: hidden and scrolling tables cannot clip it; follows scrolling and resizing, and closes on a press outside `root`.
 */
export function usePopover(
  open: boolean,
  close: () => void,
  root: RefObject<HTMLElement>,
  trigger: RefObject<HTMLElement>,
  panel: RefObject<HTMLElement>,
  maxHeight?: number,
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' });

  useLayoutEffect(() => {
    if (!open) {
      setStyle({ position: 'fixed', visibility: 'hidden' });
      return;
    }
    const place = () => {
      const t = trigger.current?.getBoundingClientRect();
      const p = panel.current;
      if (!t || !p) return;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const below = vh - t.bottom - GAP - MARGIN;
      const above = t.top - GAP - MARGIN;
      const limit = maxHeight ? Math.max(120, Math.min(maxHeight, Math.max(below, above))) : undefined;
      const height = Math.min(p.scrollHeight, limit ?? Infinity);
      const width = Math.max(p.offsetWidth, t.width);
      const left = Math.max(MARGIN, Math.min(t.left, vw - width - MARGIN));
      const top = height <= below || below >= above ? t.bottom + GAP : Math.max(MARGIN, t.top - GAP - height);
      setStyle({ position: 'fixed', top, left, minWidth: Math.min(t.width, vw - 2 * MARGIN), maxHeight: limit });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, trigger, panel, maxHeight]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, close, root]);

  return style;
}
