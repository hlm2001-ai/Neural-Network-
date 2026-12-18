import { Component, type ReactNode } from 'react';

/** Shows `fallback` if a child throws (e.g. WebGL is not available on this device). */
export class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn('[hlm] view fell back:', e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
