import { Link, useLocation, useNavigate, useNavigationType } from "react-router";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./auth";
import { Logo, LogoLoader } from "./brand/logo";
import { CommandMenu, isTyping } from "./command-menu";
import { NotificationBell } from "./notifications";
import { TopBarTitle } from "./page-title";
import { Avatar } from "./ui/avatar";

import { ThemeSwitch, ThemeToggle } from "./theme-switch";
import { SignOutDialog } from "./sign-out-dialog";
import { ChartIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, HelpIcon, BellIcon, HomeIcon, InboxIcon, KeyIcon, PieIcon, LogoutIcon, MenuIcon, PlusIcon, ReceiptIcon, SearchIcon, UserIcon, UsersIcon, } from "./ui/icons";
import { useLiveSync } from "@/lib/live-sync";
import { useApi } from "@/lib/use-api";
import { loginUrl } from "@/lib/next";
function NavLink({ item, onNavigate, replace = false }) {
    const Icon = item.icon;
    return (<Link to={item.href} replace={replace} onClick={onNavigate} aria-current={item.active ? "page" : undefined} className={`group relative mx-3 flex h-11 items-center gap-3.5 rounded-lg px-3.5 text-[15px] ${item.active
            ? "bg-white/[0.08] font-semibold text-white"
            : "font-medium text-white/70 hover:bg-white/[0.05] hover:text-white"}`}>
      {item.active ? (<span className="absolute -left-3 inset-y-1.5 w-[3px] bg-signal" aria-hidden="true"/>) : null}
      <Icon width={19} height={19} className={item.active ? "text-signal" : "text-white/60 group-hover:text-white/85"}/>
      <span className="flex-1">{item.label}</span>
      {item.count ? (<span className="min-w-6 rounded bg-signal/15 px-2 py-0.5 text-center text-[12px] font-semibold text-signal tabular" aria-label={`${String(item.count)} waiting`}>
          {item.count}
        </span>) : null}
    </Link>);
}
function NavGroup({ title, items, onNavigate, replace = false }) {
    return (<div>
      <p className="px-6 pb-2 text-[12px] font-semibold text-white/60">{title}</p>
      {items.map((item) => (<NavLink key={item.href} item={item} onNavigate={onNavigate} replace={replace}/>))}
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
    const { user } = useAuth();
    const [open, setOpen] = useState(false);
    const [asking, setAsking] = useState(false);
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
          <span className="block max-w-40 truncate text-[13px] leading-tight text-muted">
            {user.role === "admin" ? "Founder" : "Employee"}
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
            <Link role="menuitem" to="/guide" onClick={pick} className={item}>
              <HelpIcon className="text-subtle"/>
              How XPNS works
            </Link>
          </div>
          <div className="my-1.5 border-t border-line"/>
          <ThemeSwitch className="mx-1.5 mb-1.5"/>
          <button role="menuitem" type="button" onClick={() => { setOpen(false); setAsking(true); }} className={item}>
            <LogoutIcon className="text-subtle"/>
            Sign out
          </button>
        </div>) : null}
      {asking ? <SignOutDialog onClose={() => { setAsking(false); }}/> : null}
    </div>);
}
/**
 * Back and forward through the screens already visited in XPNS, as in a browser. Back works on
 * every screen but Home (up to the parent screen when there is nothing to go back to); forward
 * shows only after going back.
 */
