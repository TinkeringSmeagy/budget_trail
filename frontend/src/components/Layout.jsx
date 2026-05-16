import { useNavigate, useLocation, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { ChartLineUp, Receipt, UploadSimple, SignOut, Vault, Funnel, Crown, AddressBook } from "@phosphor-icons/react";

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen flex" data-testid="app-layout">
      {/* Sidebar */}
      <aside className="w-56 bg-[var(--surface)] border-r border-[var(--border)] flex flex-col">
        <div className="px-5 py-6 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <Vault size={22} weight="duotone" className="text-[var(--primary)]" />
            <div className="font-display font-bold text-lg tracking-tight">Smeagy Ledger</div>
          </div>
          <div className="overline mt-1">Household Books</div>
        </div>

        <nav className="flex-1 py-2">
          <NavLink to="/dashboard" className={({isActive}) => `nav-item ${isActive ? "active" : ""}`} data-testid="nav-dashboard">
            <ChartLineUp size={16} weight="bold" /> Dashboard
          </NavLink>
          <NavLink to="/ledger" className={({isActive}) => `nav-item ${isActive ? "active" : ""}`} data-testid="nav-ledger">
            <Receipt size={16} weight="bold" /> Ledger
          </NavLink>
          <NavLink to="/upload" className={({isActive}) => `nav-item ${isActive ? "active" : ""}`} data-testid="nav-upload">
            <UploadSimple size={16} weight="bold" /> Import CSV
          </NavLink>
          <NavLink to="/rules" className={({isActive}) => `nav-item ${isActive ? "active" : ""}`} data-testid="nav-rules">
            <Funnel size={16} weight="bold" /> Rules
          </NavLink>
          <NavLink to="/contacts" className={({isActive}) => `nav-item ${isActive ? "active" : ""}`} data-testid="nav-contacts">
            <AddressBook size={16} weight="bold" /> Contacts
          </NavLink>
          <NavLink to="/billing" className={({isActive}) => `nav-item ${isActive ? "active" : ""}`} data-testid="nav-billing">
            <Crown size={16} weight="bold" /> Billing
          </NavLink>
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
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
