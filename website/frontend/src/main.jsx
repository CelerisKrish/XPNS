import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { watchSystemTheme } from "@/lib/theme";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from "react-router";
import { AppShell } from "@/components/app-shell";
import { AuthProvider } from "@/components/auth";
import { ErrorBoundary } from "@/components/error-boundary";
import { ToastProvider } from "@/components/ui/toast";
import AccountPage from "@/pages/account";
import AlertsPage from "@/pages/alerts";
import GuidePage from "@/pages/guide";
import ApprovalsPage from "@/pages/approvals";
import DevicePage from "@/pages/device";
import BillsPage from "@/pages/bills";
import ExpensePage from "@/pages/expense-detail";
import InsightsPage from "@/pages/insights";
import { PrivacyPage, TermsPage } from "@/pages/legal";
import LoginPage from "@/pages/login";
import MyExpensesPage from "@/pages/my-expenses";
import NewExpensePage from "@/pages/new-expense";
import NotFoundPage from "@/pages/not-found";
import PeoplePage from "@/pages/people";
import WelcomePage from "@/pages/welcome";
import "./index.css";
function SignedIn() {
    return (<AppShell>
      <Outlet />
    </AppShell>);
}
/** An old or everyday address for a screen: go there, keeping any filters in the link. */
function Moved({ to }) {
    const { search } = useLocation();
    return <Navigate to={`${to}${search}`} replace/>;
}
/** A bill's address must be a number; anything else is not a bill. */
function BillRoute() {
    const { id } = useParams();
    return /^\d+$/.test(id ?? "") ? <ExpensePage /> : <NotFoundPage />;
}
/** Addresses people type or remember, mapped to the screen they mean. */
const MOVED = [
    ["home", "/"], ["dashboard", "/"], ["expenses", "/bills"], ["my-bills", "/bills"], ["new", "/expenses/new"],
    ["add", "/expenses/new"], ["approvals", "/admin"], ["admin/approvals", "/admin"], ["insights", "/admin/insights"],
    ["people", "/admin/people"], ["team", "/admin/people"], ["notifications", "/alerts"], ["settings", "/account"],
    ["profile", "/account"], ["help", "/guide"], ["how-it-works", "/guide"], ["tutorial", "/guide"],
    ["terms-and-conditions", "/terms"], ["tos", "/terms"], ["privacy-policy", "/privacy"], ["signin", "/login"],
    ["sign-in", "/login"],
];
function WithAuth() {
    return (<AuthProvider>
      <Outlet />
    </AuthProvider>);
}
const root = document.getElementById("root");
if (!root)
    throw new Error("#root is missing");
watchSystemTheme();
createRoot(root).render(<StrictMode>
    <BrowserRouter>
      <ToastProvider>
      <ErrorBoundary>
      <Routes>
        <Route path="/login" element={<LoginPage />}/>
        <Route path="/terms" element={<TermsPage />}/>
        <Route path="/privacy" element={<PrivacyPage />}/>
        {MOVED.map(([from, to]) => <Route key={from} path={from} element={<Moved to={to}/>}/>)}
        <Route element={<WithAuth />}>
        <Route path="welcome" element={<WelcomePage />}/>
        <Route path="device" element={<DevicePage />}/>
        <Route element={<SignedIn />}>
          <Route index element={<MyExpensesPage />}/>
          <Route path="bills" element={<BillsPage />}/>
          <Route path="expenses/new" element={<NewExpensePage />}/>
          <Route path="expenses/:id" element={<BillRoute />}/>
          <Route path="account" element={<AccountPage />}/>
          <Route path="alerts" element={<AlertsPage />}/>
          <Route path="guide" element={<GuidePage />}/>
          <Route path="admin" element={<ApprovalsPage />}/>
          <Route path="admin/insights" element={<InsightsPage />}/>
          <Route path="admin/people" element={<PeoplePage />}/>
          <Route path="*" element={<NotFoundPage />}/>
        </Route>
        </Route>
      </Routes>
      </ErrorBoundary>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>);
