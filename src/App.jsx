import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { ToastContainer } from './components/Toast';
import { DashboardView } from './components/DashboardView';
import { IncomeView } from './components/IncomeView';
import { BudgetView } from './components/BudgetView';
import { ExpensesView } from './components/ExpensesView';
import { SavingsView } from './components/SavingsView';
import { CollaborationView } from './components/CollaborationView';
import { SettingsView } from './components/SettingsView';
import { Compass, Lock, EyeOff } from 'lucide-react';
import './App.css';

const AppContent = () => {
  const { currentUser, loading, login, isMock } = useApp();
  const [activeTab, setActiveTab] = useState('dashboard');
  
  // Auth Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    setAuthLoading(true);
    try {
      await login(email, password);
    } catch (err) {
      console.error(err);
    } finally {
      setAuthLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        backgroundColor: 'var(--bg-primary)',
        color: 'var(--text-secondary)',
        fontFamily: 'var(--font-heading)'
      }}>
        <div style={{ textAlign: 'center' }}>
          <Compass className="text-primary-color spin" size={48} style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.2rem', fontWeight: 500 }}>Loading Budget Trail Vault...</h2>
        </div>
      </div>
    );
  }

  // ---------------- GATE SCREEN / AUTH OVERLAY ----------------
  if (!currentUser) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        backgroundColor: 'var(--bg-primary)',
        padding: '1.5rem'
      }}>
        <div className="glass-card" style={{ maxWidth: '440px', width: '100%', padding: '2.5rem 2rem' }}>
          <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
            <div style={{
              display: 'inline-flex',
              padding: '0.75rem',
              borderRadius: '12px',
              backgroundColor: 'var(--primary-glow)',
              color: 'var(--primary)',
              marginBottom: '1rem'
            }}>
              <Compass size={32} />
            </div>
            <h1 style={{ fontSize: '1.75rem', margin: 0, fontFamily: 'var(--font-heading)' }}>
              Budget Trail
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.5rem' }}>
              Follow Your Path to Financial Independence
            </p>
          </div>

          {/* Secure Privacy Banner */}
          <div style={{
            backgroundColor: 'rgba(16, 185, 129, 0.03)',
            border: '1px solid rgba(16, 185, 129, 0.12)',
            borderRadius: '8px',
            padding: '0.75rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem'
          }}>
            <EyeOff size={16} className="text-accent" style={{ marginTop: '2px', flexShrink: 0 }} />
            <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
              <strong>Zero-PII Storage</strong>: Data is stored securely on-device (IndexedDB/Local). No financial records leave this device without user-initiated partner sync.
            </span>
          </div>

          <form onSubmit={handleLoginSubmit}>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                type="email"
                className="form-input"
                placeholder="alpha-tester@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: '1.5rem' }}>
              <label className="form-label">Access Passcode</label>
              <input
                type="password"
                className="form-input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary w-full"
              disabled={authLoading}
              style={{ padding: '0.85rem' }}
            >
              <Lock size={16} />
              <span>{isMock ? "Initialize Local Vault" : "Authenticate & Sync"}</span>
            </button>
          </form>

          {isMock && (
            <div style={{
              marginTop: '1.5rem',
              textAlign: 'center',
              fontSize: '0.72rem',
              color: 'var(--warning)',
              backgroundColor: 'rgba(245, 158, 11, 0.05)',
              padding: '6px',
              borderRadius: '4px',
              border: '1px solid rgba(245, 158, 11, 0.15)'
            }}>
              Offline Private Mode: Enter any email/passcode to boot.
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------- MAIN APP SYSTEM ----------------
  return (
    <div className="app-container">
      {/* Navigation drawer */}
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      
      {/* Primary Workspace */}
      <main className="main-content">
        {activeTab === 'dashboard' && <DashboardView />}
        {activeTab === 'income' && <IncomeView />}
        {activeTab === 'budget' && <BudgetView />}
        {activeTab === 'expenses' && <ExpensesView />}
        {activeTab === 'savings' && <SavingsView />}
        {activeTab === 'collaboration' && <CollaborationView />}
        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* Global Messaging Toasts */}
      <ToastContainer />
    </div>
  );
};

const App = () => {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
};

export default App;
