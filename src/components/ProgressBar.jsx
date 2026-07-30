import React from 'react';

export const ProgressBar = ({ 
  value = 0, 
  max = 100, 
  label = '', 
  subLabel = '', 
  colorType = 'primary' 
}) => {
  const percentage = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  
  // Decide fill color based on utilization
  let fillBg = 'linear-gradient(90deg, var(--primary), var(--secondary))';
  if (colorType === 'accent') {
    fillBg = 'var(--accent)';
  } else if (colorType === 'danger' || percentage >= 100) {
    fillBg = 'var(--danger)';
  } else if (percentage >= 85) {
    fillBg = 'var(--warning)';
  }

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div className="flex justify-between align-center" style={{ marginBottom: '0.25rem' }}>
        <div>
          <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{label}</span>
          {subLabel && (
            <span style={{ 
              fontSize: '0.75rem', 
              color: 'var(--text-muted)', 
              marginLeft: '0.5rem',
              textTransform: 'uppercase'
            }}>
              {subLabel}
            </span>
          )}
        </div>
        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {formatCurrency(value)} <span style={{ color: 'var(--text-muted)' }}>/ {formatCurrency(max)}</span>
        </span>
      </div>
      <div className="progress-bar-container">
        <div 
          className="progress-bar-fill" 
          style={{ 
            width: `${percentage}%`,
            background: fillBg
          }}
        />
      </div>
    </div>
  );
};
