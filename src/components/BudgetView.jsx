import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ProgressBar } from './ProgressBar';
import { Modal } from './Modal';
import { 
  Plus, 
  Trash2, 
  ShieldCheck, 
  Edit2, 
  AlertTriangle, 
  CheckCircle,
  ArrowUp,
  ArrowDown,
  Calendar,
  Clock,
  Check,
  Tag,
  DollarSign
} from 'lucide-react';

const CATEGORY_SUGGESTIONS = [
  'Housing',
  'Utilities',
  'Credit Cards',
  'Loans',
  'Auto Expenses',
  'Groceries',
  'Healthcare',
  'Entertainment',
  'Savings & Investments',
  'Other'
];

export const BudgetView = () => {
  const { 
    buckets, 
    getBucketSpend, 
    getCategoryRollups, 
    saveRecord, 
    deleteRecord,
    reorderBuckets,
    moveBucket,
    toggleBillPaidStatus,
    getNormalizedMonthlyIncome,
    selectedMonth,
    activeBudgetId
  } = useApp();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBucket, setEditingBucket] = useState(null);
  const [draggedItemId, setDraggedItemId] = useState(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Housing');
  const [itemType, setItemType] = useState('standalone_bill');
  const [budgetedAmount, setBudgetedAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [gracePeriodDays, setGracePeriodDays] = useState(0);
  const [scheduledPaymentDate, setScheduledPaymentDate] = useState('');

  const spendMap = getBucketSpend(selectedMonth);
  const rollups = getCategoryRollups(selectedMonth);
  const monthlyIncome = getNormalizedMonthlyIncome();

  const sortedBuckets = [...buckets].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const totalBudgeted = buckets.reduce((sum, b) => sum + Number(b.budgetedAmount || 0), 0);
  const totalActual = Object.values(spendMap).reduce((sum, v) => sum + v, 0);

  const resetForm = () => {
    setEditingBucket(null);
    setName('');
    setCategory('Housing');
    setItemType('standalone_bill');
    setBudgetedAmount('');
    setDueDate('');
    setGracePeriodDays(0);
    setScheduledPaymentDate('');
  };

  const handleOpenModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (bucket) => {
    setEditingBucket(bucket);
    setName(bucket.name || '');
    setCategory(bucket.category || 'Housing');
    setItemType(bucket.itemType || 'standalone_bill');
    setBudgetedAmount(bucket.budgetedAmount || '');
    setDueDate(bucket.dueDate || '');
    setGracePeriodDays(bucket.gracePeriodDays || 0);
    setScheduledPaymentDate(bucket.scheduledPaymentDate || '');
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name || !budgetedAmount) return;

    const record = {
      ...(editingBucket ? { id: editingBucket.id } : {}),
      name,
      category,
      itemType,
      budgetedAmount: Number(budgetedAmount),
      dueDate,
      gracePeriodDays: Number(gracePeriodDays || 0),
      scheduledPaymentDate,
      isPaid: editingBucket ? Boolean(editingBucket.isPaid) : false,
      sortOrder: editingBucket ? (editingBucket.sortOrder ?? 0) : buckets.length,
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
    const dateObj = new Date(y, m - 1, 1);
    return dateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between align-center">
        <div>
          <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Monthly Budget Planner</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Rearrange categories, manage stand-alone bills with grace periods, and track running totals ({getMonthLabel(selectedMonth)}).
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleOpenModal}>
          <Plus size={18} />
          <span>Add Budget Item</span>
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

      {/* Income Allocation Meter */}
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
        {/* Budget Summary & Category Spending Summary Rollups */}
        <div className="glass-card col-12" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', padding: 0, background: 'none', border: 'none' }}>
          
          {/* Budget Summary */}
          <div className="glass-card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <Tag size={18} className="text-primary-color" />
              <span>Budget Summary</span>
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {Object.keys(rollups).length === 0 ? (
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No categories added.</span>
              ) : (
                Object.entries(rollups).map(([catName, data]) => (
                  <ProgressBar
                    key={catName}
                    label={`${catName} (Target)`}
                    value={data.budgeted}
                    max={totalBudgeted > 0 ? totalBudgeted : 1}
                    colorType="primary"
                  />
                ))
              )}
            </div>
          </div>

          {/* Category Spending Summary */}
          <div className="glass-card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <DollarSign size={18} className="text-accent" />
              <span>Category Spending Summary</span>
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {Object.keys(rollups).length === 0 ? (
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No categories added.</span>
              ) : (
                Object.entries(rollups).map(([catName, data]) => (
                  <ProgressBar
                    key={catName}
                    label={`${catName} (Spent vs Budget)`}
                    value={data.actual}
                    max={data.budgeted > 0 ? data.budgeted : 1}
                  />
                ))
              )}
            </div>
          </div>

        </div>

        {/* Individual Budget Categories / Items Column */}
        <div className="glass-card col-12">
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1.25rem' }}>Budget Items & Bills</h3>
          <div className="flex flex-col gap-3">
            {sortedBuckets.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No budget items created. Click "Add Budget Item" to start.
              </div>
            ) : (
              sortedBuckets.map((b, idx) => {
                const spent = spendMap[b.id] || 0;
                const isOver = spent > b.budgetedAmount;
                const isBill = b.itemType === 'standalone_bill';

                return (
                  <div 
                    key={b.id} 
                    draggable
                    onDragStart={(e) => {
                      setDraggedItemId(b.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedItemId && draggedItemId !== b.id) {
                        moveBucket(draggedItemId, b.id);
                      }
                      setDraggedItemId(null);
                    }}
                    onDragEnd={() => setDraggedItemId(null)}
                    style={{ 
                      padding: '1rem', 
                      backgroundColor: 'var(--bg-tertiary)', 
                      borderRadius: '8px', 
                      border: `1px solid ${isOver ? 'var(--danger)' : 'var(--border-color)'}`,
                      position: 'relative',
                      cursor: 'grab',
                      opacity: draggedItemId === b.id ? 0.5 : 1
                    }}
                  >
                    <div className="flex align-center justify-between mb-1" style={{ paddingRight: '5.5rem' }}>
                      <div className="flex align-center gap-2" style={{ flexWrap: 'wrap' }}>

                        {isOver ? (
                          <AlertTriangle size={16} className="text-danger" />
                        ) : (
                          <CheckCircle size={16} className="text-accent" />
                        )}
                        <span style={{ fontWeight: 600, fontSize: '0.92rem', marginRight: '0.5rem' }}>{b.name}</span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {b.category || 'General'} • {isBill ? 'Bill' : 'Variable'}
                        </span>
                      </div>
                    </div>

                    {/* Bill Meta Data: Due Date, Grace Period, Scheduled Payment Date, Flag as Paid */}
                    {isBill && (
                      <div className="flex align-center justify-between gap-2 my-2" style={{ 
                        backgroundColor: 'rgba(0,0,0,0.15)', 
                        padding: '0.5rem 0.75rem', 
                        borderRadius: '6px',
                        fontSize: '0.75rem'
                      }}>
                        <div className="flex align-center gap-3" style={{ flexWrap: 'wrap' }}>
                          {b.dueDate && (
                            <span className="flex align-center gap-1 text-muted">
                              <Calendar size={13} /> Due: <strong>{b.dueDate}</strong>
                            </span>
                          )}
                          {Boolean(b.gracePeriodDays) && (
                            <span className="flex align-center gap-1 text-muted">
                              <Clock size={13} /> Grace: <strong>{b.gracePeriodDays} days</strong>
                            </span>
                          )}
                          {b.scheduledPaymentDate && (
                            <span className="flex align-center gap-1 text-muted">
                              <Calendar size={13} className="text-accent" /> Scheduled: <strong>{b.scheduledPaymentDate}</strong>
                            </span>
                          )}
                        </div>

                        <button 
                          className={`btn ${b.isPaid ? 'btn-success' : 'btn-outline'}`}
                          onClick={() => toggleBillPaidStatus(b.id)}
                          style={{ padding: '0.25rem 0.6rem', fontSize: '0.72rem' }}
                        >
                          {b.isPaid ? (
                            <>
                              <Check size={13} />
                              <span>Paid ✓</span>
                            </>
                          ) : (
                            <span>Flag as Paid</span>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Variable Spend History Total Notice */}
                    {!isBill && (
                      <div className="my-1" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Running total from transaction history: <strong>{formatCurrency(spent)}</strong> of {formatCurrency(b.budgetedAmount)}
                      </div>
                    )}

                    <ProgressBar
                      value={spent}
                      max={b.budgetedAmount}
                      colorType={isOver ? 'danger' : 'accent'}
                    />

                    {/* Card Edit & Delete Actions */}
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
        title={editingBucket ? "Edit Budget Item" : "Add Budget Item"}
      >
        <form onSubmit={handleSave}>
          <div className="form-group">
            <label className="form-label">Item / Bill Name</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Electric & Power Bill, Weekly Groceries"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Budget Category</label>
              <select
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORY_SUGGESTIONS.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Item Structure</label>
              <select
                className="form-select"
                value={itemType}
                onChange={(e) => setItemType(e.target.value)}
              >
                <option value="standalone_bill">Stand-alone Bill (Scheduled Due Date)</option>
                <option value="variable_spend">Variable Spend (Groceries, Fuel, Misc)</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Monthly Target Amount ($)</label>
            <input
              type="number"
              className="form-input"
              placeholder="0.00"
              value={budgetedAmount}
              onChange={(e) => setBudgetedAmount(e.target.value)}
              required
            />
          </div>

          {/* Conditional Bill Due Date & Grace Period Options */}
          {itemType === 'standalone_bill' && (
            <div style={{ 
              backgroundColor: 'var(--bg-tertiary)', 
              padding: '1rem', 
              borderRadius: '8px', 
              border: '1px solid var(--border-color)',
              marginBottom: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem'
            }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent)' }}>
                Stand-Alone Bill Parameters
              </span>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.75rem' }}>Due Date</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 15th of month"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.75rem' }}>Grace Period (Days)</label>
                  <input
                    type="number"
                    className="form-input"
                    placeholder="e.g. 3"
                    value={gracePeriodDays}
                    onChange={(e) => setGracePeriodDays(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.75rem' }}>Scheduled Payment</label>
                  <input
                    type="date"
                    className="form-input"
                    value={scheduledPaymentDate}
                    onChange={(e) => setScheduledPaymentDate(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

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

