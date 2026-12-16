import { Component } from "react";
import { useLocation } from "react-router";
import { Logo } from "@/components/brand/logo";
/**
 * If a screen breaks, show a calm page with a way out instead of a blank app. Moving to another
 * page clears it (the boundary is keyed on the address).
 */
class Boundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    componentDidCatch(error) {
        // Only the message: never the props or data of the screen, which can hold bill details.
        console.error("XPNS screen error:", error instanceof Error ? error.message : "unknown");
    }
    render() {
        if (!this.state.failed)
            return this.props.children;
        return (<main className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="page-enter w-full max-w-sm text-center">
          <div className="flex justify-center"><Logo /></div>
          <h1 className="mt-8 text-[22px] font-semibold tracking-[-0.01em]">This screen didn't load</h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-muted">Something went wrong while showing it. Your bills are safe: nothing was lost or sent.</p>
          <div className="mt-7 grid gap-2.5">
            <button type="button" onClick={() => { window.location.reload(); }} className="btn-primary press h-11 rounded-lg text-[15px] font-semibold">Try again</button>
            <a href="/" className="press flex h-11 items-center justify-center rounded-lg border border-line bg-surface text-[15px] font-semibold">Go to Home</a>
          </div>
          <p className="mt-6 text-[12.5px] text-subtle">If it keeps happening, tell a founder which screen it was.</p>
        </div>
      </main>);
    }
}
export function ErrorBoundary({ children }) {
    const { pathname } = useLocation();
    return <Boundary key={pathname}>{children}</Boundary>;
}