function useHistoryArrows(pathname, isAdmin) {
    const navigate = useNavigate();
    const type = useNavigationType();
    const location = useLocation();
    const idx = window.history.state?.idx ?? 0;
    const [seen, setSeen] = useState({ key: location.key, furthest: idx });
    if (seen.key !== location.key)
        setSeen({ key: location.key, furthest: type === "PUSH" ? idx : Math.max(seen.furthest, idx) });
    const furthest = seen.key === location.key ? seen.furthest : type === "PUSH" ? idx : Math.max(seen.furthest, idx);
    const parent = pageTitle(pathname, isAdmin).back ?? { to: "/", label: "Home" };
    return {
        canBack: pathname !== "/",
        backLabel: idx > 0 ? "Back" : `Back to ${parent.label}`,
        back: () => {
            if (idx > 0)
                void navigate(-1);
            else
                void navigate(parent.to);
        },
        canForward: idx < furthest,
        forward: () => { void navigate(1); },
    };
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
    const top = { "/": "My expenses", "/bills": "Bills", "/alerts": "Alerts", "/account": "Account", "/guide": "How XPNS works", "/admin": "Approvals", "/admin/insights": "Insights", "/admin/people": "People" };
    return { title: top[pathname] ?? "Not found" };
}
/** Back and forward arrows, then the page's name, at the left of the top bar. */
function TopTitle({ pathname, isAdmin, arrows }) {
    const { title, back } = pageTitle(pathname, isAdmin);
    const step = "flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:bg-sunken hover:text-foreground disabled:pointer-events-none disabled:opacity-35";
    return (<div className="flex min-w-0 items-center gap-3">
      {arrows.canBack || arrows.canForward ? (<div className="flex gap-1.5">
          <button type="button" onClick={arrows.back} disabled={!arrows.canBack} aria-label={arrows.backLabel} title={arrows.backLabel} className={step}>
            <ChevronLeftIcon width={18} height={18}/>
          </button>
          <button type="button" onClick={arrows.forward} disabled={!arrows.canForward} aria-label="Forward" title="Forward" className={step}>
            <ChevronRightIcon width={18} height={18}/>
          </button>
        </div>) : null}
      <div className="min-w-0">
        <p className="truncate font-display text-[17px] font-semibold leading-tight">{title}</p>
        {back ? <p className="truncate text-[13px] leading-tight text-muted">{back.label}</p> : null}
      </div>
    </div>);
}
export function AppShell({ children }) {
    const { user, loading } = useAuth();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);
    const arrows = useHistoryArrows(pathname, user?.role === "admin");
    const [paletteOpen, setPaletteOpen] = useState(false);
    const isAdmin = user?.role === "admin";
    // Same request as the Approvals page, so the two share one cached answer.
    const waiting = useApi(isAdmin ? "/expenses" : null).data?.filter((e) => e.status === "submitted").length ?? 0;
    const close = () => { setMenuOpen(false); };
    // The side menu takes a step in the history, so Android's Back button closes it as in other
    // apps. Picking a page in it replaces that step; closing it any other way steps back.
    const openMenu = () => {
        window.history.pushState({ ...window.history.state, xpnsMenu: true }, "");
        setMenuOpen(true);
    };
    const closeMenu = () => {
        if (window.history.state?.xpnsMenu)
            window.history.back();
        else
            setMenuOpen(false);
    };
    useEffect(() => {
        const onPop = () => { setMenuOpen(Boolean(window.history.state?.xpnsMenu)); };
        window.addEventListener("popstate", onPop);
        return () => { window.removeEventListener("popstate", onPop); };
    }, []);
    // Live sync: bills sent, approved or paid elsewhere show up here at once.
    useLiveSync(user?.onboarded && !user.must_change_password ? user.id : null, user?.role);
    // The founder sees how many bills wait even from another tab.
    useEffect(() => {
        document.title = isAdmin && waiting ? `(${String(waiting)}) XPNS` : "XPNS";
    }, [isAdmin, waiting]);
    useEffect(() => {
        if (!loading && !user)
            void navigate(loginUrl(window.location), { replace: true });
        else if (user && (!user.onboarded || user.must_change_password))
            void navigate("/welcome", { replace: true });
    }, [loading, user, navigate]);
    useEffect(() => {
        const onKey = (event) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                setPaletteOpen((open) => !open);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => { window.removeEventListener("keydown", onKey); };
    }, []);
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
        { href: "/", label: "My expenses", icon: PieIcon, active: pathname === "/" },
        { href: "/bills", label: "Bills", icon: ReceiptIcon, active: pathname === "/bills" || (onBill && !isAdmin) },
        { href: "/expenses/new", label: "Add a bill", icon: PlusIcon, active: pathname === "/expenses/new" },
    ];
    const founder = [
        { href: "/admin", label: "Approvals", icon: InboxIcon, count: waiting, active: pathname === "/admin" || (onBill && isAdmin) },
        { href: "/admin/insights", label: "Insights", icon: ChartIcon, active: pathname.startsWith("/admin/insights") },
        { href: "/admin/people", label: "People", icon: UsersIcon, active: pathname.startsWith("/admin/people") },
    ];
    const settings = [
        { href: "/alerts", label: "Alerts", icon: BellIcon, active: pathname === "/alerts" },
        { href: "/account", label: "Account", icon: UserIcon, active: pathname === "/account" },
        { href: "/guide", label: "How XPNS works", icon: HelpIcon, active: pathname === "/guide" },
    ];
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
          <span className="font-display text-[13px] font-semibold tracking-[-0.005em] text-white/70 transition-colors group-hover:text-white">Velocity is Value.</span>
        </a>
      </aside>

      <div className="app-canvas flex min-w-0 flex-col">
        {/* Top bar: on phones a navy strip with the menu; from tablets up, white with the trail and the account. */}
        <PhoneTopBar pathname={pathname} isAdmin={isAdmin} arrows={arrows} menuOpen={menuOpen} onMenu={openMenu} onSearch={() => { setPaletteOpen(true); }}/>

        <header className="sticky top-0 z-20 hidden h-[76px] items-center justify-between gap-6 border-b border-line bg-surface px-8 md:flex lg:px-10">
          <TopTitle pathname={pathname} isAdmin={isAdmin} arrows={arrows}/>

          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => { setPaletteOpen(true); }} className="hidden h-10 w-60 items-center gap-2.5 rounded-lg border border-line-strong/80 bg-surface px-3 text-sm text-subtle shadow-card transition-colors hover:border-line-strong hover:text-muted lg:flex">
              <SearchIcon width={16} height={16}/>
              <span className="flex-1 text-left">Search bills</span>
            </button>
            <button type="button" aria-label="Search" onClick={() => { setPaletteOpen(true); }} className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-foreground lg:hidden">
              <SearchIcon />
            </button>
            <NotificationBell />
            <Link to="/guide" aria-label="How XPNS works" title="How XPNS works" className="flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-foreground">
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

        <Drawer open={menuOpen} onClose={closeMenu}>
          <nav className="flex flex-col gap-6 py-5" aria-label="Main">
            <NavGroup title="Main" items={main} onNavigate={close} replace/>
            {isAdmin ? <NavGroup title="Founder" items={founder} onNavigate={close} replace/> : null}
            <NavGroup title="Settings" items={settings} onNavigate={close} replace/>
          </nav>
        </Drawer>

        <main className={`mx-auto w-full min-w-0 max-w-[1240px] flex-1 px-4 py-5 md:px-8 md:py-10 lg:px-10 ${hideAddButton ? "" : "pb-28 md:pb-12"}`}>
          <div key={pathname} className="page-enter">
            <TopBarTitle.Provider value={pageTitle(pathname, isAdmin).title}>{children}</TopBarTitle.Provider>
          </div>
        </main>
      </div>

      {/* On phones, the main screens sit in a tab bar at the bottom, as in any phone app. */}
      {typing || hideAddButton ? null : <BottomTabs pathname={pathname} isAdmin={isAdmin} waiting={waiting}/>}

      <CommandMenu open={paletteOpen} onClose={() => { setPaletteOpen(false); }}/>
    </div>);
}
/** Good morning, afternoon or evening, by the phone's own clock. */
export function greeting(now = new Date()) {
    const h = now.getHours();
    return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 17 ? "Good afternoon" : "Good evening";
}
/**
 * The greeting, kept in step with the clock while XPNS stays open: checked every 30 seconds and
 * whenever the app comes back to the front, so it turns from morning to afternoon by itself.
 */
