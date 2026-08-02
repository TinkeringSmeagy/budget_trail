import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Plus, Trash2, PiggyBank, Target, Calendar, TrendingUp, Edit2, ShieldCheck, CheckCircle } from 'lucide-react';
import { Modal } from './Modal';
import { ProgressBar } from './ProgressBar';

export const SavingsView = () => {
  const { savingsGoals, saveRecord, deleteRecord, activeBudgetId, buckets, getBucketSpend } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isFundModalOpen, setIsFundModalOpen] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState(null);
  const [editingGoal, setEditingGoal] = useState(null);

  // Form states
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [category, setCategory] = useState('emergency');

  // Funding states
  const [fundAmount, setFundAmount] = useState('');

  const resetForm = () => {
    setEditingGoal(null);
    setName('');
    setTargetAmount('');
    setCurrentAmount('');
    setTargetDate('');
    setCategory('emergency');
  };

  const handleOpenModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (goal) => {
    setEditingGoal(goal);
    setName(goal.name || '');
    setTargetAmount(goal.targetAmount || '');
    setCurrentAmount(goal.currentAmount || '');
    setTargetDate(goal.targetDate || '');
    setCategory(goal.category || 'emergency');
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name || !targetAmount) return;

    const record = {
      ...(editingGoal ? { id: editingGoal.id } : {}),
      name,
      targetAmount: Number(targetAmount),
      currentAmount: Number(currentAmount || 0),
      targetDate: targetDate || null,
      category,
      budgetId: activeBudgetId
    };

    await saveRecord('savings_goals', record);
    setIsModalOpen(false);
    resetForm();
  };

  const handleFundGoalSubmit = async (e) => {
    e.preventDefault();
    if (!selectedGoal || !fundAmount) return;

    const transferVal = Number(fundAmount);
    const updatedAmount = Number(selectedGoal.currentAmount || 0) + transferVal;
    
    // Ledger transaction: Outflow from Checking
    const transaction = {
      description: `Savings Funding: ${selectedGoal.name}`,
      amount: transferVal,
      date: new Date().toISOString().split('T')[0],
      type: 'expense',
      status: 'cleared',
      paymentMethod: 'Checking',
      budgetId: null,
      category: 'Savings Transfer',
      receiptImage: null,
      isLiabilityPayment: false,
      budgetIdRef: activeBudgetId
    };

    await saveRecord('transactions', transaction);

    // Ledger transaction: Inflow to Savings
    const savingsInflow = {
      description: `Savings Deposit: ${selectedGoal.name}`,
      amount: transferVal,
      date: new Date().toISOString().split('T')[0],
      type: 'income',
      status: 'cleared',
      paymentMethod: 'Savings',
      budgetId: null,
      category: 'Savings Transfer',
      receiptImage: null,
      isLiabilityPayment: false,
      budgetIdRef: activeBudgetId
    };

    await saveRecord('transactions', savingsInflow);

    // Update Goal
    const updatedGoal = {
      ...selectedGoal,
      currentAmount: updatedAmount
    };

    await saveRecord('savings_goals', updatedGoal);

    setIsFundModalOpen(false);
    setFundAmount('');
    setSelectedGoal(null);
  };

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  const totalSaved = savingsGoals.reduce((sum, g) => sum + Number(g.currentAmount || 0), 0);
  const totalTarget = savingsGoals.reduce((sum, g) => sum + Number(g.targetAmount || 0), 0);
  const overallPercentage = totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0;

  // Calculate monthly living expenses to gauge 1-month & 3-month emergency fund targets
  const monthlyLivingBudget = buckets
    .filter(b => b.itemType === 'standalone_bill' || 
                 b.category === 'Housing' || 
                 b.category === 'Utilities' || 
                 b.category === 'Groceries' || 
                 b.category === 'Loans' || 
                 b.category === 'Credit Cards')
    .reduce((sum, b) => sum + Number(b.budgetedAmount || 0), 2000);

  const emergencyFund = savingsGoals.find(g => g.category === 'emergency');
  const emergencySaved = emergencyFund ? Number(emergencyFund.currentAmount || 0) : totalSaved;
  const monthsCovered = monthlyLivingBudget > 0 ? (emergencySaved / monthlyLivingBudget).toFixed(1) : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between align-center">
        <div>
          <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Savings & Emergency Reserves</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Build your rainy-day emergency fund and save for long-term personal goals.
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleOpenModal}>
          <Plus size={18} />
          <span>New Savings Goal</span>
        </button>
      </div>

      <div className="dashboard-grid">
        {/* Savings Performance Summary Card */}
        <div className="glass-card col-4 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <PiggyBank className="text-accent" size={22} />
              <span>Total Savings Reserve</span>
            </h3>
            <div style={{ margin: '1rem 0' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
                Current Saved Cash
              </span>
              <span style={{ display: 'block', fontSize: '2rem', fontWeight: 800, color: 'var(--accent)' }}>
                {formatCurrency(totalSaved)}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                out of {formatCurrency(totalTarget)} target
              </span>
            </div>
          </div>
          
          <div>
            <div className="flex justify-between" style={{ fontSize: '0.8rem', marginBottom: '0.25rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Overall Target Progress</span>
              <span style={{ fontWeight: 600 }}>{Math.round(overallPercentage)}%</span>
            </div>
            <div className="progress-bar-container">
              <div 
                className="progress-bar-fill" 
                style={{ 
                  width: `${Math.min(100, overallPercentage)}%`,
                  background: 'linear-gradient(90deg, var(--primary), var(--accent))'
                }}
              />
            </div>
          </div>
        </div>

        {/* LMI Emergency Fund Safety Cushion Card */}
        <div className="glass-card col-8 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '0.5rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <ShieldCheck size={22} className="text-primary-color" />
              <span>Emergency Reserve Cushion (Rainy-Day Protection)</span>
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Financial experts recommend keeping 1 to 3 months of basic living expenses saved for emergencies.
            </p>

            <div className="flex justify-between align-center" style={{ backgroundColor: 'var(--bg-tertiary)', padding: '1rem', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>Monthly Living Expenses</span>
                <span style={{ fontWeight: 700, fontSize: '1.2rem' }}>{formatCurrency(monthlyLivingBudget)} / mo</span>
              </div>

              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>Emergency Fund Cushion</span>
                <span style={{ fontWeight: 800, fontSize: '1.4rem', color: 'var(--accent)' }}>
                  {monthsCovered} Months Covered
                </span>
              </div>
            </div>
          </div>

          <div style={{ marginTop: '1rem' }}>
            <span className="badge badge-success" style={{ display: 'inline-flex', gap: '0.35rem' }}>
              <CheckCircle size={14} />
              <span>{monthsCovered >= 1 ? '1-Month Cushion Achieved!' : 'Building your first 1-month reserve cushion'}</span>
            </span>
          </div>
        </div>

        {/* Goals cards grid */}
        <div className="col-12 flex flex-col gap-3">
          {savingsGoals.length === 0 ? (
            <div className="glass-card flex flex-col align-center justify-center" style={{ padding: '3rem', textAlign: 'center' }}>
              <Target size={40} className="text-muted" style={{ marginBottom: '1rem' }} />
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No active savings goals found. Click "New Savings Goal" to get started.
              </span>
            </div>
          ) : (
            savingsGoals.map(goal => {
              return (
                <div key={goal.id} className="glass-card flex justify-between align-center" style={{ padding: '1.25rem' }}>
                  <div style={{ flex: 1, marginRight: '2rem' }}>
                    <div className="flex align-center gap-2" style={{ marginBottom: '0.5rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '1rem' }}>{goal.name}</span>
                      <span className="badge badge-success" style={{ fontSize: '0.65rem' }}>{goal.category}</span>
                    </div>
                    
                    <ProgressBar
                      value={goal.currentAmount}
                      max={goal.targetAmount}
                      colorType="accent"
                    />

                    <div className="flex gap-4" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                      {goal.targetDate && (
                        <span style={{ display: 'flex', alignCenter: true, gap: '0.25rem' }}>
                          <Calendar size={14} className="text-muted" />
                          Target: {goal.targetDate}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button 
                      className="btn btn-secondary" 
                      style={{ padding: '0.5rem 0.75rem', fontSize: '0.8rem' }}
                      onClick={() => {
                        setSelectedGoal(goal);
                        setIsFundModalOpen(true);
                      }}
                    >
                      <TrendingUp size={14} />
                      <span>Deposit Cash</span>
                    </button>
                    
                    <button 
                      className="modal-close" 
                      onClick={() => handleOpenEdit(goal)}
                      style={{ color: 'var(--text-secondary)', padding: '6px' }}
                      title="Edit goal"
                    >
                      <Edit2 size={16} />
                    </button>

                    <button 
                      className="modal-close" 
                      onClick={() => deleteRecord('savings_goals', goal.id)}
                      style={{ color: 'var(--danger)', padding: '6px' }}
                      title="Delete goal"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* New / Edit Goal Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); resetForm(); }}
        title={editingGoal ? "Edit Savings Goal" : "Create Savings Goal"}
      >
        <form onSubmit={handleSave}>
          <div className="form-group">
            <label className="form-label">Goal Name</label>
            <input 
              type="text" 
              className="form-input" 
              placeholder="e.g. Rainy-Day Fund, Down Payment, Vehicle Repair"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Target Amount ($)</label>
              <input 
                type="number" 
                className="form-input" 
                placeholder="0"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Current Saved ($)</label>
              <input 
                type="number" 
                className="form-input" 
                placeholder="0 (optional)"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Goal Category</label>
              <select className="form-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="emergency">Rainy-Day Emergency Reserve</option>
                <option value="retirement">Retirement / Long-Term</option>
                <option value="capital">Asset / Car / Home Purchase</option>
                <option value="other">Other Goal</option>
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Target Date</label>
              <input 
                type="date" 
                className="form-input" 
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => { setIsModalOpen(false); resetForm(); }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingGoal ? "Save Changes" : "Create Goal"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Fund Goal Modal */}
      <Modal
        isOpen={isFundModalOpen}
        onClose={() => {
          setIsFundModalOpen(false);
          setFundAmount('');
          setSelectedGoal(null);
        }}
        title={`Deposit Cash: ${selectedGoal?.name}`}
      >
        <form onSubmit={handleFundGoalSubmit}>
          <div className="form-group">
            <label className="form-label">Amount to Deposit from Checking ($)</label>
            <input 
              type="number" 
              className="form-input" 
              placeholder="0.00"
              value={fundAmount}
              onChange={(e) => setFundAmount(e.target.value)}
              required
              min="1"
            />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
              Note: This transfers cash from your Checking account into your Savings Reserve.
            </span>
          </div>

          <div className="flex justify-end gap-2" style={{ marginTop: '1.5rem' }}>
            <button 
              type="button" 
              className="btn btn-secondary" 
              onClick={() => {
                setIsFundModalOpen(false);
                setFundAmount('');
                setSelectedGoal(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Confirm Transfer
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
