"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { useAuth } from "./auth";

interface NavItem {
  href: string;
  label: string;
}

const employeeNav: NavItem[] = [
  { href: "/", label: "My expenses" },
  { href: "/expenses/new", label: "Add a bill" },
  { href: "/trips", label: "Trips" },
  { href: "/downloads", label: "Downloads" },
];

const adminNav: NavItem[] = [
  { href: "/admin", label: "Approvals" },
  { href: "/admin/people", label: "People" },
];

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`block rounded-md px-3 py-2 text-sm ${
        active ? "bg-background font-medium text-foreground" : "text-muted hover:bg-background hover:text-foreground"
      }`}
    >
      {item.label}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const close = () => setMenuOpen(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  }

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const adminActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  const nav = (
    <nav className="flex flex-col gap-6">
      <div className="space-y-0.5">
        {employeeNav.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(item.href)} onNavigate={close} />
        ))}
      </div>
      {user.role === "admin" ? (
        <div className="space-y-0.5">
          <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted">Founder</p>
          {adminNav.map((item) => (
            <NavLink key={item.href} item={item} active={adminActive(item.href)} onNavigate={close} />
          ))}
        </div>
      ) : null}
    </nav>
  );

  const account = (
    <div className="border-t border-line pt-4">
      <p className="truncate px-3 text-sm font-medium">{user.full_name}</p>
      <p className="truncate px-3 text-xs text-muted">{user.email}</p>
      <div className="mt-2 space-y-0.5">
        <NavLink item={{ href: "/account", label: "Change password" }} active={pathname === "/account"} onNavigate={close} />
        <button
          type="button"
          onClick={() => void signOut()}
          className="block w-full rounded-md px-3 py-2 text-left text-sm text-muted hover:bg-background hover:text-foreground"
        >
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_1fr]">
      <aside className="hidden border-r border-line bg-surface md:flex md:min-h-screen md:flex-col md:justify-between md:p-4">
        <div>
          <Link href="/" className="mb-6 block px-3 text-lg font-semibold tracking-tight">
            XPNS
          </Link>
          {nav}
        </div>
        {account}
      </aside>

      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 md:hidden">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          XPNS
        </Link>
        <button
          type="button"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="rounded-md border border-line px-3 py-1.5 text-sm"
        >
          Menu
        </button>
      </header>
      {menuOpen ? (
        <div className="space-y-4 border-b border-line bg-surface p-4 md:hidden">
          {nav}
          {account}
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">{children}</main>
    </div>
  );
}
