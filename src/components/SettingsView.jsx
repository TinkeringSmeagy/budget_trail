import React from 'react';
import { useApp } from '../context/AppContext';
import { 
  Sun, 
  Moon, 
  Eye, 
  Type, 
  ZapOff, 
  Check, 
  Shield, 
  Palette,
  Maximize2
} from 'lucide-react';

export const SettingsView = () => {
  const { 
    theme, 
    setTheme, 
    colorBlindMode, 
    setColorBlindMode, 
    dyslexicFont, 
    setDyslexicFont, 
    fontSize, 
    setFontSize, 
    reducedMotion, 
    setReducedMotion 
  } = useApp();

  const themes = [
    { id: 'dark', label: 'Dark Mode', description: 'Sleek dark theme for easy low-light viewing', icon: Moon },
    { id: 'light', label: 'Light Mode', description: 'Clean, high-brightness daytime appearance', icon: Sun },
    { id: 'high-contrast', label: 'High Contrast (WCAG AAA)', description: 'Maximum black & yellow high-visibility contrast', icon: Eye }
  ];

  const colorBlindOptions = [
    { id: 'none', label: 'Standard Colors', sub: 'Default vibrant color scheme' },
    { id: 'deuteranopia', label: 'Green-Blind (Deuteranopia)', sub: 'Blue & Amber contrast focus' },
    { id: 'protanopia', label: 'Red-Blind (Protanopia)', sub: 'High-contrast Cobalt & Orange' },
    { id: 'tritanopia', label: 'Blue-Yellow-Blind (Tritanopia)', sub: 'Teal & Magenta emphasis' },
    { id: 'monochromacy', label: 'Monochrome (Grayscale)', sub: 'Pattern & shape-only indicators' }
  ];

  const fontSizes = [
    { id: 'normal', label: 'Standard (100%)' },
    { id: 'large', label: 'Large (115%)' },
    { id: 'xlarge', label: 'Extra Large (130%)' }
  ];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Settings & Accessibility</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Personalize your display, reading comfort, color palettes, and motion safety preferences.
        </p>
      </div>

      <div className="dashboard-grid">
        {/* Visual Theme Selection */}
        <div className="glass-card col-6 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <Palette size={20} className="text-primary-color" />
              <span>Visual Theme</span>
            </h3>
            
            <div className="flex flex-col gap-3">
              {themes.map((t) => {
                const Icon = t.icon;
                const isSelected = theme === t.id;
                return (
                  <div 
                    key={t.id}
                    onClick={() => setTheme(t.id)}
                    style={{ 
                      padding: '1rem', 
                      borderRadius: '10px', 
                      border: `2px solid ${isSelected ? 'var(--primary)' : 'var(--border-color)'}`,
                      backgroundColor: isSelected ? 'var(--primary-glow)' : 'var(--bg-secondary)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div className="flex align-center gap-3">
                      <div style={{ 
                        padding: '0.5rem', 
                        borderRadius: '8px', 
                        backgroundColor: 'var(--bg-tertiary)',
                        color: 'var(--primary)'
                      }}>
                        <Icon size={20} />
                      </div>
                      <div>
                        <span style={{ fontWeight: 600, fontSize: '0.95rem', display: 'block' }}>{t.label}</span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{t.description}</span>
                      </div>
                    </div>
                    {isSelected && <Check size={20} className="text-primary-color" />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Color-Blindness & Palette Filters */}
        <div className="glass-card col-6 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <Eye size={20} className="text-accent" />
              <span>Color-Blindness & Vision Support</span>
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Select a color palette tailored to your visual needs. All status badges use icons and text in addition to color.
            </p>

            <div className="flex flex-col gap-2">
              {colorBlindOptions.map((cb) => {
                const isSelected = colorBlindMode === cb.id;
                return (
                  <div 
                    key={cb.id}
                    onClick={() => setColorBlindMode(cb.id)}
                    style={{ 
                      padding: '0.75rem 1rem', 
                      borderRadius: '8px', 
                      border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border-color)'}`,
                      backgroundColor: isSelected ? 'var(--accent-glow)' : 'var(--bg-secondary)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div>
                      <span style={{ fontSize: '0.875rem', fontWeight: 600, display: 'block' }}>{cb.label}</span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{cb.sub}</span>
                    </div>
                    {isSelected && <Check size={18} className="text-accent" />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Typography & Dyslexia Support */}
        <div className="glass-card col-6">
          <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
            <Type size={20} className="text-primary-color" />
            <span>Reading & Font Customization</span>
          </h3>

          <div className="flex flex-col gap-4">
            {/* Dyslexia Font Toggle */}
            <div style={{ 
              padding: '1rem', 
              borderRadius: '8px', 
              backgroundColor: 'var(--bg-secondary)', 
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: '0.9rem', display: 'block' }}>Dyslexia-Friendly Font</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Applies high-readability font with increased letter spacing.
                </span>
              </div>
              <button 
                className={`btn ${dyslexicFont ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setDyslexicFont(!dyslexicFont)}
                style={{ padding: '0.5rem 1rem' }}
              >
                {dyslexicFont ? "Enabled" : "Disabled"}
              </button>
            </div>

            {/* Font Size Scale Selector */}
            <div>
              <label className="form-label" style={{ marginBottom: '0.5rem', display: 'block' }}>
                Text Scale & Size
              </label>
              <div className="flex gap-2 w-full">
                {fontSizes.map((f) => (
                  <button 
                    key={f.id}
                    className={`btn ${fontSize === f.id ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setFontSize(f.id)}
                    style={{ flex: 1, padding: '0.6rem 0.5rem', fontSize: '0.8rem' }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Seizure & Reduced Motion Controls */}
        <div className="glass-card col-6 flex flex-col justify-between">
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignCenter: true, gap: '0.5rem' }}>
              <ZapOff size={20} className="text-warning" />
              <span>Seizure & Motion Safety</span>
            </h3>

            <div style={{ 
              padding: '1rem', 
              borderRadius: '8px', 
              backgroundColor: 'var(--bg-secondary)', 
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1rem'
            }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: '0.9rem', display: 'block' }}>Reduced Motion Mode</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Freezes all spinning icons, pulse animations, and page transitions for seizure safety.
                </span>
              </div>
              <button 
                className={`btn ${reducedMotion ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setReducedMotion(!reducedMotion)}
                style={{ padding: '0.5rem 1rem' }}
              >
                {reducedMotion ? "Enabled" : "Disabled"}
              </button>
            </div>

            {/* Live Accessibility Preview Card */}
            <div style={{ 
              padding: '1rem', 
              borderRadius: '8px', 
              backgroundColor: 'var(--bg-tertiary)',
              border: '1px dashed var(--border-color)'
            }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.5rem' }}>
                Live Accessibility Preview
              </span>
              <div className="flex align-center justify-between">
                <div>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem', display: 'block' }}>
                    Everyday Living Budget
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    $1,450.00 spent of $2,000.00
                  </span>
                </div>
                <span className="badge badge-success">Cleared</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
