import { useNavigate, useLocation, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import {
  ChartLineUp, Receipt, UploadSimple, SignOut, Vault, Funnel, Crown,
  AddressBook, CalendarBlank, List, X, ChartPie, ShareNetwork, Gear, Tag, Target, Repeat, Lightbulb,
} from "@phosphor-icons/react";
import { useState, useEffect } from "react";
import OnboardingTour, { useOnboardingTour } from "@/components/OnboardingTour";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: ChartLineUp, testid: "nav-dashboard" },
  { to: "/insights",  label: "Insights",  icon: Lightbulb,   testid: "nav-insights" },
  { to: "/ledger",    label: "Ledger",    icon: Receipt,     testid: "nav-ledger" },
  { to: "/spending",  label: "Spending",  icon: ChartPie,    testid: "nav-spending" },
  { to: "/budgets",   label: "Budgets",   icon: Target,      testid: "nav-budgets" },
  { to: "/recurring", label: "Recurring", icon: Repeat,      testid: "nav-recurring" },
  { to: "/upload",    label: "Import CSV", icon: UploadSimple, testid: "nav-upload" },
  { to: "/labels",    label: "Labels",    icon: Tag,         testid: "nav-labels" },
  { to: "/rules",     label: "Rules",     icon: Funnel,      testid: "nav-rules" },
  { to: "/contacts",  label: "Contacts",  icon: AddressBook, testid: "nav-contacts" },
  { to: "/reports",   label: "Reports",   icon: CalendarBlank, testid: "nav-reports" },
  { to: "/shares",    label: "Sharing",   icon: ShareNetwork, testid: "nav-shares" },
  { to: "/settings",  label: "Settings",  icon: Gear,        testid: "nav-settings" },
  { to: "/billing",   label: "Billing",   icon: Crown,       testid: "nav-billing" },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const tour = useOnboardingTour();

  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const SidebarContent = (
    <>
      <div className="px-5 py-6 border-b border-[var(--border)] flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Vault size={22} weight="duotone" className="text-[var(--primary)]" />
            <div className="font-display font-bold text-lg tracking-tight">Smeagy Ledger</div>
          </div>
          <div className="overline mt-1">Household Books</div>
        </div>
        <button onClick={() => setMobileOpen(false)} className="md:hidden" data-testid="close-sidebar">
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 py-2 overflow-y-auto">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            data-testid={n.testid}
          >
            <n.icon size={16} weight="bold" /> {n.label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-[var(--border)] p-4">
        <div className="text-xs text-[var(--text-secondary)] truncate" data-testid="user-email">{user?.email}</div>
        <button
          onClick={handleLogout}
          data-testid="logout-button"
          className="mt-2 w-full flex items-center justify-center gap-2 text-xs font-medium py-2 border border-[var(--border)] hover:bg-[var(--surface-hover)]"
        >
          <SignOut size={14} /> Sign out
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex" data-testid="app-layout">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-56 bg-[var(--surface)] border-r border-[var(--border)] flex-col">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex" data-testid="mobile-drawer">
          <div className="w-64 bg-[var(--surface)] border-r border-[var(--border)] flex flex-col">
            {SidebarContent}
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main */}
      <main className="flex-1 overflow-auto min-w-0">
        {/* Mobile top bar */}
        <div className="md:hidden flex items-center gap-3 px-4 py-3 border-b border-[var(--border)] bg-[var(--surface)] sticky top-0 z-10">
          <button onClick={() => setMobileOpen(true)} data-testid="open-sidebar" aria-label="Open menu">
            <List size={22} />
          </button>
          <div className="flex items-center gap-2">
            <Vault size={18} weight="duotone" className="text-[var(--primary)]" />
            <span className="font-display font-bold tracking-tight">Smeagy</span>
          </div>
        </div>
        <Outlet />
      </main>
      <OnboardingTour open={tour.open} onClose={tour.close} />
    </div>
  );
}
