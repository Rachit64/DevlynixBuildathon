"use client";

/**
 * Catches any error thrown while constructing/rendering the WebGL tree (e.g.
 * no WebGL context) and shows the static fallback instead, so the score card
 * never crashes the page.
 */

import { Component, type ReactNode } from "react";

interface Props {
  fallback: ReactNode;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

export class TreeErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}
