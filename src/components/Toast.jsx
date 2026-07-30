import React from 'react';
import { useApp } from '../context/AppContext';
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react';

export const ToastContainer = () => {
  const { toasts, removeToast } = useApp();

  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          <div className="flex gap-2 align-center w-full">
            {t.type === 'success' && <CheckCircle size={18} className="text-success" />}
            {t.type === 'error' && <AlertCircle size={18} className="text-danger" />}
            {t.type === 'info' && <Info size={18} className="text-primary-color" />}
            
            <div className="toast-message">{t.message}</div>
            
            <button 
              className="modal-close" 
              onClick={() => removeToast(t.id)}
              style={{ padding: '2px', marginLeft: 'auto' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
