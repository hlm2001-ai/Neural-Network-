/**
 * Hand-control runtime: camera → MediaPipe → GestureMachine → context-aware routing.
 *
 * Routing rules (how one pinch can mean different things without conflicts):
 *  - Pinch over a normal control (button, link, slider) → it is pressed / dragged, like a mouse.
 *  - Pinch over a "gesture surface" (3D network, drawing canvas) → the screen's own handler
 *    receives tap / drag events.
 *  - Palm, fist, two-hand zoom and swipe only reach a screen that enabled them ("caps").
 *    Swipe falls back to navigating between modules.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GestureMachine, cursorAnchor, type GestureEvent, type HandInput } from './machine';
import { startCamera, stopCamera, type CameraError } from './camera';
import type { Tracker } from './tracker';
import { useLab, MODULE_ORDER, type Route } from '../../state/store';
import { sfx } from '../../audio/sfx';
import { makeHand, type FixturePose } from './synthetic';

export type Cap = 'click' | 'surface' | 'palm' | 'fist' | 'swipe' | 'zoom';
export interface SurfaceEvent {
  type: 'hover' | 'leave' | 'tap' | 'dragStart' | 'drag' | 'dragEnd';
  surface: string;
  x: number; // client px
  y: number;
  dx: number;
  dy: number;
}
export interface GestureHandlers {
  caps: Cap[];
  onSurface?: (e: SurfaceEvent) => void;
  onPalm?: () => void;
  onFist?: () => void;
  onZoom?: (factor: number) => void;
  onSwipe?: (dir: 'left' | 'right') => boolean | void; // return true when handled
}

export type HandStatus = 'off' | 'loading' | 'ready' | 'error' | 'synthetic';

export interface HudState {
  cursor: { x: number; y: number; visible: boolean; pose: string; pressed: boolean };
  hands: HandInput[];
  fps: number;
}

interface Ctx {
  status: HandStatus;
  error: CameraError | 'model' | null;
  delegate: string;
  enable: () => void;
  disable: () => void;
  register: (h: GestureHandlers) => () => void;
  onEvent: (fn: (e: GestureEvent) => void) => () => void;
  onHud: (fn: (s: HudState) => void) => () => void;
  video: React.RefObject<HTMLVideoElement>;
}

const GestureCtx = createContext<Ctx | null>(null);
export const useGestureRuntime = () => useContext(GestureCtx)!;

const DEFAULT_HANDLERS: GestureHandlers = { caps: ['click', 'swipe'] };

/** Screen components call this to enable the gestures they need while mounted. */
export function useGestures(handlers: GestureHandlers) {
  const ctx = useContext(GestureCtx);
  const ref = useRef(handlers);
  ref.current = handlers;
  const capsKey = handlers.caps.join(',');
  useEffect(() => {
    if (!ctx) return;
    const proxy: GestureHandlers = {
      caps: capsKey.split(',') as Cap[],
      onSurface: (e) => ref.current.onSurface?.(e),
      onPalm: () => ref.current.onPalm?.(),
      onFist: () => ref.current.onFist?.(),
      onZoom: (f) => ref.current.onZoom?.(f),
      onSwipe: (d) => ref.current.onSwipe?.(d),
    };
    return ctx.register(proxy);
  }, [ctx, capsKey]);
}

/** Sets a value on a React-controlled input so that React sees the change. */
function setNativeValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function rangeFromX(el: HTMLInputElement, clientX: number) {
  const r = el.getBoundingClientRect();
  const min = Number(el.min || 0), max = Number(el.max || 100), step = Number(el.step || 1);
  let f = (clientX - r.left) / r.width;
  if (getComputedStyle(el).direction === 'rtl') f = 1 - f;
  f = Math.min(1, Math.max(0, f));
  const v = Math.round((min + f * (max - min)) / step) * step;
  setNativeValue(el, String(Number(v.toFixed(6))));
}

type Active =
  | { kind: 'surface'; id: string; sx: number; sy: number; lx: number; ly: number; t0: number }
  | { kind: 'click'; el: HTMLElement; sx: number; sy: number; t0: number; cancelled: boolean }
  | { kind: 'range'; el: HTMLInputElement }
  | null;

