import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { t } from "./static-t";

/** Without this a rendering error removes the whole page. The draft on the server is not touched by it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="flex min-h-full flex-col items-center justify-center gap-3 bg-bg p-6 text-center text-fg">
        <h1 className="text-xl font-semibold">{t("error.title")}</h1>
        <p className="max-w-md text-sm text-muted">{t("error.text")}</p>
        <button type="button" onClick={() => location.reload()} className="h-9 rounded-lg bg-accent-strong px-4 text-sm font-medium text-on-accent">{t("error.reload")}</button>
      </main>
    );
  }
}
