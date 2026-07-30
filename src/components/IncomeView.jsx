import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Plus, Trash2, Calendar, Clock, DollarSign, ToggleLeft, ToggleRight, Edit2, TrendingUp, CheckCircle } from 'lucide-react';
import { Modal } from './Modal';

export const IncomeView = () => {
  const { incomeSources, saveRecord, deleteRecord, activeBudgetId, getNormalizedMonthlyIncome } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState(null);
  
  // Form states
  const [name, setName] = useState('');
  const [type, setType] = useState('recurring');
  const [category, setCategory] = useState('payroll');
  const [amountType, setAmountType] = useState('fixed');
  const [amount, setAmount] = useState('');
  const [hourlyWage, setHourlyWage] = useState('');
  const [hoursPerWeek, setHoursPerWeek] = useState('');
  const [frequency, setFrequency] = useState('biweekly');
  const [nextPayDate, setNextPayDate] = useState('');

  const monthlyIncome = getNormalizedMonthlyIncome();

  const resetForm = () => {
    setEditingSource(null);
    setName('');
    setType('recurring');
    setCategory('payroll');
    setAmountType('fixed');
    setAmount('');
    setHourlyWage('');
    setHoursPerWeek('');
    setFrequency('biweekly');
    setNextPayDate('');
  };

  const handleOpenModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (source) => {
    setEditingSource(source);
    setName(source.name || '');
    setType(source.type || 'recurring');
    setCategory(source.category || 'payroll');
    setAmountType(source.amountType || 'fixed');
    setAmount(source.amount || '');
    setHourlyWage(source.hourlyWage || '');
    setHoursPerWeek(source.hoursPerWeek || '');
    setFrequency(source.frequency || 'biweekly');
    setNextPayDate(source.nextPayDate || '');
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name || (!amount && amountType === 'fixed') || (amountType === 'hourly' && (!hourlyWage || !hoursPerWeek))) {
      return;
    }

    const calculatedAmount = amountType === 'fixed' 
      ? Number(amount) 
      : Number(hourlyWage) * Number(hoursPerWeek);

    const record = {
      ...(editingSource ? { id: editingSource.id } : {}),
      name,
      type,
      category,
      amountType,
      amount: amountType === 'fixed' ? Number(amount) : calculatedAmount,
      hourlyWage: amountType === 'hourly' ? Number(hourlyWage) : null,
      hoursPerWeek: amountType === 'hourly' ? Number(hoursPerWeek) : null,
      frequency: type === 'spontaneous' ? 'one-time' : frequency,
      nextPayDate: type === 'spontaneous' ? new Date().toISOString().split('T')[0] : nextPayDate,
      isActive: true,
      budgetId: activeBudgetId
    };

    await saveRecord('income_sources', record);
    setIsModalOpen(false);
    resetForm();
  };

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between align-center">
        <div>
          <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Money Coming In</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Manage recurring paychecks, side gigs, retirement benefits, or spontaneous gifts.
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleOpenModal}>
          <Plus size={18} />
          <span>Add Money Source</span>
        </button>
      </div>

      {/* Visual Summary Card */}
      <div className="dashboard-grid">
        <div className="glass-card col-6 flex flex-col justify-between">
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
              Total Normalized Monthly Income
            </span>
            <span style={{ display: 'block', fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--accent)' }}>
              {formatCurrency(monthlyIncome)}
            </span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
              Calculated across all active pay frequencies
            </span>
          </div>

          <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
            <span className="badge badge-success" style={{ display: 'inline-flex', gap: '0.25rem' }}>
              <TrendingUp size={14} />
              <span>{incomeSources.filter(s => s.isActive).length} Active Income Streams</span>
            </span>
          </div>
        </div>

        <div className="glass-card col-6 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>Income Stability & Frequency</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Having diverse income streams helps shield your budget from unexpected dips.
            </p>
          </div>

          <div className="flex gap-2" style={{ marginTop: '1rem' }}>
            <div style={{ flex: 1, backgroundColor: 'var(--bg-tertiary)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Recurring Streams</span>
              <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                {incomeSources.filter(s => s.type === 'recurring').length}
              </span>
            </div>
            <div style={{ flex: 1, backgroundColor: 'var(--bg-tertiary)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Side Gig / Extra</span>
              <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                {incomeSources.filter(s => s.type === 'spontaneous').length}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="glass-card col-12">
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Stream Name</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Pay Rate & Calculation</th>
                  <th>Pay Frequency</th>
                  <th>Expected Amount</th>
                  <th>Next Paydate</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {incomeSources.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                      No active income sources. Click "Add Money Source" to add your paychecks or side gigs.
                    </td>
                  </tr>
                ) : (
                  incomeSources.map((source) => (
                    <tr key={source.id}>
                      <td style={{ fontWeight: 600 }}>{source.name}</td>
                      <td style={{ textTransform: 'capitalize' }}>{source.category}</td>
                      <td>
                        <span className={`badge ${source.type === 'recurring' ? 'badge-success' : 'badge-pending'}`}>
                          {source.type}
                        </span>
                      </td>
                      <td>
                        <span style={{ display: 'flex', alignCenter: true, gap: '0.25rem', fontSize: '0.85rem' }}>
                          {source.amountType === 'hourly' ? (
                            <>
                              <Clock size={14} className="text-primary-color" />
                              Hourly (${source.hourlyWage}/hr × {source.hoursPerWeek}h)
                            </>
                          ) : (
                            <>
                              <DollarSign size={14} className="text-accent" />
                              Fixed Amount
                            </>
                          )}
                        </span>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>{source.frequency}</td>
                      <td style={{ fontWeight: 700, color: 'var(--accent)' }}>
                        {formatCurrency(source.amount)}
                      </td>
                      <td>
                        <span style={{ fontSize: '0.85rem', display: 'flex', alignCenter: true, gap: '0.25rem' }}>
                          <Calendar size={14} className="text-muted" />
                          {source.nextPayDate}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="flex justify-end gap-1">
                          <button 
                            className="modal-close" 
                            onClick={() => handleOpenEdit(source)}
                            style={{ color: 'var(--text-secondary)', padding: '4px' }}
                            title="Edit source"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button 
                            className="modal-close" 
                            onClick={() => deleteRecord('income_sources', source.id)}
                            style={{ color: 'var(--danger)', padding: '4px' }}
                            title="Delete source"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit Income Stream Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); resetForm(); }}
        title={editingSource ? "Edit Money Source" : "Add Money Source"}
      >
        <form onSubmit={handleSave}>
          <div className="form-group">
            <label className="form-label">Stream Name</label>
            <input 
              type="text" 
              className="form-input" 
              placeholder="e.g. Main Salary Paycheck, Uber/Lyft Rideshare"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Stream Type</label>
              <select 
                className="form-select"
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                <option value="recurring">Recurring (Regular Paycheck)</option>
                <option value="spontaneous">Side Gig / One-time</option>
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Category</label>
              <select 
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="payroll">Job Paycheck (Salary)</option>
                <option value="benefit">Government / Social Benefit</option>
                <option value="retirement">Retirement Income</option>
                <option value="gig">Side Gig / Rideshare</option>
                <option value="contract">Freelance / Contract</option>
                <option value="gift">Gift / Donation</option>
                <option value="deposit">Cash Deposit</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" style={{ display: 'flex', justify: 'space-between', alignCenter: true }}>
              <span>Pay Calculation</span>
              <span 
                onClick={() => setAmountType(amountType === 'fixed' ? 'hourly' : 'fixed')}
                style={{ cursor: 'pointer', display: 'flex', alignCenter: true, gap: '0.25rem', color: 'var(--primary)', fontSize: '0.8rem' }}
              >
                {amountType === 'fixed' ? (
                  <>Fixed Active <ToggleLeft size={16} /></>
                ) : (
                  <>Hourly Active <ToggleRight size={16} /></>
                )}
              </span>
            </label>

            {amountType === 'fixed' ? (
              <input 
                type="number" 
                className="form-input" 
                placeholder="Paycheck Amount ($)"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <input 
                  type="number" 
                  className="form-input" 
                  placeholder="Hourly Wage ($/hr)"
                  value={hourlyWage}
                  onChange={(e) => setHourlyWage(e.target.value)}
                  required
                />
                <input 
                  type="number" 
                  className="form-input" 
                  placeholder="Hours Per Week"
                  value={hoursPerWeek}
                  onChange={(e) => setHoursPerWeek(e.target.value)}
                  required
                />
              </div>
            )}
          </div>

          {type === 'recurring' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Pay Frequency</label>
                <select 
                  className="form-select"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every 2 Weeks (Bi-Weekly)</option>
                  <option value="semimonthly">Twice a Month</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Next Expected Paydate</label>
                <input 
                  type="date" 
                  className="form-input" 
                  value={nextPayDate}
                  onChange={(e) => setNextPayDate(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2" style={{ marginTop: '1.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => { setIsModalOpen(false); resetForm(); }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingSource ? "Save Changes" : "Confirm & Save"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
