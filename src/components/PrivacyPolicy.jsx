import React from 'react';

export const PrivacyPolicy = () => {
  return (
    <div style={{ fontFamily: 'var(--font-body)', color: 'var(--text-primary)', lineHeight: '1.6', fontSize: '0.9rem' }}>
      <h3 style={{ fontSize: '1.25rem', marginBottom: '1rem', color: 'var(--primary)' }}>Budget Trail Privacy Policy</h3>
      <p style={{ marginBottom: '1rem' }}>
        At <strong>Budget Trail</strong>, your privacy and data security are our highest priorities. This policy outlines how we handle your data in compliance with US privacy regulations, including the CCPA.
      </p>
      
      <h4 style={{ fontSize: '1rem', marginTop: '1.5rem', marginBottom: '0.5rem' }}>1. Zero-PII Collection</h4>
      <p style={{ marginBottom: '1rem' }}>
        Budget Trail is designed with a "Zero Personally Identifiable Information (PII)" architecture. We do not require, collect, or store your real name, address, or banking credentials. When using the app in local mode, no data ever leaves your device.
      </p>

      <h4 style={{ fontSize: '1rem', marginTop: '1.5rem', marginBottom: '0.5rem' }}>2. Data Storage & Syncing</h4>
      <p style={{ marginBottom: '1rem' }}>
        By default, all your financial records, budgets, and settings are stored locally on your device using encrypted browser storage (IndexedDB/Local Storage). If you choose to enable Cloud Sync for collaboration, your data is securely synced to our cloud database. You retain full control and can delete this data at any time.
      </p>

      <h4 style={{ fontSize: '1rem', marginTop: '1.5rem', marginBottom: '0.5rem' }}>3. Your Data Rights (CCPA/CPRA)</h4>
      <p style={{ marginBottom: '1rem' }}>
        You have the right to access, export, and delete your data. Use the "Data Management" section in your Settings to export your records in a machine-readable format or permanently wipe all local data. Once deleted, this action cannot be reversed.
      </p>

      <h4 style={{ fontSize: '1rem', marginTop: '1.5rem', marginBottom: '0.5rem' }}>4. Analytics and Tracking</h4>
      <p style={{ marginBottom: '1rem' }}>
        We do not sell your data. We do not use third-party advertising trackers. Any crash reporting or analytics collected are strictly anonymized and used solely to improve the app experience.
      </p>
    </div>
  );
};
