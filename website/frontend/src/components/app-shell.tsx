import { Link, useLocation, useNavigate } from "react-router";
import { useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from "react";

import { useAuth } from "./auth";
import { Logo, LogoMark } from "./brand/logo";
import {
  BriefcaseIcon,
  DownloadIcon,
  InboxIcon,
  KeyIcon,
  LogoutIcon,
  MenuIcon,
  PlusIcon,
  ReceiptIcon,
  UsersIcon,
} from "./ui/icons";

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

const employeeNav: NavItem[] = [
  { href: "/", label: "My expenses", icon: ReceiptIcon },
  { href: "/expenses/new", label: "Add a bill", icon: PlusIcon },
  { href: "/trips", label: "Trips", icon: BriefcaseIcon },
  { href: "/downloads", label: "Downloads", icon: DownloadIcon },
];

const adminNav: NavItem[] = [
  { href: "/admin", label: "Approvals", icon: InboxIcon },
  { href: "/admin/people", label: "People", icon: UsersIcon },
];

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
        active ? "bg-sunken font-medium text-foreground" : "text-muted hover:bg-sunken/60 hover:text-foreground"
      }`}
    >
      {active ? <span className="absolute inset-y-2 -left-3 w-[3px] rounded-r bg-accent" aria-hidden="true" /> : null}
      <Icon className={active ? "text-accent" : "text-subtle group-hover:text-muted"} />
      {item.label}
    </Link>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const close = () => { setMenuOpen(false); };

  useEffect(() => {
    if (!loading && !user) void navigate("/login", { replace: true });
  }, [loading, user, navigate]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LogoMark size={36} className="opacity-80" />
      </div>
    );
  }

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const adminActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  const nav = (
    <nav className="flex flex-col gap-7" aria-label="Main">
      <div className="space-y-0.5">
        {employeeNav.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(item.href)} onNavigate={close} />
        ))}
      </div>
      {user.role === "admin" ? (
        <div className="space-y-0.5">
          <p className="px-3 pb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-subtle">Founder</p>
          {adminNav.map((item) => (
            <NavLink key={item.href} item={item} active={adminActive(item.href)} onNavigate={close} />
          ))}
        </div>
      ) : null}
    </nav>
  );

  const account = (
    <div className="border-t border-line pt-4">
      <div className="flex items-center gap-3 px-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
          {initials(user.full_name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{user.full_name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
      </div>
      <div className="mt-3 space-y-0.5">
        <NavLink item={{ href: "/account", label: "Change password", icon: KeyIcon }} active={pathname === "/account"} onNavigate={close} />
        <button
          type="button"
          onClick={() => void signOut()}
          className="group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-muted transition-colors hover:bg-sunken/60 hover:text-foreground"
        >
          <LogoutIcon className="text-subtle group-hover:text-muted" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr]">
      <aside className="hidden border-r border-line bg-surface/70 md:sticky md:top-0 md:flex md:h-screen md:flex-col md:justify-between md:px-4 md:py-5">
        <div>
          <Link to="/" className="mb-8 flex px-3" aria-label="XPNS home">
            <Logo />
          </Link>
          {nav}
        </div>
        {account}
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-3 backdrop-blur md:hidden">
        <Link to="/" aria-label="XPNS home">
          <Logo size={26} />
        </Link>
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => { setMenuOpen((open) => !open); }}
          className="flex size-10 items-center justify-center rounded-lg border border-line text-muted"
        >
          <MenuIcon />
        </button>
      </header>
      {menuOpen ? (
        <div className="space-y-5 border-b border-line bg-surface px-4 py-5 md:hidden">
          {nav}
          {account}
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-6xl px-4 py-7 md:px-10 md:py-10">{children}</main>
    </div>
  );
}
