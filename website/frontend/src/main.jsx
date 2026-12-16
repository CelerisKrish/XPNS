import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Outlet, Route, Routes } from "react-router";
import { AppShell } from "@/components/app-shell";
import { AuthProvider } from "@/components/auth";
import { ToastProvider } from "@/components/ui/toast";
import AccountPage from "@/pages/account";
import AlertsPage from "@/pages/alerts";
import GuidePage from "@/pages/guide";
import ApprovalsPage from "@/pages/approvals";
import DevicePage from "@/pages/device";
import BillsPage from "@/pages/bills";
import ExpensePage from "@/pages/expense-detail";
import InsightsPage from "@/pages/insights";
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
function WithAuth() {
    return (<AuthProvider>
      <Outlet />
    </AuthProvider>);
}
const root = document.getElementById("root");
if (!root)
    throw new Error("#root is missing");
createRoot(root).render(<StrictMode>
    <BrowserRouter>
      <ToastProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />}/>
        <Route element={<WithAuth />}>
        <Route path="welcome" element={<WelcomePage />}/>
        <Route path="device" element={<DevicePage />}/>
        <Route element={<SignedIn />}>
          <Route index element={<MyExpensesPage />}/>
          <Route path="bills" element={<BillsPage />}/>
          <Route path="expenses/new" element={<NewExpensePage />}/>
          <Route path="expenses/:id" element={<ExpensePage />}/>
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
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>);
