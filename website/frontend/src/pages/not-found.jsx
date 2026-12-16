import { useLocation } from "react-router";
import { useUser } from "@/components/auth";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HelpIcon, ReceiptIcon } from "@/components/ui/icons";
/** An address XPNS has no screen for: say so plainly and offer the likely places instead. */
export default function NotFoundPage({ what = "page" }) {
    const { pathname } = useLocation();
    const user = useUser();
    const admin = user.role === "admin";
    return (<Card className="mx-auto mt-4 max-w-lg overflow-hidden">
      <div className="px-6 pb-6 pt-8 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-accent-soft text-brand-blue"><ReceiptIcon width={22} height={22}/></span>
        <h1 className="mt-5 text-[20px] font-semibold tracking-[-0.01em]">{what === "bill" ? "This bill isn't available" : "There's no page here"}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          {what === "bill" ? "It may have been a draft that was deleted, or it belongs to someone else." : (<><span className="break-all font-mono text-[12.5px] text-foreground/80">{pathname}</span> isn't a page in XPNS. The link may be old or mistyped.</>)}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <ButtonLink to={admin ? "/admin" : "/"}>{admin ? "Open approvals" : "Go to Home"}</ButtonLink>
          <ButtonLink to="/bills" variant="secondary">Open Bills</ButtonLink>
        </div>
      </div>
      <a href="/guide" className="flex items-center justify-center gap-2 border-t border-line bg-sunken/40 px-6 py-3 text-[13px] font-medium text-muted hover:text-foreground">
        <HelpIcon width={16} height={16}/> How XPNS works
      </a>
    </Card>);
}
