import React from 'react';
import { useApp } from '../context/AppContext';
import { 
  LayoutDashboard, 
  TrendingUp, 
  PieChart, 
  Receipt, 
  PiggyBank, 
  Users, 
  Compass, 
  LogOut,
  Settings
} from 'lucide-react';

export const Sidebar = ({ activeTab, setActiveTab }) => {
  const { currentUser, logout, isMock } = useApp();

  const menuItems = [
    { id: 'dashboard', label: 'Money Overview', mobileLabel: 'Overview', icon: LayoutDashboard },
    { id: 'income', label: 'Money Coming In', mobileLabel: 'Income', icon: TrendingUp },
    { id: 'budget', label: 'Monthly Budget', mobileLabel: 'Budget', icon: PieChart },
    { id: 'expenses', label: 'Transactions & Receipts', mobileLabel: 'Activity', icon: Receipt },
    { id: 'savings', label: 'Savings & Reserves', mobileLabel: 'Savings', icon: PiggyBank },
    { id: 'collaboration', label: 'Share Budget', mobileLabel: 'Share', icon: Users },
    { id: 'settings', label: 'Settings & Accessibility', mobileLabel: 'Settings', icon: Settings }
  ];

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand-logo">
            <Compass size={28} strokeWidth={2.5} />
          </div>
          <span className="brand-name">Budget Trail</span>
        </div>

        <nav style={{ flex: 1 }}>
          <ul className="sidebar-menu">
            {menuItems.map((item) => {
              const Icon = item.icon;
              return (
                <li 
                  key={item.id} 
                  className={`menu-item ${activeTab === item.id ? 'active' : ''}`}
                >
                  <button onClick={() => setActiveTab(item.id)}>
                    <Icon size={20} />
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="sidebar-footer">
          {currentUser && (
            <div className="user-profile">
              <div className="avatar">
                {currentUser.displayName ? currentUser.displayName[0].toUpperCase() : 'U'}
              </div>
              <div className="user-info">
                <span className="username">{currentUser.displayName || 'Member Vault'}</span>
                <span className="user-email">{currentUser.email}</span>
              </div>
            </div>
          )}
          
          <button 
            className="btn btn-outline" 
            onClick={logout}
            style={{ width: '100%', justifyContent: 'flex-start', border: 'none', padding: '0.5rem' }}
          >
            <LogOut size={16} />
            <span style={{ marginLeft: '0.5rem' }}>Log Out</span>
          </button>

          {isMock && (
            <div style={{ 
              fontSize: '0.65rem', 
              color: 'var(--warning)', 
              textAlign: 'center', 
              marginTop: '0.25rem',
              backgroundColor: 'rgba(245, 158, 11, 0.05)',
              padding: '4px',
              borderRadius: '4px',
              border: '1px solid rgba(245, 158, 11, 0.15)'
            }}>
              Offline Private Mode
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="mobile-nav">
        {menuItems.map((item) => {
          const Icon = item.icon;
          return (
            <button 
              key={item.id} 
              className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <Icon size={20} />
              <span style={{ fontSize: '0.68rem', fontWeight: 600 }}>{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
