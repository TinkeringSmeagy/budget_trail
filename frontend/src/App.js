import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { PreferencesProvider } from "@/context/PreferencesContext";
import { Toaster } from "@/components/ui/sonner";
import { useEffect } from "react";
import { installTelemetry } from "@/lib/telemetry";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import Landing from "@/pages/Landing";
import Terms from "@/pages/Terms";
import Privacy from "@/pages/Privacy";
import AuthCallback from "@/pages/AuthCallback";
import Dashboard from "@/pages/Dashboard";
import Ledger from "@/pages/Ledger";
import UploadPage from "@/pages/Upload";
import Rules from "@/pages/Rules";
import Contacts from "@/pages/Contacts";
import Reports from "@/pages/Reports";
import Spending from "@/pages/Spending";
import Shares from "@/pages/Shares";
import PublicShare from "@/pages/PublicShare";
import Settings from "@/pages/Settings";
import Billing from "@/pages/Billing";
import Labels from "@/pages/Labels";
import Budgets from "@/pages/Budgets";
import Recurring from "@/pages/Recurring";
import Insights from "@/pages/Insights";
import Layout from "@/components/Layout";

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center overline">Loading…</div>;
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function AppRouter() {
  const location = useLocation();
  // Synchronous detection: process OAuth callback BEFORE other routes
  if (location.hash?.includes("session_id=")) {
    return <AuthCallback />;
  }
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/share/:token" element={<PublicShare />} />
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/ledger" element={<Ledger />} />
        <Route path="/spending" element={<Spending />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/labels" element={<Labels />} />
        <Route path="/budgets" element={<Budgets />} />
        <Route path="/recurring" element={<Recurring />} />
        <Route path="/insights" element={<Insights />} />
        <Route path="/rules" element={<Rules />} />
        <Route path="/contacts" element={<Contacts />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/shares" element={<Shares />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/billing" element={<Billing />} />
      </Route>
      <Route path="/" element={<Landing />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function App() {
  useEffect(() => { installTelemetry(); }, []);
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          <PreferencesProvider>
            <AppRouter />
            <Toaster position="top-right" />
          </PreferencesProvider>
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
