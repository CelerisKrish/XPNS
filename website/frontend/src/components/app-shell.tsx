import { Link, useLocation, useNavigate } from "react-router";
import { useEffect, useRef, useState, type ComponentType, type ReactNode, type SVGProps } from "react";

import { useAuth } from "./auth";
import { Logo, LogoMark } from "./brand/logo";
import { CommandMenu, isTyping } from "./command-menu";
import { Avatar } from "./ui/avatar";
import { Kbd } from "./ui/button";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  DownloadIcon,
  InboxIcon,
  KeyIcon,
  LogoutIcon,
  MenuIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  UsersIcon,
} from "./ui/icons";
import type { Expense } from "@/lib/types";
import { useApi } from "@/lib/use-api";

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  count?: number;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`group relative flex h-9 items-center gap-3 rounded-md px-3 text-sm transition-colors ${
        active ? "bg-white/[0.09] font-medium text-white" : "text-white/65 hover:bg-white/[0.05] hover:text-white"
      }`}
    >
      {active ? <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-signal" aria-hidden="true" /> : null}
      <Icon className={active ? "text-signal" : "text-white/45 transition-colors group-hover:text-white/75"} />
      <span className="flex-1">{item.label}</span>
      {item.count ? (
        <span className={`text-xs tabular ${active ? "text-signal" : "text-white/55"}`} aria-label={`${String(item.count)} waiting`}>
          {item.count}
        </span>
      ) : null}
    </Link>
  );
}

