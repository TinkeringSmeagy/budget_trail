import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ProgressBar } from './ProgressBar';
import { Modal } from './Modal';
import { Plus, Trash2, ShieldCheck, Edit2, AlertTriangle, CheckCircle } from 'lucide-react';

export const BudgetView = () => {
  const { 
    buckets, 
    getBucketSpend, 
    getGaapRollups, 
    saveRecord, 
    deleteRecord,
    getNormalizedMonthlyIncome,
    selectedMonth,
    activeBudgetId
  } = useApp();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBucket, setEditingBucket] = useState(null);

  const [name, setName] = useState('');
  const [gaapCategory, setGaapCategory] = useState('operating');
  const [budgetedAmount, setBudgetedAmount] = useState('');

  const spendMap = getBucketSpend(selectedMonth);
  const rollups = getGaapRollups(selectedMonth);
  const monthlyIncome = getNormalizedMonthlyIncome();

  const totalBudgeted = buckets.reduce((sum, b) => sum + Number(b.budgetedAmount || 0), 0);
  const totalActual = Object.values(spendMap).reduce((sum, v) => sum + v, 0);

  const resetForm = () => {
    setEditingBucket(null);
    setName('');
    setGaapCategory('operating');
    setBudgetedAmount('');
  };

  const handleOpenModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (bucket) => {
    setEditingBucket(bucket);
    setName(bucket.name || '');
    setGaapCategory(bucket.gaapCategory || 'operating');
    setBudgetedAmount(bucket.budgetedAmount || '');
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name || !budgetedAmount) return;

    const record = {
      ...(editingBucket ? { id: editingBucket.id } : {}),
      name,
      gaapCategory,
      budgetedAmount: Number(budgetedAmount),
      actualSpend: 0,
      budgetId: activeBudgetId
    };

    await saveRecord('buckets', record);
    setIsModalOpen(false);
    resetForm();
  };

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  const getMonthLabel = (yearMonthStr) => {
    const [y, m] = yearMonthStr.split('-').map(Number);
    const date = new Date(y, m - 1, 1);
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between align-center">
        <div>
          <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Monthly Budget Planner</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Set monthly targets for everyday living, debt payments, and savings ({getMonthLabel(selectedMonth)}).
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleOpenModal}>
          <Plus size={18} />
          <span>Add Budget Category</span>
        </button>
      </div>

      {/* Global Budget Health */}
      <div className="dashboard-grid">
        <div className="glass-card col-4">
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
            Expected Monthly Income
          </span>
          <span style={{ display: 'block', fontSize: '1.5rem', fontWeight: 700, marginTop: '0.25rem', color: 'var(--accent)' }}>
            {formatCurrency(monthlyIncome)}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
            Money coming in from active streams
          </span>
        </div>

        <div className="glass-card col-4">
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
            Total Budgeted Target
          </span>
          <span style={{ 
            display: 'block', 
            fontSize: '1.5rem', 
            fontWeight: 700, 
            marginTop: '0.25rem',
            color: totalBudgeted > monthlyIncome ? 'var(--danger)' : 'var(--text-primary)'
          }}>
            {formatCurrency(totalBudgeted)}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
            {totalBudgeted > monthlyIncome ? 'Warning: Budget exceeds monthly income' : 'Allotted to categories'}
          </span>
        </div>

        <div className="glass-card col-4">
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
            Actual Spend ({getMonthLabel(selectedMonth)})
          </span>
          <span style={{ display: 'block', fontSize: '1.5rem', fontWeight: 700, marginTop: '0.25rem' }}>
            {formatCurrency(totalActual)}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
            Spent in selected calendar month
          </span>
        </div>
      </div>

      {/* Income vs Allotted Budget Health Visual Meter */}
      <div className="glass-card" style={{ padding: '1rem 1.5rem' }}>
        <div className="flex justify-between align-center mb-2" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
          <span className="flex align-center gap-2">
            <ShieldCheck size={18} className="text-primary-color" />
            Income Allocation Visual Health
          </span>
          <span>
            {monthlyIncome > 0 ? Math.round((totalBudgeted / monthlyIncome) * 100) : 0}% of Monthly Income Budgeted
          </span>
        </div>
        <div style={{ height: '10px', borderRadius: '5px', backgroundColor: 'var(--bg-tertiary)', overflow: 'hidden' }}>
          <div style={{ 
            height: '100%', 
            width: `${monthlyIncome > 0 ? Math.min(100, (totalBudgeted / monthlyIncome) * 100) : 0}%`, 
            backgroundColor: totalBudgeted > monthlyIncome ? 'var(--danger)' : 'var(--primary)',
            transition: 'width 0.3s ease'
          }} />
        </div>
      </div>

      <div className="dashboard-grid">
        {/* Category Grouping Rollups */}
        <div className="glass-card col-5">
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
            <span>Category Spending Summary</span>
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {Object.entries(rollups).map(([key, data]) => (
              <ProgressBar
                key={key}
                label={data.label}
                value={data.actual}
                max={data.budgeted > 0 ? data.budgeted : 1}
              />
            ))}
          </div>
        </div>

        {/* Individual Budget Categories Column */}
        <div className="glass-card col-7">
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem' }}>Individual Budget Items</h3>
          <div className="flex flex-col gap-3">
            {buckets.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No budget categories created. Click "Add Budget Category" to start.
              </div>
            ) : (
              buckets.map(b => {
                const spent = spendMap[b.id] || 0;
                const isOver = spent > b.budgetedAmount;
                return (
                  <div key={b.id} style={{ 
                    padding: '1rem', 
                    backgroundColor: 'var(--bg-tertiary)', 
                    borderRadius: '8px', 
                    border: `1px solid ${isOver ? 'var(--danger)' : 'var(--border-color)'}`,
                    position: 'relative'
                  }}>
                    <div className="flex align-center gap-2 mb-1">
                      {isOver ? (
                        <AlertTriangle size={16} className="text-danger" />
                      ) : (
                        <CheckCircle size={16} className="text-accent" />
                      )}
                      <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{b.name}</span>
                      <span className="badge badge-pending" style={{ fontSize: '0.65rem' }}>{b.gaapCategory}</span>
                    </div>

                    <ProgressBar
                      value={spent}
                      max={b.budgetedAmount}
                      colorType={isOver ? 'danger' : 'accent'}
                    />

                    <div style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', display: 'flex', gap: '0.25rem' }}>
                      <button
                        className="modal-close"
                        onClick={() => handleOpenEdit(b)}
                        style={{ color: 'var(--text-secondary)', padding: '4px', backgroundColor: 'transparent' }}
                        aria-label="Edit item"
                        title="Edit item"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        className="modal-close"
                        onClick={() => deleteRecord('buckets', b.id)}
                        style={{ color: 'var(--danger)', padding: '4px', backgroundColor: 'transparent' }}
                        aria-label="Delete item"
                        title="Delete item"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Bucket Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); resetForm(); }}
        title={editingBucket ? "Edit Budget Category" : "Add Budget Category"}
      >
        <form onSubmit={handleSave}>
          <div className="form-group">
            <label className="form-label">Category Name</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Weekly Organic Groceries, Electric Bill"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Monthly Target ($)</label>
              <input
                type="number"
                className="form-input"
                placeholder="Target ($)"
                value={budgetedAmount}
                onChange={(e) => setBudgetedAmount(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Category Type</label>
              <select
                className="form-select"
                value={gaapCategory}
                onChange={(e) => setGaapCategory(e.target.value)}
              >
                <option value="operating">Everyday Living & Bills</option>
                <option value="capex">Savings & Future Goals</option>
                <option value="debt">Debt & Loan Payments</option>
                <option value="cogs">Work & Side-Hustle</option>
                <option value="tax">Taxes & Withholdings</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => { setIsModalOpen(false); resetForm(); }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingBucket ? "Save Changes" : "Confirm & Save"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
