"use client";

/**
 * Catches any error thrown while constructing/rendering the WebGL siege scene
 * (e.g. no WebGL context) and shows the static DOM fallback instead, so the
 * simulation page never crashes. Clone of components/tree/TreeErrorBoundary.
 */

import { Component, type ReactNode } from "react";

interface Props {
  fallback: ReactNode;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

export class SiegeErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}
