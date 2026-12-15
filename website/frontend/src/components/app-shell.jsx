import { Link, useLocation, useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./auth";
import { Logo, LogoLoader } from "./brand/logo";
import { CommandMenu, isTyping } from "./command-menu";
import { NotificationBell } from "./notifications";
import { Avatar } from "./ui/avatar";
import { Kbd } from "./ui/button";
import { ArrowRightIcon, ChartIcon, ChevronDownIcon, ChevronLeftIcon, HelpIcon, InboxIcon, KeyIcon, LogoutIcon, MenuIcon, PlusIcon, ReceiptIcon, SearchIcon, UserIcon, UsersIcon, } from "./ui/icons";
import { useLiveSync } from "@/lib/live-sync";
import { useApi } from "@/lib/use-api";
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);
function NavLink({ item, onNavigate }) {
    const Icon = item.icon;
    return (<Link to={item.href} onClick={onNavigate} aria-current={item.active ? "page" : undefined} className={`group relative mx-3 flex h-11 items-center gap-3.5 rounded-lg px-3.5 text-[14.5px] ${item.active
            ? "bg-white/[0.08] font-semibold text-white"
            : "font-medium text-white/70 hover:bg-white/[0.05] hover:text-white"}`}>
      {item.active ? (<span className="absolute -left-3 inset-y-1.5 w-[3px] bg-signal" aria-hidden="true"/>) : null}
      <Icon width={19} height={19} className={item.active ? "text-signal" : "text-white/60 group-hover:text-white/85"}/>
      <span className="flex-1">{item.label}</span>
      {item.count ? (<span className="min-w-6 rounded bg-signal/15 px-2 py-0.5 text-center text-[11.5px] font-semibold text-signal tabular" aria-label={`${String(item.count)} waiting`}>
          {item.count}
        </span>) : null}
    </Link>);
}
function NavGroup({ title, items, onNavigate }) {
    return (<div>
      <p className="px-6 pb-2 text-[12px] font-semibold text-white/60">{title}</p>
      {items.map((item) => (<NavLink key={item.href} item={item} onNavigate={onNavigate}/>))}
    </div>);
}
/** Closes a popover on an outside click or Escape. */
function useDismiss(open, close) {
    const box = useRef(null);
    useEffect(() => {
        if (!open)
            return;
        const handler = (event) => {
            if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target))
                close();
        };
        document.addEventListener("mousedown", handler);
        document.addEventListener("keydown", handler);
        return () => {
            document.removeEventListener("mousedown", handler);
            document.removeEventListener("keydown", handler);
        };
    }, [open, close]);
    return box;
}
/** The signed-in person at the right of the top bar, with their account actions below. */
function AccountMenu() {
    const { user, signOut } = useAuth();
    const [open, setOpen] = useState(false);
    const box = useDismiss(open, () => { setOpen(false); });
    if (!user)
        return null;
    const item = "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-muted hover:bg-sunken hover:text-foreground";
    const pick = () => { setOpen(false); };
    return (<div ref={box} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen((v) => !v); }} className="flex items-center gap-3 rounded-lg py-1.5 pl-1.5 pr-2 text-left transition-colors hover:bg-sunken">
        <Avatar name={user.full_name} size={36} solid/>
        <span className="hidden min-w-0 lg:block">
          <span className="block max-w-40 truncate font-display text-[14px] font-semibold leading-tight">{user.full_name}</span>
          <span className="block max-w-40 truncate text-[12.5px] leading-tight text-muted">
            {user.role === "admin" ? "Founder" : user.designation || "Employee"}
          </span>
        </span>
        <ChevronDownIcon width={16} height={16} className={`text-subtle transition-transform ${open ? "rotate-180" : ""}`}/>
      </button>
      {open ? (<div role="menu" className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-overlay">
          <div className="border-b border-line px-3 pb-3 pt-2">
            <p className="truncate text-sm font-semibold">{user.full_name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="pt-1.5">
            <Link role="menuitem" to="/account" onClick={pick} className={item}>
              <UserIcon className="text-subtle"/>
              Account
            </Link>
            <Link role="menuitem" to="/account" onClick={pick} className={item}>
              <KeyIcon className="text-subtle"/>
              Change password
            </Link>
            <Link role="menuitem" to="/welcome" onClick={pick} className={item}>
              <ArrowRightIcon className="text-subtle"/>
              Show the welcome again
            </Link>
          </div>
          <div className="my-1.5 border-t border-line"/>
          <button role="menuitem" type="button" onClick={() => void signOut()} className={item}>
            <LogoutIcon className="text-subtle"/>
            Sign out
          </button>
        </div>) : null}
    </div>);
}
/**
 * The page's name for the top bar, and where its back arrow leads. Pages in the sidebar have no
 * back arrow: the sidebar already shows where they are.
 */