export function GestureProvider({ children, navigate, route }: { children: ReactNode; navigate: (r: Route) => void; route: Route }) {
  const [status, setStatus] = useState<HandStatus>('off');
  const [error, setError] = useState<Ctx['error']>(null);
  const [delegate, setDelegate] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const tracker = useRef<Tracker | null>(null);
  const raf = useRef(0);
  const wanted = useRef(false);
  const machine = useRef(new GestureMachine({ pinch: useLab.getState().pinch }));
  const handlers = useRef<GestureHandlers[]>([]);
  const eventListeners = useRef(new Set<(e: GestureEvent) => void>());
  const hudListeners = useRef(new Set<(s: HudState) => void>());
  const hud = useRef<HudState>({ cursor: { x: 0.5, y: 0.5, visible: false, pose: 'none', pressed: false }, hands: [], fps: 0 });
  const active = useRef<Active>(null);
  const hoverSurface = useRef<string | null>(null);
  const routeRef = useRef(route);
  routeRef.current = route;
  const navRef = useRef(navigate);
  navRef.current = navigate;
  const fpsWin = useRef<number[]>([]);

  const pinch = useLab((s) => s.pinch);
  useEffect(() => machine.current.setPinch(pinch), [pinch]);

  const top = () => handlers.current[handlers.current.length - 1] ?? DEFAULT_HANDLERS;
  const can = (c: Cap) => top().caps.includes(c);

  const route_ = useCallback((ev: GestureEvent) => {
    eventListeners.current.forEach((fn) => fn(ev));
    const h = top();
    const W = window.innerWidth, H = window.innerHeight;
    switch (ev.type) {
      case 'cursor': {
        hud.current.cursor = { ...hud.current.cursor, x: ev.x, y: ev.y, visible: ev.visible, pose: ev.pose };
        if (!ev.visible) break;
        const px = ev.x * W, py = ev.y * H;
        if (!active.current && can('surface')) {
          const el = document.elementFromPoint(px, py) as HTMLElement | null;
          const surf = el?.closest<HTMLElement>('[data-gesture-surface]')?.dataset.gestureSurface ?? null;
          if (surf) h.onSurface?.({ type: 'hover', surface: surf, x: px, y: py, dx: 0, dy: 0 });
          else if (hoverSurface.current) h.onSurface?.({ type: 'leave', surface: hoverSurface.current, x: px, y: py, dx: 0, dy: 0 });
          hoverSurface.current = surf;
        }
        break;
      }
      case 'pinchStart': {
        const px = ev.x * W, py = ev.y * H;
        hud.current.cursor.pressed = true;
        const el = document.elementFromPoint(px, py) as HTMLElement | null;
        const surfEl = el?.closest<HTMLElement>('[data-gesture-surface]');
        if (surfEl && can('surface')) {
          const id = surfEl.dataset.gestureSurface!;
          active.current = { kind: 'surface', id, sx: px, sy: py, lx: px, ly: py, t0: performance.now() };
          h.onSurface?.({ type: 'dragStart', surface: id, x: px, y: py, dx: 0, dy: 0 });
        } else if (el && can('click')) {
          const range = el.closest('input[type=range]') as HTMLInputElement | null;
          if (range && !range.disabled) {
            active.current = { kind: 'range', el: range };
            rangeFromX(range, px);
          } else {
            const target = el.closest<HTMLElement>('button, a, [role=button], input, label, summary, [data-gesture-click]') ?? null;
            if (target) {
              target.classList.add('gesture-pressed');
              active.current = { kind: 'click', el: target, sx: px, sy: py, t0: performance.now(), cancelled: false };
            }
          }
        }
        break;
      }
      case 'pinchMove': {
        const px = ev.x * W, py = ev.y * H;
        const a = active.current;
        if (a?.kind === 'surface') {
          h.onSurface?.({ type: 'drag', surface: a.id, x: px, y: py, dx: px - a.lx, dy: py - a.ly });
          a.lx = px; a.ly = py;
        } else if (a?.kind === 'range') rangeFromX(a.el, px);
        else if (a?.kind === 'click' && Math.hypot(px - a.sx, py - a.sy) > 48) {
          a.cancelled = true;
          a.el.classList.remove('gesture-pressed');
        }
        break;
      }
      case 'pinchEnd': {
        hud.current.cursor.pressed = false;
        const px = ev.x * W, py = ev.y * H;
        const a = active.current;
        active.current = null;
        if (a?.kind === 'surface') {
          h.onSurface?.({ type: 'dragEnd', surface: a.id, x: px, y: py, dx: 0, dy: 0 });
          const moved = Math.hypot(px - a.sx, py - a.sy);
          if (!ev.cancelled && moved < 16 && performance.now() - a.t0 < 700)
            h.onSurface?.({ type: 'tap', surface: a.id, x: a.sx, y: a.sy, dx: 0, dy: 0 });
        } else if (a?.kind === 'click') {
          a.el.classList.remove('gesture-pressed');
          if (!a.cancelled && !ev.cancelled) {
            sfx.tap();
            a.el.focus({ preventScroll: true });
            a.el.click();
          }
        }
        break;
      }
      case 'palm':
        if (can('palm')) h.onPalm?.();
        break;
      case 'fist':
        if (can('fist')) h.onFist?.();
        break;
      case 'zoom':
        if (can('zoom')) h.onZoom?.(ev.factor);
        break;
      case 'swipe': {
        if (!can('swipe')) break;
        if (h.onSwipe?.(ev.dir)) break;
        const i = MODULE_ORDER.indexOf(routeRef.current);
        if (i < 0) break;
        const rtl = document.documentElement.dir === 'rtl';
        const forward = (ev.dir === 'left') !== rtl;
        const next = MODULE_ORDER[Math.min(MODULE_ORDER.length - 1, Math.max(0, i + (forward ? 1 : -1)))];
        if (next !== routeRef.current) { sfx.swipe(); navRef.current(next); }
        break;
      }
      case 'lost':
        if (active.current?.kind === 'click') active.current.el.classList.remove('gesture-pressed');
        active.current = null;
        hud.current.cursor.pressed = false;
        break;
    }
  }, []);

  const processFrame = useCallback((hands: HandInput[], t: number) => {
    hud.current.hands = hands;
    for (const ev of machine.current.process({ t, hands })) route_(ev);
    hudListeners.current.forEach((fn) => fn(hud.current));
  }, [route_]);

  const loop = useCallback(() => {
    const v = video.current, tr = tracker.current;
    if (!v || !tr || !wanted.current) return;
    let lastVideoTime = -1;
    const tick = () => {
      if (!wanted.current) return;
      if (v.readyState >= 2 && v.currentTime !== lastVideoTime) {
        lastVideoTime = v.currentTime;
        const t = performance.now();
        try {
          processFrame(tr.detect(v, t), t);
        } catch { /* a dropped frame is not fatal */ }
        const w = fpsWin.current;
        w.push(t);
        while (w.length && t - w[0] > 1000) w.shift();
        hud.current.fps = w.length;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [processFrame]);

  const shutdown = useCallback(() => {
    cancelAnimationFrame(raf.current);
    stopCamera(video.current, stream.current);
    stream.current = null;
    processFrame([], performance.now());
  }, [processFrame]);

  const enable = useCallback(async () => {
    wanted.current = true;
    setError(null);
    setStatus('loading');
    try {
      if (!video.current) throw 'unknown';
      stream.current = await startCamera(video.current);
      if (!tracker.current) {
        try {
          const { createTracker } = await import('./tracker');
          tracker.current = await createTracker();
          setDelegate(tracker.current.delegate);
        } catch {
          throw 'model';
        }
      }
      if (!wanted.current) { shutdown(); return; }
      setStatus('ready');
      loop();
    } catch (e) {
      wanted.current = false;
      shutdown();
      setError(e as Ctx['error']);
      setStatus('error');
    }
  }, [loop, shutdown]);

  const disable = useCallback(() => {
    wanted.current = false;
    shutdown();
    setStatus('off');
  }, [shutdown]);

  // Stop the camera while the tab is hidden; resume when it is visible again.
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && wanted.current && stream.current) {
        shutdown();
        wanted.current = true;
        setStatus('loading');
      } else if (!document.hidden && wanted.current && !stream.current && status !== 'synthetic') {
        void enable();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [enable, shutdown, status]);

  useEffect(() => () => { wanted.current = false; shutdown(); tracker.current?.close(); }, [shutdown]);

  // Optional test hook: drive the whole gesture pipeline with synthetic hands (no camera).
  useEffect(() => {
    if (!(import.meta.env.DEV || new URLSearchParams(location.search).has('testhooks'))) return;
    (window as unknown as Record<string, unknown>).__hlm = {
      startSynthetic: () => setStatus('synthetic'),
      frame: (spec: { pose: FixturePose; x: number; y: number }[], t = performance.now()) =>
        processFrame(spec.map((s) => ({ image: makeHand(s.pose, s.x, s.y), score: 0.95, label: 'Right' })), t),
      /** Where to place a synthetic hand so that the cursor lands on screen point (sx, sy) in 0..1. */
      aim: (sx: number, sy: number) => {
        const m = machine.current.s.activeZone;
        const cam = { x: 1 - (sx * (1 - 2 * m) + m), y: sy * (1 - 2 * m) + m };
        const probe = makeHand('point', 0, 0);
        const a = cursorAnchor(probe);
        return { x: cam.x - a.x, y: cam.y - a.y };
      },
    };
  }, [processFrame]);

  const value = useMemo<Ctx>(() => ({
    status, error, delegate, enable, disable, video,
    register: (h) => {
      handlers.current.push(h);
      return () => { handlers.current = handlers.current.filter((x) => x !== h); };
    },
    onEvent: (fn) => { eventListeners.current.add(fn); return () => { eventListeners.current.delete(fn); }; },
    onHud: (fn) => { hudListeners.current.add(fn); return () => { hudListeners.current.delete(fn); }; },
  }), [status, error, delegate, enable, disable]);

  return (
    <GestureCtx.Provider value={value}>
      {children}
      {/* The video element is never shown full-size, never recorded and never uploaded. */}
      <video ref={video} className="hidden-video" muted playsInline aria-hidden="true" />
    </GestureCtx.Provider>
  );
}
