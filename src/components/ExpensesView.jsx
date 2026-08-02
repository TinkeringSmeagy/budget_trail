import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Plus, 
  Trash2, 
  Camera, 
  Eye, 
  DollarSign, 
  CreditCard,
  RefreshCw,
  Search,
  CheckCircle,
  Clock,
  Edit2,
  PieChart
} from 'lucide-react';
import { Modal } from './Modal';
import { createWorker } from 'tesseract.js';

export const ExpensesView = () => {
  const { 
    transactions, 
    buckets, 
    saveRecord, 
    deleteRecord, 
    addToast,
    activeBudgetId
  } = useApp();

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
  const [isImagePreviewOpen, setIsImagePreviewOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState('');
  
  const [editingTransaction, setEditingTransaction] = useState(null);

  // Manual Form States
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [type, setType] = useState('expense');
  const [status, setStatus] = useState('Posted');
  const [postedDate, setPostedDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState('Checking');
  const [budgetId, setBudgetId] = useState('');
  const [isLiabilityPayment, setIsLiabilityPayment] = useState(false);

  // OCR Processing States
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrImageBase64, setOcrImageBase64] = useState(null);

  // OCR Extracted Review States
  const [ocrMerchant, setOcrMerchant] = useState('');
  const [ocrAmount, setOcrAmount] = useState('');
  const [ocrDate, setOcrDate] = useState('');
  const [ocrBudgetId, setOcrBudgetId] = useState('');

  const fileInputRef = useRef(null);
  const [filterQuery, setFilterQuery] = useState('');

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  const resetManualForm = () => {
    setEditingTransaction(null);
    setDescription('');
    setAmount('');
    setDate(new Date().toISOString().split('T')[0]);
    setType('expense');
    setStatus('Posted');
    setPostedDate(new Date().toISOString().split('T')[0]);
    setPaymentMethod('Checking');
    setBudgetId('');
    setIsLiabilityPayment(false);
  };

  const handleOpenEdit = (tx) => {
    setEditingTransaction(tx);
    setDescription(tx.description || '');
    setAmount(tx.amount || '');
    setDate(tx.date || new Date().toISOString().split('T')[0]);
    setType(tx.type || 'expense');
    setStatus(tx.status || 'Posted');
    setPostedDate(tx.postedDate || tx.date || new Date().toISOString().split('T')[0]);
    setPaymentMethod(tx.paymentMethod || 'Checking');
    setBudgetId(tx.budgetId || '');
    setIsLiabilityPayment(Boolean(tx.isLiabilityPayment));
    setIsManualModalOpen(true);
  };

  const compressImage = (dataUrl, maxWidth = 1000, maxHeight = 1000, quality = 0.75) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = dataUrl;
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(dataUrl);
    });
  };

  const runLocalOCR = async (file) => {
    setOcrLoading(true);
    
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const compressedBase64 = await compressImage(reader.result);
        setOcrImageBase64(compressedBase64);
        
        addToast("Starting client-side OCR analysis...", "info");
        const worker = await createWorker('eng');
        
        const ret = await worker.recognize(compressedBase64);
        const text = ret.data.text;
        await worker.terminate();

        parseReceiptText(text);
      } catch (err) {
        console.error("Local OCR worker failed:", err);
        addToast("Local OCR failed. Please fill in manual fields.", "error");
        setOcrMerchant('Unknown Merchant');
        setOcrAmount('');
        setOcrDate(new Date().toISOString().split('T')[0]);
        setIsOcrModalOpen(true);
      } finally {
        setOcrLoading(false);
      }
    };

    reader.readAsDataURL(file);
  };

  const parseReceiptText = (text) => {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    
    let merchant = 'Unknown Merchant';
    if (lines.length > 0) {
      merchant = lines[0].replace(/[^a-zA-Z0-9\s]/g, '').trim() || 'Merchant';
    }

    let amountFound = '';
    const amountRegex = /(?:total|amount|due|balance|net|subtotal|usd|chg)\s*[:\$]?\s*([0-9]+\.[0-9]{2})/i;
    
    for (const line of lines) {
      const match = line.match(amountRegex);
      if (match && match[1]) {
        amountFound = match[1];
        if (line.toLowerCase().includes('total')) break;
      }
    }

    if (!amountFound) {
      const decimals = text.match(/([0-9]+\.[0-9]{2})/g);
      if (decimals) {
        const floatVals = decimals.map(v => parseFloat(v));
        amountFound = Math.max(...floatVals).toFixed(2);
      }
    }

    let dateFound = new Date().toISOString().split('T')[0];
    const dateRegexes = [
      /(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/,
      /(\d{4})[\-\/\.](\d{1,2})[\-\/\.](\d{1,2})/
    ];

    for (const line of lines) {
      let matched = false;
      for (const regex of dateRegexes) {
        const match = line.match(regex);
        if (match) {
          if (match[3] && match[3].length === 4) {
            const y = match[3];
            const m = match[1].padStart(2, '0');
            const d = match[2].padStart(2, '0');
            dateFound = `${y}-${m}-${d}`;
            matched = true;
            break;
          } else if (match[1] && match[1].length === 4) {
            const y = match[1];
            const m = match[2].padStart(2, '0');
            const d = match[3].padStart(2, '0');
            dateFound = `${y}-${m}-${d}`;
            matched = true;
            break;
          }
        }
      }
      if (matched) break;
    }

    setOcrMerchant(merchant);
    setOcrAmount(amountFound);
    setOcrDate(dateFound);
    
    addToast("Receipt scanned! Please review details.", "success");
    setIsOcrModalOpen(true);
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      runLocalOCR(file);
    }
  };

  const handleSaveOcr = async (e) => {
    e.preventDefault();
    if (!ocrMerchant || !ocrAmount) return;

    const matchedBucket = buckets.find(b => b.id === ocrBudgetId);

    const transaction = {
      description: ocrMerchant,
      amount: Number(ocrAmount),
      date: ocrDate,
      type: 'expense',
      status: 'Posted',
      postedDate: ocrDate,
      paymentMethod: 'Checking',
      budgetId: ocrBudgetId || null,
      category: matchedBucket ? matchedBucket.name : 'Scanned Expense',
      receiptImage: ocrImageBase64,
      isLiabilityPayment: false,
      budgetIdRef: activeBudgetId
    };

    await saveRecord('transactions', transaction);
    setIsOcrModalOpen(false);
    setOcrImageBase64(null);
  };

  const handleSaveManual = async (e) => {
    e.preventDefault();
    if (!description || !amount) return;

    const matchedBucket = buckets.find(b => b.id === budgetId);

    const transaction = {
      ...(editingTransaction ? { id: editingTransaction.id } : {}),
      description,
      amount: Number(amount),
      date,
      type,
      status,
      postedDate: status === 'Posted' ? (postedDate || date) : null,
      paymentMethod,
      budgetId: budgetId || null,
      category: matchedBucket ? matchedBucket.name : type === 'income' ? 'Revenue' : 'General Spend',
      receiptImage: editingTransaction ? editingTransaction.receiptImage : null,
      isLiabilityPayment,
      budgetIdRef: activeBudgetId
    };

    await saveRecord('transactions', transaction);
    setIsManualModalOpen(false);
    resetManualForm();
  };

  const filteredTxs = transactions.filter(t => 
    (t.description || '').toLowerCase().includes(filterQuery.toLowerCase()) || 
    (t.category || '').toLowerCase().includes(filterQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between align-center" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Transactions & Receipts</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Record everyday purchases, scan paper receipts with OCR, or track loan/card payments.
          </p>
        </div>
        
        <div className="flex gap-2">
          <input 
            type="file" 
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
          />

          <button 
            className="btn btn-secondary" 
            onClick={() => fileInputRef.current.click()}
            disabled={ocrLoading}
          >
            {ocrLoading ? (
              <>
                <RefreshCw size={18} className="spin" />
                <span>Scanning Receipt...</span>
              </>
            ) : (
              <>
                <Camera size={18} />
                <span>Scan Receipt</span>
              </>
            )}
          </button>

          <button className="btn btn-primary" onClick={() => { resetManualForm(); setIsManualModalOpen(true); }}>
            <Plus size={18} />
            <span>Record Transaction</span>
          </button>
        </div>
      </div>

      {/* Transaction List & Search */}
      <div className="dashboard-grid">
        <div className="glass-card col-12">
          
          <div className="flex justify-between align-center mb-4" style={{ gap: '1rem', flexWrap: 'wrap' }}>
            <div className="flex align-center gap-2" style={{ 
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              padding: '0.5rem 0.75rem',
              width: '300px'
            }}>
              <Search size={16} className="text-muted" />
              <input 
                type="text" 
                placeholder="Search merchant or category..." 
                className="w-full"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                style={{ 
                  background: 'none', 
                  border: 'none', 
                  outline: 'none', 
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem'
                }}
              />
            </div>
            
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Showing {filteredTxs.length} entries
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Account / Card</th>
                  <th>Status</th>
                  <th>Receipt</th>
                  <th>Amount</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTxs.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-secondary)' }}>
                      No transactions recorded. Click "Record Transaction" or "Scan Receipt" to begin.
                    </td>
                  </tr>
                ) : (
                  filteredTxs.map((t) => (
                    <tr key={t.id}>
                      <td>{t.date}</td>
                      <td style={{ fontWeight: 600 }}>{t.description}</td>
                      <td>
                        <span style={{ 
                          fontSize: '0.8rem', 
                          padding: '2px 6px', 
                          backgroundColor: 'var(--bg-tertiary)', 
                          borderRadius: '4px',
                          border: '1px solid var(--border-color)'
                        }}>
                          {t.category}
                        </span>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.85rem', display: 'flex', alignCenter: true, gap: '0.25rem' }}>
                          {t.paymentMethod === 'Credit Card' ? (
                            <CreditCard size={14} className="text-danger" />
                          ) : (
                            <DollarSign size={14} className="text-accent" />
                          )}
                          {t.paymentMethod}
                        </span>
                      </td>
                      <td>
                        <span style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.8rem' }}>
                          {t.status === 'Posted' || t.status === 'cleared' ? (
                            <span className="flex align-center gap-1 text-success">
                              <CheckCircle size={14} className="text-accent" />
                              <span>Posted</span>
                            </span>
                          ) : t.status === 'Scheduled' ? (
                            <span className="flex align-center gap-1 text-primary-color">
                              <Clock size={14} className="text-primary-color" />
                              <span>Scheduled</span>
                            </span>
                          ) : (
                            <span className="flex align-center gap-1 text-warning">
                              <Clock size={14} className="text-warning" />
                              <span>Pending</span>
                            </span>
                          )}
                          {(t.postedDate || (t.status === 'Posted' && t.date)) && (
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              Post Date: {t.postedDate || t.date}
                            </span>
                          )}
                        </span>
                      </td>
                      <td>
                        {t.receiptImage ? (
                          <button 
                            className="btn btn-outline" 
                            onClick={() => {
                              setPreviewImage(t.receiptImage);
                              setIsImagePreviewOpen(true);
                            }}
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', gap: '0.25rem' }}
                          >
                            <Eye size={12} />
                            <span>View</span>
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>None</span>
                        )}
                      </td>
                      <td style={{ 
                        fontWeight: 700, 
                        color: t.type === 'income' ? 'var(--accent)' : 'var(--text-primary)'
                      }}>
                        {t.type === 'expense' ? '-' : '+'}{formatCurrency(t.amount)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="flex justify-end gap-1">
                          <button 
                            className="modal-close" 
                            onClick={() => handleOpenEdit(t)}
                            style={{ color: 'var(--text-secondary)', padding: '4px' }}
                            title="Edit transaction"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button 
                            className="modal-close" 
                            onClick={() => deleteRecord('transactions', t.id)}
                            style={{ color: 'var(--danger)', padding: '4px' }}
                            title="Delete transaction"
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

      {/* Record Transaction Modal */}
      <Modal
        isOpen={isManualModalOpen}
        onClose={() => {
          setIsManualModalOpen(false);
          resetManualForm();
        }}
        title={editingTransaction ? "Edit Transaction" : "Record Transaction"}
      >
        <form onSubmit={handleSaveManual}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Transaction Type</label>
              <select className="form-select" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="expense">Expense (Money Out)</option>
                <option value="income">Income (Money In)</option>
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Account / Card</label>
              <select className="form-select" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="Checking">Checking Account</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Cash">Cash on Hand</option>
                <option value="Savings">Savings Reserve</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Merchant / Description</label>
            <input 
              type="text" 
              className="form-input" 
              placeholder="e.g. Costco, Chevron Gas"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Amount ($)</label>
              <input 
                type="number" 
                step="0.01"
                className="form-input" 
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Transaction Date</label>
              <input 
                type="date" 
                className="form-input" 
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Budget Category Link</label>
              <select 
                className="form-select" 
                value={budgetId} 
                onChange={(e) => setBudgetId(e.target.value)}
                disabled={type === 'income'}
              >
                <option value="">No Budget Link</option>
                {buckets.map(b => (
                  <option key={b.id} value={b.id}>{b.name} ({b.category || 'General'})</option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="Posted">Posted (Completed & Reconciled)</option>
                <option value="Pending">Pending (Authorized / Processing)</option>
                <option value="Scheduled">Scheduled (Future Bill / Auto-Pay)</option>
              </select>
            </div>
          </div>

          {/* Conditional Posted Date requirement when status is Posted */}
          {status === 'Posted' && (
            <div className="form-group" style={{ marginTop: '1rem' }}>
              <label className="form-label">Posted Date (Required for Statement Reconciliation)</label>
              <input 
                type="date" 
                className="form-input" 
                value={postedDate}
                onChange={(e) => setPostedDate(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group" style={{ flexDirection: 'row', alignCenter: true, gap: '0.5rem', marginBottom: '1.5rem' }}>
            <input 
              type="checkbox" 
              id="isLiability" 
              checked={isLiabilityPayment}
              onChange={(e) => setIsLiabilityPayment(e.target.checked)}
              style={{ width: '18px', height: '18px', cursor: 'pointer' }}
            />
            <label htmlFor="isLiability" style={{ fontSize: '0.85rem', cursor: 'pointer', color: 'var(--text-secondary)' }}>
              Mark as credit card / loan payment (clears outstanding balance)
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => { setIsManualModalOpen(false); resetManualForm(); }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingTransaction ? "Save Changes" : "Confirm & Save"}
            </button>
          </div>
        </form>
      </Modal>

      {/* OCR Modal */}
      <Modal
        isOpen={isOcrModalOpen}
        onClose={() => {
          setIsOcrModalOpen(false);
          setOcrImageBase64(null);
        }}
        title="OCR Receipt Verification Screen"
      >
        <form onSubmit={handleSaveOcr}>
          <div style={{ display: 'flex', gap: '1.5rem', flexDirection: 'column' }}>
            {ocrImageBase64 && (
              <div style={{ 
                width: '100%', 
                maxHeight: '180px', 
                overflow: 'hidden', 
                borderRadius: '8px', 
                border: '1px solid var(--border-color)',
                textAlign: 'center',
                backgroundColor: '#000'
              }}>
                <img 
                  src={ocrImageBase64} 
                  alt="Scanned receipt thumbnail" 
                  style={{ maxHeight: '180px', objectFit: 'contain' }}
                />
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label">Scanned Merchant Name</label>
                <input 
                  type="text" 
                  className="form-input"
                  value={ocrMerchant}
                  onChange={(e) => setOcrMerchant(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Total Amount ($)</label>
                  <input 
                    type="number" 
                    step="0.01"
                    className="form-input"
                    value={ocrAmount}
                    onChange={(e) => setOcrAmount(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Scanned Date</label>
                  <input 
                    type="date" 
                    className="form-input"
                    value={ocrDate}
                    onChange={(e) => setOcrDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Link to Budget Category</label>
                <select 
                  className="form-select"
                  value={ocrBudgetId}
                  onChange={(e) => setOcrBudgetId(e.target.value)}
                  required
                >
                  <option value="">Select category...</option>
                  {buckets.map(b => (
                    <option key={b.id} value={b.id}>{b.name} ({b.category || 'General'})</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2" style={{ marginTop: '1.5rem' }}>
            <button 
              type="button" 
              className="btn btn-secondary" 
              onClick={() => {
                setIsOcrModalOpen(false);
                setOcrImageBase64(null);
              }}
            >
              Discard
            </button>
            <button type="submit" className="btn btn-primary">
              Verify & Log Expense
            </button>
          </div>
        </form>
      </Modal>

      {/* Image Preview Modal */}
      <Modal
        isOpen={isImagePreviewOpen}
        onClose={() => setIsImagePreviewOpen(false)}
        title="Receipt Attachment Preview"
      >
        <div style={{ width: '100%', textAlign: 'center', backgroundColor: '#000', borderRadius: '8px', padding: '1rem' }}>
          <img 
            src={previewImage} 
            alt="Receipt attachment" 
            style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }}
          />
        </div>
      </Modal>
    </div>
  );
};