function pageTitle(pathname, isAdmin) {
    const toBills = isAdmin ? { to: "/admin", label: "Approvals" } : { to: "/bills", label: "Bills" };
    if (pathname === "/expenses/new")
        return { title: "Add a bill", back: { to: "/bills", label: "Bills" } };
    if (/^\/expenses\/\d+/.test(pathname))
        return { title: "Bill", back: toBills };
    const top = { "/": "My expenses", "/bills": "Bills", "/account": "Account", "/admin": "Approvals", "/admin/insights": "Insights", "/admin/people": "People" };
    return { title: top[pathname] ?? "Not found" };
}
/** Back arrow and page name, at the left of the top bar. */
function TopTitle({ pathname, isAdmin }) {
    const navigate = useNavigate();
    const { title, back } = pageTitle(pathname, isAdmin);
    // Back to the page the person came from when it was inside XPNS, else up to the parent page.
    const goBack = () => {
        if ((window.history.state?.idx ?? 0) > 0)
            void navigate(-1);
        else if (back)
            void navigate(back.to);
    };
    return (<div className="flex min-w-0 items-center gap-3">
      {back ? (<button type="button" onClick={goBack} aria-label={`Back to ${back.label}`} title={`Back to ${back.label}`} className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:bg-sunken hover:text-foreground">
          <ChevronLeftIcon width={18} height={18}/>
        </button>) : null}
      <div className="min-w-0">
        <p className="truncate font-display text-[17px] font-semibold leading-tight">{title}</p>
        {back ? <p className="truncate text-[12.5px] leading-tight text-muted">{back.label}</p> : null}
      </div>
    </div>);
}
export function AppShell({ children }) {
    const { user, loading } = useAuth();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const isAdmin = user?.role === "admin";
    // Same request as the Approvals page, so the two share one cached answer.
    const waiting = useApi(isAdmin ? "/expenses" : null).data?.filter((e) => e.status === "submitted").length ?? 0;
    const close = () => { setMenuOpen(false); };
    // Live sync: bills sent, approved or paid elsewhere show up here at once.
    useLiveSync(user?.onboarded && !user.must_change_password ? user.id : null, user?.role);
    // The founder sees how many bills wait even from another tab.
    useEffect(() => {
        document.title = isAdmin && waiting ? `(${String(waiting)}) XPNS` : "XPNS";
    }, [isAdmin, waiting]);
    useEffect(() => {
        if (!loading && !user)
            void navigate("/login", { replace: true });
        else if (user && (!user.onboarded || user.must_change_password))
            void navigate("/welcome", { replace: true });
    }, [loading, user, navigate]);
    useEffect(() => {
        const onKey = (event) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                setPaletteOpen((open) => !open);
            }
            else if (event.key.toLowerCase() === "n" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTyping(event.target)) {
                event.preventDefault();
                void navigate("/expenses/new");
            }
        };
        window.addEventListener("keydown", onKey);
        return () => { window.removeEventListener("keydown", onKey); };
    }, [navigate]);
    // On a phone the floating "Add a bill" button rides up with the keyboard and covers the
    // field being typed in, so it steps aside while a text field has focus.
    const [typing, setTyping] = useState(false);
    useEffect(() => {
        const opensKeyboard = (el) => isTyping(el) && !(el instanceof HTMLInputElement && ["checkbox", "radio", "file", "button", "submit", "range", "color"].includes(el.type));
        const onFocusIn = (event) => { setTyping(opensKeyboard(event.target)); };
        const onFocusOut = () => { setTyping(false); };
        document.addEventListener("focusin", onFocusIn);
        document.addEventListener("focusout", onFocusOut);
        return () => {
            document.removeEventListener("focusin", onFocusIn);
            document.removeEventListener("focusout", onFocusOut);
        };
    }, []);
    if (loading || !user || !user.onboarded || user.must_change_password)
        return <LogoLoader />;
    const hideAddButton = pathname.startsWith("/expenses/new");
    const onBill = /^\/expenses\/\d+/.test(pathname);
    const main = [
        { href: "/", label: "My expenses", icon: ChartIcon, active: pathname === "/" },
        { href: "/bills", label: "Bills", icon: ReceiptIcon, active: pathname === "/bills" || (onBill && !isAdmin) },
        { href: "/expenses/new", label: "Add a bill", icon: PlusIcon, active: pathname === "/expenses/new" },
    ];
    const founder = [
        { href: "/admin", label: "Approvals", icon: InboxIcon, count: waiting, active: pathname === "/admin" || (onBill && isAdmin) },
        { href: "/admin/insights", label: "Insights", icon: ChartIcon, active: pathname.startsWith("/admin/insights") },
        { href: "/admin/people", label: "People", icon: UsersIcon, active: pathname.startsWith("/admin/people") },
    ];
    const settings = [{ href: "/account", label: "Account", icon: UserIcon, active: pathname === "/account" }];
    const nav = (<nav className="flex flex-col gap-7 py-6" aria-label="Main">
      <NavGroup title="Main" items={main} onNavigate={close}/>
      {isAdmin ? <NavGroup title="Founder" items={founder} onNavigate={close}/> : null}
      <NavGroup title="Settings" items={settings} onNavigate={close}/>
    </nav>);
    return (<div className="min-h-screen md:grid md:grid-cols-[272px_minmax(0,1fr)]">
      <aside className="nav-surface hidden md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <Link to="/" className="flex h-[76px] shrink-0 items-center border-b border-white/[0.08] px-6" aria-label="XPNS home">
          <Logo onDark/>
        </Link>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <a href="https://celerisventures.ai" target="_blank" rel="noreferrer" title="Celeris Venture Systems" className="group flex items-center gap-3 border-t border-white/[0.08] px-6 py-[18px] transition-colors hover:bg-white/[0.03]">
          <img src="/celeris-logo-white.png" alt="Celeris Venture Systems" width={52} height={20} className="h-5 w-auto opacity-90 transition-opacity group-hover:opacity-100"/>
          <span aria-hidden="true" className="h-4 w-px bg-white/15"/>
          <span className="font-display text-[12.5px] font-semibold tracking-[-0.005em] text-white/70 transition-colors group-hover:text-white">Velocity is Value.</span>
        </a>
      </aside>

      <div className="app-canvas flex min-w-0 flex-col">
        {/* Top bar: on phones a navy strip with the menu; from tablets up, white with the trail and the account. */}
        <header className="nav-surface sticky top-0 z-20 flex h-[60px] items-center justify-between px-4 md:hidden">
          <Link to="/" aria-label="XPNS home">
            <Logo onDark/>
          </Link>
          <div className="flex gap-1.5">
            <NotificationBell onDark/>
            <button type="button" aria-label="Search" onClick={() => { setPaletteOpen(true); }} className="flex size-10 items-center justify-center rounded-md text-white/75 hover:bg-white/[0.06]">
              <SearchIcon />
            </button>
            <button type="button" aria-expanded={menuOpen} aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => { setMenuOpen((open) => !open); }} className="flex size-10 items-center justify-center rounded-md border border-white/[0.15] text-white/85">
              <MenuIcon />
            </button>
          </div>
        </header>

        <header className="sticky top-0 z-20 hidden h-[76px] items-center justify-between gap-6 border-b border-line bg-surface px-8 md:flex lg:px-10">
          <TopTitle pathname={pathname} isAdmin={isAdmin}/>

          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => { setPaletteOpen(true); }} className="hidden h-10 w-60 items-center gap-2.5 rounded-lg border border-line-strong/80 bg-surface px-3 text-sm text-subtle shadow-card transition-colors hover:border-line-strong hover:text-muted lg:flex">
              <SearchIcon width={16} height={16}/>
              <span className="flex-1 text-left">Search bills</span>
              <span className="flex gap-0.5">
                <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd>
                <Kbd>K</Kbd>
              </span>
            </button>
            <button type="button" aria-label="Search" onClick={() => { setPaletteOpen(true); }} className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-foreground lg:hidden">
              <SearchIcon />
            </button>
            <NotificationBell />
            <Link to="/welcome" aria-label="How XPNS works" title="How XPNS works" className="flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-foreground">
              <HelpIcon width={20} height={20}/>
            </Link>
            {hideAddButton ? null : (<Link to="/expenses/new" className="btn-primary ml-1 flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-shadow">
                <PlusIcon width={17} height={17}/>
                Add a bill
              </Link>)}
            <span className="mx-2 h-8 w-px bg-line" aria-hidden="true"/>
            <AccountMenu />
          </div>
        </header>

        {menuOpen ? (<div className="fixed inset-0 top-[60px] z-20 md:hidden">
            <div className="absolute inset-0 bg-nav-2/40" onClick={close} aria-hidden="true"/>
            <div className="nav-surface relative max-h-[calc(100vh-60px)] overflow-y-auto shadow-raised">
              {nav}
              <MobileAccount />
            </div>
          </div>) : null}

        <main className={`mx-auto w-full min-w-0 max-w-[1240px] flex-1 px-4 py-7 md:px-8 md:py-10 lg:px-10 ${hideAddButton ? "" : "pb-28 md:pb-12"}`}>
          <div key={pathname}>
            {children}
          </div>
        </main>
      </div>

      {/* On phones, adding a bill is one thumb away from every screen. */}
      {hideAddButton || menuOpen || typing ? null : (<Link to="/expenses/new" aria-label="Add a bill" className="btn-primary fixed bottom-5 right-5 z-30 flex h-14 items-center gap-2 rounded-full pl-5 pr-6 text-sm font-semibold active:translate-y-px md:hidden">
          <PlusIcon width={20} height={20}/>
          Add a bill
        </Link>)}

      <CommandMenu open={paletteOpen} onClose={() => { setPaletteOpen(false); }}/>
    </div>);
}
/** On phones the account sits at the foot of the menu panel. */
function MobileAccount() {
    const { user, signOut } = useAuth();
    if (!user)
        return null;
    return (<div className="flex items-center gap-3 border-t border-white/[0.08] px-6 py-4 text-white">
      <Avatar name={user.full_name} size={36} onDark/>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{user.full_name}</span>
        <span className="block truncate text-xs text-white/55">{user.email}</span>
      </span>
      <button type="button" onClick={() => void signOut()} className="flex h-9 items-center gap-2 rounded-md border border-white/15 px-3 text-sm text-white/85 hover:bg-white/[0.06]">
        <LogoutIcon width={16} height={16}/>
        Sign out
      </button>
    </div>);
}