function useGreeting() {
    const [text, setText] = useState(() => greeting());
    useEffect(() => {
        const tick = () => { setText(greeting()); };
        const timer = window.setInterval(tick, 30_000);
        const onShow = () => {
            if (document.visibilityState === "visible")
                tick();
        };
        document.addEventListener("visibilitychange", onShow);
        window.addEventListener("focus", tick);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", onShow);
            window.removeEventListener("focus", tick);
        };
    }, []);
    return text;
}
/**
 * The phone's top bar: light and see-through over the page, with a hairline and a soft shadow
 * once the page scrolls under it. Home greets the person; every other screen shows its name.
 */
function PhoneTopBar({ pathname, isAdmin, arrows, menuOpen, onMenu, onSearch }) {
    const { user } = useAuth();
    const { title } = pageTitle(pathname, isAdmin);
    const hello = useGreeting();
    const [scrolled, setScrolled] = useState(false);
    useEffect(() => {
        const onScroll = () => { setScrolled(window.scrollY > 4); };
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => { window.removeEventListener("scroll", onScroll); };
    }, []);
    const home = pathname === "/";
    const iconButton = "flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground transition-colors active:bg-sunken";
    return (<header style={{ paddingTop: "env(safe-area-inset-top)" }} className={`sticky top-0 z-20 select-none border-b bg-background/80 backdrop-blur-xl backdrop-saturate-150 transition-[border-color,box-shadow] duration-200 md:hidden ${scrolled ? "border-line shadow-[0_6px_20px_-12px_rgb(20_48_94/0.35)]" : "border-transparent"}`}>
      <div className="flex h-[68px] items-center gap-1 px-2.5">
        <button type="button" aria-expanded={menuOpen} aria-label="Open menu" onClick={onMenu} className={iconButton}>
          <MenuIcon width={24} height={24}/>
        </button>
        {arrows.canBack ? (<button type="button" onClick={arrows.back} aria-label={arrows.backLabel} className={iconButton}>
            <ChevronLeftIcon width={24} height={24}/>
          </button>) : null}
        {home && user ? (<div className="min-w-0 flex-1 px-1.5 leading-tight">
            <p className="truncate text-[14px] text-muted">{hello},</p>
            <p className="truncate font-display text-[24px] font-semibold leading-[1.15] tracking-[-0.02em]">{user.full_name.split(" ")[0]}</p>
          </div>) : (<p className="min-w-0 flex-1 truncate px-1 font-display text-[20px] font-semibold tracking-[-0.02em]">{title}</p>)}
        {arrows.canForward ? (<button type="button" onClick={arrows.forward} aria-label="Forward" className={iconButton}>
            <ChevronRightIcon width={24} height={24}/>
          </button>) : null}
        {home ? <ThemeToggle className={iconButton}/> : null}
        <button type="button" aria-label="Search" onClick={onSearch} className={iconButton}>
          <SearchIcon width={21} height={21}/>
        </button>
        <NotificationBell />
      </div>
    </header>);
}
/**
 * The side menu on phones: slides in from the left over a dimmed page, with the person at the
 * top. Closes on a tap outside, a swipe to the left, or Android's Back button.
 */