/** The signed-in person, with their account actions in a small menu. */
function AccountMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!user) return null;
  const item = "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-muted hover:bg-sunken hover:text-foreground";
  const pick = () => {
    setOpen(false);
    onNavigate?.();
  };

  return (
    <div ref={box} className="relative">
      {open ? (
        <div role="menu" className="pop-in absolute inset-x-0 bottom-full mb-2 rounded-xl border border-line bg-surface p-1.5 shadow-overlay">
          <Link role="menuitem" to="/account" onClick={pick} className={item}>
            <KeyIcon className="text-subtle" />
            Change password
          </Link>
          <Link role="menuitem" to="/welcome" onClick={pick} className={item}>
            <ArrowRightIcon className="text-subtle" />
            Show the welcome again
          </Link>
          <div className="my-1 border-t border-line" />
          <button role="menuitem" type="button" onClick={() => void signOut()} className={item}>
            <LogoutIcon className="text-subtle" />
            Sign out
          </button>
        </div>
      ) : null}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => { setOpen((v) => !v); }}
        className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-white transition-colors hover:bg-white/[0.06]"
      >
        <Avatar name={user.full_name} onDark />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{user.full_name}</span>
          <span className="block truncate text-xs text-white/55">{user.designation || user.email}</span>
        </span>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="shrink-0 text-white/45">
          <path d="m4 5.5 3-3 3 3M4 8.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const isAdmin = user?.role === "admin";
  // Same request as the Approvals page, so the two share one cached answer.
  const waiting = useApi<Expense[]>(isAdmin ? "/expenses" : null).data?.filter((e) => e.status === "submitted").length ?? 0;
  const close = () => { setMenuOpen(false); };

  useEffect(() => {
    if (!loading && !user) void navigate("/login", { replace: true });
    else if (user && !user.onboarded) void navigate("/welcome", { replace: true });
  }, [loading, user, navigate]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (event.key.toLowerCase() === "n" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTyping(event.target)) {
        event.preventDefault();
        void navigate("/expenses/new");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); };
  }, [navigate]);

  if (loading || !user || !user.onboarded) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LogoMark size={36} className="skeleton !bg-transparent" />
      </div>
    );
  }

  // Hidden while adding a bill, and on a trip page, which has its own button that files the bill under the trip.
  const hideAddButton = pathname.startsWith("/expenses/new") || /^\/trips\/\d+/.test(pathname);
  const isActive = (href: string) => (href === "/" ? pathname === "/" || /^\/expenses\/\d+/.test(pathname) : pathname.startsWith(href));
  const adminActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  const employeeNav: NavItem[] = [
    { href: "/", label: "My expenses", icon: ReceiptIcon },
    { href: "/trips", label: "Trips", icon: BriefcaseIcon },
    { href: "/downloads", label: "Downloads", icon: DownloadIcon },
  ];
  const adminNav: NavItem[] = [
    { href: "/admin", label: "Approvals", icon: InboxIcon, count: waiting },
    { href: "/admin/people", label: "People", icon: UsersIcon },
  ];

  const search = (
    <button
      type="button"
      onClick={() => { setPaletteOpen(true); }}
      className="flex h-9 w-full items-center gap-2.5 rounded-md border border-white/[0.12] bg-white/[0.05] px-3 text-sm text-white/55 transition-colors hover:border-white/20 hover:text-white/80"
    >
      <SearchIcon width={16} height={16} />
      <span className="flex-1 text-left">Search</span>
      <span className="flex gap-0.5">
        <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd>
        <Kbd>K</Kbd>
      </span>
    </button>
  );

  const nav = (
    <nav className="flex flex-col gap-6" aria-label="Main">
      <Link
        to="/expenses/new"
        onClick={close}
        className="group flex h-10 items-center gap-2.5 rounded-md bg-white px-3 text-sm font-semibold text-accent shadow-card transition-colors hover:bg-white/90"
      >
        <PlusIcon />
        <span className="flex-1">Add a bill</span>
        <Kbd className="hidden md:inline-flex">N</Kbd>
      </Link>
      <div className="space-y-0.5">
        {employeeNav.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(item.href)} onNavigate={close} />
        ))}
      </div>
      {isAdmin ? (
        <div className="space-y-0.5">
          <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-white/40">Founder</p>
          {adminNav.map((item) => (
            <NavLink key={item.href} item={item} active={adminActive(item.href)} onNavigate={close} />
          ))}
        </div>
      ) : null}
    </nav>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="brand-panel hidden md:sticky md:top-0 md:flex md:h-screen md:flex-col md:px-4 md:pb-4 md:pt-5">
        <Link to="/" className="mb-6 flex px-2" aria-label="XPNS home">
          <Logo onDark />
        </Link>
        <div className="mb-5">{search}</div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <div className="border-t border-white/10 pt-3">
          <AccountMenu />
        </div>
      </aside>

      <header className="brand-panel sticky top-0 z-20 flex items-center justify-between px-4 py-2.5 md:hidden">
        <Link to="/" aria-label="XPNS home">
          <Logo size={26} onDark />
        </Link>
        <div className="flex gap-1.5">
          <button
            type="button"
            aria-label="Search"
            onClick={() => { setPaletteOpen(true); }}
            className="flex size-10 items-center justify-center rounded-md text-white/70 hover:bg-white/[0.06]"
          >
            <SearchIcon />
          </button>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => { setMenuOpen((open) => !open); }}
            className="flex size-10 items-center justify-center rounded-md border border-white/[0.15] text-white/80"
          >
            <MenuIcon />
          </button>
        </div>
      </header>
      {menuOpen ? (
        <div className="fixed inset-0 top-[61px] z-20 md:hidden">
          <div className="fade-in absolute inset-0 bg-ink/20" onClick={close} aria-hidden="true" />
          <div className="brand-panel pop-in relative space-y-5 px-4 pb-4 pt-5 shadow-raised">
            {nav}
            <div className="border-t border-white/10 pt-3">
              <AccountMenu onNavigate={close} />
            </div>
          </div>
        </div>
      ) : null}

      <main className={`mx-auto w-full min-w-0 max-w-6xl px-4 py-7 md:px-10 md:py-12 ${hideAddButton ? "" : "pb-28 md:pb-12"}`}>
        <div key={pathname} className="page-enter">
          {children}
        </div>
      </main>

      {/* On phones, adding a bill is one thumb away from every screen. */}
      {hideAddButton || menuOpen ? null : (
        <Link
          to="/expenses/new"
          aria-label="Add a bill"
          className="fixed bottom-5 right-5 z-30 flex h-14 items-center gap-2 rounded-full bg-accent pl-5 pr-6 text-sm font-medium text-white shadow-[0_10px_30px_-8px_rgb(15_33_56/0.6)] transition-colors hover:bg-accent-strong active:translate-y-px md:hidden"
        >
          <PlusIcon width={20} height={20} />
          Add a bill
        </Link>
      )}

      <CommandMenu open={paletteOpen} onClose={() => { setPaletteOpen(false); }} />
    </div>
  );
}
