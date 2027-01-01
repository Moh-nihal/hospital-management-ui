import { Component, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";

type BoundaryProps = { children: ReactNode; resetKey: string };
type BoundaryState = { error: Error | null };

class RouteErrorBoundaryInner extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[RouteErrorBoundary] Route failed to render:", error);
  }

  componentDidUpdate(prevProps: BoundaryProps) {
    // Navigating elsewhere clears the error so other screens still work.
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-lg font-semibold text-foreground">This screen could not be loaded</p>
        <p className="max-w-md text-sm text-muted-foreground">
          The page may have been updated or the connection was interrupted. Reload to try again.
        </p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </div>
    );
  }
}

/** Catches route render / chunk-load errors; resets when the route changes. */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  return <RouteErrorBoundaryInner resetKey={location.pathname}>{children}</RouteErrorBoundaryInner>;
}