/**
 * onClose steps back out of the menu's history step (Back, a tap outside, a swipe). Links in the
 * menu replace that step with their page instead (NavGroup with replace), so Back still works.
 */
function Drawer({ open, onClose, children }) {
    const { user } = useAuth();
    const [asking, setAsking] = useState(false);
    const [drag, setDrag] = useState(0);
    const startX = useRef(null);
    // The page behind stays still while the menu is open.
    useEffect(() => {
        if (!open)
            return;
        const before = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => { document.body.style.overflow = before; };
    }, [open]);
    useEffect(() => {
        if (!open)
            return;
        const onKey = (event) => { if (event.key === "Escape") onClose(); };
        document.addEventListener("keydown", onKey);
        return () => { document.removeEventListener("keydown", onKey); };
    }, [open, onClose]);
    if (!user)
        return null;
    const onTouchStart = (event) => { startX.current = event.touches[0]?.clientX ?? null; };
    const onTouchMove = (event) => {
        if (startX.current === null)
            return;
        setDrag(Math.min(0, (event.touches[0]?.clientX ?? startX.current) - startX.current));
    };
    const onTouchEnd = () => {
        if (drag < -70)
            onClose();
        startX.current = null;
        setDrag(0);
    };
    const row = "mx-3 flex h-11 items-center gap-3.5 rounded-lg px-3.5 text-[15px] font-medium text-white/75 active:bg-white/[0.08]";
    return (<div className={`fixed inset-0 z-40 md:hidden ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <div onClick={onClose} className={`absolute inset-0 bg-[var(--scrim)] transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}/>
      <aside role="dialog" aria-modal="true" aria-label="Menu" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} style={drag ? { transform: `translateX(${String(drag)}px)`, transition: "none" } : undefined} className={`nav-surface absolute inset-y-0 left-0 flex w-[84%] max-w-[320px] select-none flex-col transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${open ? "translate-x-0 shadow-[8px_0_32px_rgb(6_15_34/0.35)]" : "-translate-x-full shadow-none"}`}>
        <div className="border-b border-white/[0.08] px-6 pb-5 pt-6 text-white">
          <Logo onDark/>
          <div className="mt-5 flex items-center gap-3">
            <Avatar name={user.full_name} size={44} onDark/>
            <span className="min-w-0">
              <span className="block truncate font-display text-[15px] font-semibold">{user.full_name}</span>
              <span className="block truncate text-[13px] text-white/60">{user.email}</span>
            </span>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        <div className="border-t border-white/[0.08] py-3">
          <p className="mx-6 mb-2 text-[12px] font-semibold text-white/45">Appearance</p>
          <ThemeSwitch onDark className="mx-3 mb-2"/>
          <button type="button" onClick={() => { setAsking(true); }} className={`${row} w-[calc(100%-1.5rem)]`}>
            <LogoutIcon width={19} height={19} className="text-white/60"/>
            Sign out
          </button>
        </div>
        <div style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }} className="flex items-center gap-3 border-t border-white/[0.08] px-6 pt-4">
          <img src="/celeris-logo-white.png" alt="Celeris Venture Systems" width={52} height={20} className="h-5 w-auto opacity-80"/>
          <span aria-hidden="true" className="h-4 w-px bg-white/15"/>
          <span className="font-display text-[13px] font-semibold text-white/60">Velocity is Value.</span>
        </div>
      </aside>
      {asking ? <SignOutDialog onClose={() => { setAsking(false); }}/> : null}
    </div>);
}

