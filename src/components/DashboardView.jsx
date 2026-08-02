import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ProgressRing } from './ProgressRing';
import { Modal } from './Modal';
import { 
  DollarSign, 
  CreditCard, 
  Wallet, 
  Calendar,
  AlertTriangle,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Sliders,
  CheckCircle,
  Clock,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react';

export const DashboardView = () => {
  const { 
    getSafeToSpend, 
    getAccountBalances, 
    buckets,
    getBucketSpend,
    selectedMonth,
    setSelectedMonth,
    startingBalances,
    updateStartingBalances,
    getNormalizedMonthlyIncome
  } = useApp();

  const { safeToSpend, totalCash, upcomingObligations, nextPayday } = getSafeToSpend();
  const { checking, creditCard, cash, savings } = getAccountBalances();
  const spendMap = getBucketSpend();
  const monthlyIncome = getNormalizedMonthlyIncome();

  // Initial balance modal state
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [initChecking, setInitChecking] = useState(startingBalances.checking);
  const [initCreditCard, setInitCreditCard] = useState(startingBalances.creditCard);
  const [initCash, setInitCash] = useState(startingBalances.cash);
  const [initSavings, setInitSavings] = useState(startingBalances.savings);

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  const getPercentageSafe = () => {
    if (totalCash <= 0) return 0;
    return Math.max(0, Math.min(100, (safeToSpend / totalCash) * 100));
  };

  const handlePrevMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const date = new Date(y, m - 2, 1);
    setSelectedMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const date = new Date(y, m, 1);
    setSelectedMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  };

  const getMonthLabel = (yearMonthStr) => {
    const [y, m] = yearMonthStr.split('-').map(Number);
    const date = new Date(y, m - 1, 1);
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  const handleSaveInitialBalances = (e) => {
    e.preventDefault();
    updateStartingBalances({
      checking: Number(initChecking),
      creditCard: Number(initCreditCard),
      cash: Number(initCash),
      savings: Number(initSavings)
    });
    setIsBalanceModalOpen(false);
  };

  // Critical upcoming bills due in selected month
  const upcomingBills = buckets.filter(b => {
    const isObligation = b.itemType === 'standalone_bill' || 
                         b.category === 'Loans' || 
                         b.category === 'Credit Cards' ||
                         b.name.toLowerCase().includes('rent') || 
                         b.name.toLowerCase().includes('mortgage') || 
                         b.name.toLowerCase().includes('utilities');
    const spent = spendMap[b.id] || 0;
    return isObligation && b.budgetedAmount > spent;
  });

  return (
    <div className="flex flex-col gap-4">
      {/* Header & Month Control Bar */}
      <div className="flex justify-between align-center" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>My Money Overview</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Quick summary of your available cash, upcoming bills, and financial cushion.
          </p>
        </div>

        <div className="flex align-center gap-2">
          <div className="flex align-center glass-card" style={{ padding: '0.35rem 0.75rem', gap: '0.75rem' }}>
            <button 
              className="btn btn-outline" 
              onClick={handlePrevMonth}
              style={{ padding: '0.25rem', border: 'none' }}
              aria-label="Previous month"
            >
              <ChevronLeft size={18} />
            </button>

            <span style={{ fontWeight: 600, fontSize: '0.9rem', minWidth: '130px', textAlign: 'center' }}>
              {getMonthLabel(selectedMonth)}
            </span>

            <button 
              className="btn btn-outline" 
              onClick={handleNextMonth}
              style={{ padding: '0.25rem', border: 'none' }}
              aria-label="Next month"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <button 
            className="btn btn-secondary" 
            onClick={() => {
              setInitChecking(startingBalances.checking);
              setInitCreditCard(startingBalances.creditCard);
              setInitCash(startingBalances.cash);
              setInitSavings(startingBalances.savings);
              setIsBalanceModalOpen(true);
            }}
          >
            <Sliders size={16} />
            <span>Set Starting Balances</span>
          </button>
        </div>
      </div>

      {/* QuickBooks Style Quick Metrics Summary Bar */}
      <div className="metrics-bar">
        <div className="metric-card">
          <div className="flex justify-between align-center">
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
              Total Cash Available
            </span>
            <ArrowUpRight size={18} className="text-accent" />
          </div>
          <span style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: '0.5rem', color: 'var(--text-primary)' }}>
            {formatCurrency(totalCash)}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            Checking + Cash on hand
          </span>
        </div>

        <div className="metric-card">
          <div className="flex justify-between align-center">
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
              Upcoming Bills Due
            </span>
            <ArrowDownRight size={18} className="text-danger" />
          </div>
          <span style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: '0.5rem', color: 'var(--danger)' }}>
            {formatCurrency(upcomingObligations)}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            Fixed bills due before payday
          </span>
        </div>

        <div className="metric-card">
          <div className="flex justify-between align-center">
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
              Safe to Spend
            </span>
            <DollarSign size={18} className="text-primary-color" />
          </div>
          <span style={{ 
            fontSize: '1.6rem', 
            fontWeight: 700, 
            marginTop: '0.5rem', 
            color: safeToSpend < 0 ? 'var(--danger)' : 'var(--accent)' 
          }}>
            {formatCurrency(safeToSpend)}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            Cash minus upcoming bills
          </span>
        </div>

        <div className="metric-card">
          <div className="flex justify-between align-center">
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
              Next Payday
            </span>
            <Calendar size={18} className="text-primary-color" />
          </div>
          <span style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '0.5rem' }}>
            {nextPayday ? new Date(nextPayday).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Not set'}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            Expected income inflow
          </span>
        </div>
      </div>

      <div className="dashboard-grid">
        {/* Safe to Spend Visual Progress Ring */}
        <div className="glass-card col-4 flex flex-col align-center justify-between" style={{ padding: '2rem' }}>
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', width: '100%', textAlign: 'left' }}>
            Available Spending Gauge
          </h3>
          
          <ProgressRing
            value={safeToSpend}
            max={totalCash > 0 ? totalCash : 100}
            size={190}
            strokeWidth={14}
            colorType={getPercentageSafe() < 30 ? 'danger' : getPercentageSafe() < 60 ? 'warning' : 'accent'}
            label="Safe Cash"
            centerValue={formatCurrency(safeToSpend)}
          />

          <div style={{ marginTop: '1.5rem', width: '100%', textAlign: 'center' }}>
            <span className="badge badge-success" style={{ display: 'inline-flex', gap: '0.35rem' }}>
              <CheckCircle size={14} />
              <span>{Math.round(getPercentageSafe())}% Cash Free to Spend</span>
            </span>
          </div>
        </div>

        {/* Visual Cash vs Bills Comparative Breakdown */}
        <div className="glass-card col-8 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem' }}>
              Cash vs. Bills Visual Breakdown ({getMonthLabel(selectedMonth)})
            </h3>
            
            {/* Visual comparative bar */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div className="flex justify-between" style={{ fontSize: '0.85rem', marginBottom: '0.5rem', fontWeight: 600 }}>
                <span>Available Cash ({formatCurrency(totalCash)})</span>
                <span style={{ color: 'var(--danger)' }}>Upcoming Bills ({formatCurrency(upcomingObligations)})</span>
              </div>

              <div style={{ 
                height: '16px', 
                borderRadius: '8px', 
                backgroundColor: 'var(--bg-tertiary)', 
                overflow: 'hidden',
                display: 'flex',
                border: '1px solid var(--border-color)'
              }}>
                <div style={{ 
                  width: `${totalCash > 0 ? Math.min(100, (upcomingObligations / totalCash) * 100) : 0}%`, 
                  backgroundColor: 'var(--danger)',
                  transition: 'width 0.4s ease'
                }} />
                <div style={{ 
                  width: `${totalCash > 0 ? Math.max(0, 100 - ((upcomingObligations / totalCash) * 100)) : 100}%`, 
                  backgroundColor: 'var(--accent)',
                  transition: 'width 0.4s ease'
                }} />
              </div>

              <div className="flex justify-between" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
                <span className="flex align-center gap-1">
                  <span style={{ display: 'inline-block', width: '10px', height: '10px', backgroundColor: 'var(--danger)', borderRadius: '2px' }} />
                  Reserved for Bills ({Math.round(totalCash > 0 ? (upcomingObligations / totalCash) * 100 : 0)}%)
                </span>
                <span className="flex align-center gap-1">
                  <span style={{ display: 'inline-block', width: '10px', height: '10px', backgroundColor: 'var(--accent)', borderRadius: '2px' }} />
                  Safe Buffer ({Math.round(getPercentageSafe())}%)
                </span>
              </div>
            </div>

            {/* Monthly Income Cushion Meter */}
            <div style={{ backgroundColor: 'var(--bg-tertiary)', padding: '1rem', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Expected Monthly Income Stream
              </span>
              <span style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--accent)' }}>
                {formatCurrency(monthlyIncome)} / month
              </span>
            </div>
          </div>

          <div style={{ 
            marginTop: '1.5rem', 
            padding: '1rem', 
            borderRadius: '10px', 
            backgroundColor: safeToSpend < 0 ? 'var(--danger-glow)' : 'var(--accent-glow)',
            border: `1px solid ${safeToSpend < 0 ? 'var(--danger)' : 'var(--accent)'}`,
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem'
          }}>
            {safeToSpend < 0 ? (
              <>
                <AlertTriangle className="text-danger" size={24} />
                <div>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem', display: 'block', color: 'var(--danger)' }}>
                    Attention: Overdraft Risk Alert
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-primary)' }}>
                    Your upcoming bills exceed current liquid cash. Hold off on non-essential spending until your next paycheck.
                  </span>
                </div>
              </>
            ) : (
              <>
                <CheckCircle className="text-accent" size={24} />
                <div>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem', display: 'block', color: 'var(--accent)' }}>
                    Financial Buffer Intact
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-primary)' }}>
                    You have enough cash to cover all upcoming bills before your next payday!
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* My Accounts & Balances */}
        <div className="glass-card col-6">
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem' }}>My Accounts & Cards</h3>
          <div className="flex flex-col gap-2">
            
            <div className="flex justify-between align-center" style={{ padding: '0.75rem', backgroundColor: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <div className="flex align-center gap-2">
                <Wallet size={18} className="text-primary-color" />
                <div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block' }}>Checking Account</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Main everyday spending</span>
                </div>
              </div>
              <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{formatCurrency(checking)}</span>
            </div>

            <div className="flex justify-between align-center" style={{ padding: '0.75rem', backgroundColor: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <div className="flex align-center gap-2">
                <DollarSign size={18} className="text-accent" />
                <div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block' }}>Cash On Hand</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Physical cash</span>
                </div>
              </div>
              <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{formatCurrency(cash)}</span>
            </div>

            <div className="flex justify-between align-center" style={{ padding: '0.75rem', backgroundColor: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <div className="flex align-center gap-2">
                <TrendingUp size={18} className="text-accent" />
                <div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block' }}>Savings Reserve Account</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Emergency & future goals</span>
                </div>
              </div>
              <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{formatCurrency(savings)}</span>
            </div>

            <div className="flex justify-between align-center" style={{ padding: '0.75rem', backgroundColor: 'var(--bg-tertiary)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <div className="flex align-center gap-2">
                <CreditCard size={18} className="text-danger" />
                <div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block' }}>Credit Card Balance</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Revolving card balance</span>
                </div>
              </div>
              <span style={{ 
                fontWeight: 700, 
                fontSize: '0.95rem',
                color: creditCard < 0 ? 'var(--danger)' : 'var(--text-primary)'
              }}>
                {formatCurrency(creditCard)}
              </span>
            </div>

          </div>
        </div>

        {/* Bills & Liabilities Timeline */}
        <div className="glass-card col-6">
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem' }}>Bills & Payments Due</h3>
          {upcomingBills.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              <CheckCircle size={32} className="text-accent" style={{ margin: '0 auto 0.5rem auto' }} />
              <span>No critical upcoming bills due in {getMonthLabel(selectedMonth)}. You are all caught up!</span>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {upcomingBills.map(b => {
                const spent = spendMap[b.id] || 0;
                const remaining = b.budgetedAmount - spent;
                return (
                  <div key={b.id} className="flex justify-between align-center" style={{ 
                    padding: '0.75rem', 
                    backgroundColor: 'var(--danger-glow)', 
                    borderRadius: '8px', 
                    border: '1px solid var(--danger)' 
                  }}>
                    <div className="flex align-center gap-2">
                      <Clock size={16} className="text-danger" />
                      <div>
                        <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block' }}>{b.name}</span>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Required bill</span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--danger)', display: 'block' }}>
                        {formatCurrency(remaining)}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        of {formatCurrency(b.budgetedAmount)} budget
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Starting Balances Modal */}
      <Modal
        isOpen={isBalanceModalOpen}
        onClose={() => setIsBalanceModalOpen(false)}
        title="Set Initial Account Balances"
      >
        <form onSubmit={handleSaveInitialBalances}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group">
              <label className="form-label">Checking Account ($)</label>
              <input
                type="number"
                className="form-input"
                value={initChecking}
                onChange={(e) => setInitChecking(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Credit Card Balance ($)</label>
              <input
                type="number"
                className="form-input"
                placeholder="-800 (negative for balance)"
                value={initCreditCard}
                onChange={(e) => setInitCreditCard(e.target.value)}
                required
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
            <div className="form-group">
              <label className="form-label">Cash on Hand ($)</label>
              <input
                type="number"
                className="form-input"
                value={initCash}
                onChange={(e) => setInitCash(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Savings Reserve ($)</label>
              <input
                type="number"
                className="form-input"
                value={initSavings}
                onChange={(e) => setInitSavings(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setIsBalanceModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Balances
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
