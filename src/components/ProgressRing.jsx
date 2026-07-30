import React from 'react';

export const ProgressRing = ({ 
  value = 0, 
  max = 100, 
  size = 180, 
  strokeWidth = 10, 
  label = '', 
  centerValue = null,
  colorType = 'primary' 
}) => {
  const radius = (size / 2) - strokeWidth;
  const circumference = 2 * Math.PI * radius;
  
  // Guard values
  const safeValue = Math.max(0, Math.min(value, max));
  const percentage = max > 0 ? (safeValue / max) * 100 : 0;
  
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  // Color classes mapping
  const fillClass = `gauge-fill-${colorType}`;

  return (
    <div className="gauge-container" style={{ width: size, height: size }}>
      <svg className="gauge-svg" width={size} height={size}>
        {/* Background Track */}
        <circle
          className="gauge-bg"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        {/* Active Fill Ring */}
        <circle
          className={`gauge-fill ${fillClass}`}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
        />
      </svg>
      <div className="gauge-text">
        <span className="gauge-value">
          {centerValue !== null ? centerValue : `${Math.round(percentage)}%`}
        </span>
        {label && <span className="gauge-label">{label}</span>}
      </div>
    </div>
  );
};