/**
 * The phone's bottom tab bar: always five slots, so adding a bill sits exactly in the middle.
 * Employees: Home, Bills, Add, Alerts, Account. Founders: Home, Approvals, Add, Bills, Account.
 */
function BottomTabs({ pathname, isAdmin, waiting }) {
    const onBill = /^\/expenses\/\d+/.test(pathname);
    const unread = useApi(isAdmin ? null : "/notifications").data?.unread ?? 0;
    const tabs = [
        { href: "/", label: "Home", icon: HomeIcon, active: pathname === "/" },
        isAdmin
            ? { href: "/admin", label: "Approvals", icon: InboxIcon, active: pathname === "/admin" || onBill, count: waiting }
            : { href: "/bills", label: "Bills", icon: ReceiptIcon, active: pathname === "/bills" || onBill },
        { href: "/expenses/new", label: "Add", icon: PlusIcon, active: pathname === "/expenses/new", main: true },
        isAdmin
            ? { href: "/bills", label: "Bills", icon: ReceiptIcon, active: pathname === "/bills" }
            : { href: "/alerts", label: "Alerts", icon: BellIcon, active: pathname === "/alerts", count: unread },
        { href: "/account", label: "Account", icon: UserIcon, active: pathname === "/account" },
    ].filter(Boolean);
    // Padding follows the phone's own safe areas: rounded corners, the home bar and side notches.
    return (<nav aria-label="Tabs" style={{ paddingLeft: "max(6px, env(safe-area-inset-left))", paddingRight: "max(6px, env(safe-area-inset-right))", paddingBottom: "env(safe-area-inset-bottom)" }} className="fixed inset-x-0 bottom-0 z-30 grid select-none grid-cols-5 border-t border-line bg-surface/95 shadow-[0_-4px_16px_rgb(22_25_31/0.06)] backdrop-blur md:hidden">
      {tabs.map((tab) => {
            const Icon = tab.icon;
            if (tab.main)
                return (<Link key={tab.href} to={tab.href} aria-label="Add a bill" aria-current={tab.active ? "page" : undefined} className="flex h-16 min-w-0 items-center justify-center">
              <span className="btn-primary flex size-[46px] items-center justify-center rounded-full shadow-[0_4px_12px_-4px_rgb(17_18_22/0.5)] transition-transform active:scale-95">
                <Icon width={24} height={24}/>
              </span>
            </Link>);
            return (<Link key={tab.href} to={tab.href} aria-current={tab.active ? "page" : undefined} className={`relative flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${tab.active ? "text-brand-blue" : "text-muted"}`}>
            <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-[background-color,transform] duration-200 active:scale-90 ${tab.active ? "bg-accent-soft" : ""}`}>
              <Icon width={21} height={21}/>
            </span>
            <span className="max-w-full truncate px-0.5">{tab.label}</span>
            {tab.count ? (<span className="absolute right-[calc(50%-24px)] top-1.5 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] font-semibold leading-[18px] text-white tabular">
                {tab.count}
              </span>) : null}
          </Link>);
        })}
    </nav>);
}
