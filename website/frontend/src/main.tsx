import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Outlet, Route, Routes } from "react-router";

import { AppShell } from "@/components/app-shell";
import { AuthProvider } from "@/components/auth";
import { ToastProvider } from "@/components/ui/toast";
import AccountPage from "@/pages/account";
import ApprovalsPage from "@/pages/approvals";
import DownloadsPage from "@/pages/downloads";
import ExpensePage from "@/pages/expense-detail";
import LoginPage from "@/pages/login";
import MyExpensesPage from "@/pages/my-expenses";
import NewExpensePage from "@/pages/new-expense";
import NotFoundPage from "@/pages/not-found";
import PeoplePage from "@/pages/people";
import TripPage from "@/pages/trip-detail";
import TripsPage from "@/pages/trips";
import WelcomePage from "@/pages/welcome";

import "./index.css";

function SignedIn() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function WithAuth() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing");

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<WithAuth />}>
        <Route path="welcome" element={<WelcomePage />} />
        <Route element={<SignedIn />}>
          <Route index element={<MyExpensesPage />} />
          <Route path="expenses/new" element={<NewExpensePage />} />
          <Route path="expenses/:id" element={<ExpensePage />} />
          <Route path="trips" element={<TripsPage />} />
          <Route path="trips/:id" element={<TripPage />} />
          <Route path="downloads" element={<DownloadsPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="admin" element={<ApprovalsPage />} />
          <Route path="admin/people" element={<PeoplePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        </Route>
      </Routes>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
