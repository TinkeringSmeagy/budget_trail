import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Users, Send, ShieldAlert, Clipboard, Check } from 'lucide-react';

export const CollaborationView = () => {
  const { activeBudget, activeBudgetId, currentUser, addToast } = useApp();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('write');
  const [copiedLink, setCopiedLink] = useState(false);

  const handleSendInvite = (e) => {
    e.preventDefault();
    if (!inviteEmail) return;
    addToast(`Invitation sent to ${inviteEmail} (Simulated)`, "success");
    setInviteEmail('');
  };

  const getInviteLink = () => {
    const budgetId = activeBudget ? activeBudget.id : activeBudgetId;
    return `https://budget-trail.web.app/invite?budget=${encodeURIComponent(budgetId)}&role=${encodeURIComponent(inviteRole)}`;
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(getInviteLink());
    setCopiedLink(true);
    addToast("Invitation URL copied to clipboard", "info");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Sharing & Access Controls</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Grant read-only or read-write access to spouses, co-owners, or financial professionals.
        </p>
      </div>

      <div className="dashboard-grid">
        {/* Invite Form */}
        <div className="glass-card col-6">
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem' }}>Invite Collaborator</h3>
          <form onSubmit={handleSendInvite} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input 
                type="email" 
                className="form-input" 
                placeholder="spouse@domain.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Permissions Role</label>
              <select 
                className="form-select" 
                value={inviteRole} 
                onChange={(e) => setInviteRole(e.target.value)}
              >
                <option value="write">Read & Write (Full edit rights)</option>
                <option value="read">Read Only (Spouse review / view only)</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: 'fit-content' }}>
              <Send size={16} />
              <span>Send Invitation</span>
            </button>
          </form>

          <div style={{ marginTop: '2rem', borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem' }}>
            <label className="form-label" style={{ display: 'block', marginBottom: '0.5rem' }}>
              Direct Share Link (Scoped to Budget ID: {activeBudgetId})
            </label>
            <div className="flex gap-2 w-full">
              <input 
                type="text" 
                className="form-input" 
                value={getInviteLink()} 
                readOnly
                style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.2)', fontSize: '0.8rem' }}
              />
              <button className="btn btn-secondary" onClick={handleCopyLink} type="button" aria-label="Copy share link">
                {copiedLink ? <Check size={16} className="text-success" /> : <Clipboard size={16} />}
              </button>
            </div>
          </div>
        </div>

        {/* Access controls detail / security logs */}
        <div className="glass-card col-6 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <Users size={22} className="text-primary-color" />
              <span>Active Collaborators</span>
            </h3>
            
            <div className="flex flex-col gap-2" style={{ margin: '1rem 0' }}>
              <div className="flex justify-between align-center" style={{ padding: '0.75rem', backgroundColor: 'rgba(255,255,255,0.01)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                <div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block' }}>
                    {currentUser?.displayName || 'Owner Account'} (Owner)
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{currentUser?.email || 'alpha@budgettrail.com'}</span>
                </div>
                <span className="badge badge-success">Full Access</span>
              </div>

              <div className="flex justify-between align-center" style={{ padding: '0.75rem', backgroundColor: 'rgba(255,255,255,0.01)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                <div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block' }}>Spouse Partner</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>spouse@domain.com</span>
                </div>
                <span className="badge badge-success">Write Access</span>
              </div>
            </div>
          </div>

          <div style={{ 
            backgroundColor: 'rgba(16, 185, 129, 0.03)', 
            border: '1px solid rgba(16, 185, 129, 0.15)',
            padding: '1rem', 
            borderRadius: '8px', 
            display: 'flex', 
            alignItems: 'flex-start', 
            gap: '0.75rem' 
          }}>
            <ShieldAlert className="text-accent" size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', color: 'var(--accent)', marginBottom: '0.25rem' }}>
                Row-Level Firestore Rules Enforced
              </span>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                This budget vault is isolated by <strong>Firestore Security Rules</strong> enforcing owner UID matching and verified collaborator roles. Zero unauthorized cross-tenant data leaks occur.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
