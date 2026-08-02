import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Environment variables for Firebase config
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

let app;
let auth;
let db;
let isMock = true;

// Verify if config is complete
const isConfigComplete = firebaseConfig.apiKey && firebaseConfig.projectId;

if (isConfigComplete) {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    auth = getAuth(app);
    db = getFirestore(app);
    isMock = false;
    console.log("Firebase initialized successfully. Running in Cloud sync mode.");
  } catch (error) {
    console.error("Firebase initialization failed, falling back to mock database:", error);
    isMock = true;
  }
} else {
  console.log("Firebase configuration keys missing. Running in local-only mock mode.");
  isMock = true;
}

// ---------------- INDEXEDDB PERSISTENCE FALLBACK ENGINE ----------------
const DB_NAME = 'BudgetTrailDB';
const DB_VERSION = 1;

const openDB = () => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('store')) {
        db.createObjectStore('store');
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = () => resolve(null);
  });
};

export const idbStorage = {
  getItem: async (key) => {
    try {
      const db = await openDB();
      if (!db) return null;
      return new Promise((resolve) => {
        const tx = db.transaction('store', 'readonly');
        const store = tx.objectStore('store');
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  },
  setItem: async (key, val) => {
    try {
      const db = await openDB();
      if (!db) return;
      const tx = db.transaction('store', 'readwrite');
      const store = tx.objectStore('store');
      store.put(val, key);
    } catch (e) {
      console.error("IndexedDB write failed:", e);
    }
  },
  removeItem: async (key) => {
    try {
      const db = await openDB();
      if (!db) return;
      const tx = db.transaction('store', 'readwrite');
      const store = tx.objectStore('store');
      store.delete(key);
    } catch (e) {
      console.error("IndexedDB delete failed:", e);
    }
  }
};

// ---------------- MOCK OFFLINE DATABASE ENGINE (LOCAL STORAGE) ----------------
const mockStorage = {
  getItem: (key) => {
    try {
      let data = localStorage.getItem(key);
      if (!data && key.startsWith('budget_trail_')) {
        // Fallback to legacy key if present
        const legacyKey = key.replace('budget_trail_', 'aegis_');
        data = localStorage.getItem(legacyKey);
      }
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },
  setItem: (key, val) => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      console.error("LocalStorage save error:", e);
    }
    // Asynchronously mirror to IndexedDB for persistent backup
    idbStorage.setItem(key, val);
  }
};

// Initial local storage seeds if empty (checks IndexedDB backup first)
const initializeLocalStorage = async () => {
  const collections = ['users', 'budgets', 'buckets', 'transactions', 'income_sources', 'savings_goals'];
  
  // 1. Check if IndexedDB has backup data for empty LocalStorage keys
  for (const col of collections) {
    const key = `budget_trail_${col}`;
    if (!mockStorage.getItem(key)) {
      const backup = await idbStorage.getItem(key);
      if (backup && Array.isArray(backup) && backup.length > 0) {
        mockStorage.setItem(key, backup);
      }
    }
  }

  // 2. Only seed defaults if STILL empty after checking IndexedDB backup
  if (!mockStorage.getItem('budget_trail_users')) {
    const defaultUsers = [{ uid: 'alpha-tester', email: 'alpha@budgettrail.com', displayName: 'Alpha Tester' }];
    mockStorage.setItem('budget_trail_users', defaultUsers);
  }
  if (!mockStorage.getItem('budget_trail_budgets')) {
    const defaultBudgets = [{
      id: 'main-budget',
      name: 'Personal & Spouse Budget',
      ownerId: 'alpha-tester',
      collaborators: { 'spouse-tester': 'write' },
      createdAt: new Date().toISOString()
    }];
    mockStorage.setItem('budget_trail_budgets', defaultBudgets);
  }
  if (!mockStorage.getItem('budget_trail_buckets')) {
    const defaultBuckets = [
      { id: 'b1', name: 'Housing & Rent', category: 'Housing', itemType: 'standalone_bill', dueDate: '1st of month', gracePeriodDays: 5, scheduledPaymentDate: '2026-08-01', isPaid: true, budgetedAmount: 2000, actualSpend: 2000, sortOrder: 0, budgetId: 'main-budget' },
      { id: 'b2', name: 'Groceries & Household', category: 'Groceries', itemType: 'variable_spend', dueDate: '', gracePeriodDays: 0, scheduledPaymentDate: '', isPaid: false, budgetedAmount: 600, actualSpend: 142.50, sortOrder: 1, budgetId: 'main-budget' },
      { id: 'b3', name: 'Electric & Power', category: 'Utilities', itemType: 'standalone_bill', dueDate: '15th of month', gracePeriodDays: 3, scheduledPaymentDate: '2026-08-14', isPaid: false, budgetedAmount: 250, actualSpend: 0, sortOrder: 2, budgetId: 'main-budget' },
      { id: 'b4', name: 'Emergency Savings Reserve', category: 'Savings & Investments', itemType: 'variable_spend', dueDate: '', gracePeriodDays: 0, scheduledPaymentDate: '', isPaid: false, budgetedAmount: 500, actualSpend: 0, sortOrder: 3, budgetId: 'main-budget' },
      { id: 'b5', name: 'Credit Card Minimums', category: 'Credit Cards', itemType: 'standalone_bill', dueDate: '20th of month', gracePeriodDays: 2, scheduledPaymentDate: '2026-08-18', isPaid: false, budgetedAmount: 300, actualSpend: 0, sortOrder: 4, budgetId: 'main-budget' },
      { id: 'b6', name: 'Auto Fuel & Maintenance', category: 'Auto Expenses', itemType: 'variable_spend', dueDate: '', gracePeriodDays: 0, scheduledPaymentDate: '', isPaid: false, budgetedAmount: 250, actualSpend: 0, sortOrder: 5, budgetId: 'main-budget' },
      { id: 'b7', name: 'Medical & Healthcare', category: 'Healthcare', itemType: 'variable_spend', dueDate: '', gracePeriodDays: 0, scheduledPaymentDate: '', isPaid: false, budgetedAmount: 200, actualSpend: 0, sortOrder: 6, budgetId: 'main-budget' }
    ];
    mockStorage.setItem('budget_trail_buckets', defaultBuckets);
  }
  if (!mockStorage.getItem('budget_trail_transactions')) {
    const defaultTxs = [
      {
        id: 't1',
        budgetId: 'b1',
        date: new Date().toISOString().split('T')[0],
        description: 'Monthly Apartment Rent',
        amount: 2000,
        type: 'expense',
        status: 'Posted',
        postedDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'Checking',
        category: 'Housing',
        isLiabilityPayment: true,
        budgetIdRef: 'main-budget'
      },
      {
        id: 't2',
        budgetId: 'b2',
        date: new Date().toISOString().split('T')[0],
        description: 'Supermarket Grocery Purchase',
        amount: 142.50,
        type: 'expense',
        status: 'Posted',
        postedDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'Credit Card',
        category: 'Groceries',
        isLiabilityPayment: false,
        budgetIdRef: 'main-budget'
      }
    ];
    mockStorage.setItem('budget_trail_transactions', defaultTxs);
  }
  if (!mockStorage.getItem('budget_trail_income_sources')) {
    const defaultIncome = [
      {
        id: 'i1',
        name: 'Full Time Salary',
        type: 'recurring',
        category: 'payroll',
        amountType: 'fixed',
        amount: 3200,
        hourlyWage: null,
        hoursPerWeek: null,
        frequency: 'biweekly',
        nextPayDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        isActive: true,
        budgetId: 'main-budget'
      }
    ];
    mockStorage.setItem('budget_trail_income_sources', defaultIncome);
  }
  if (!mockStorage.getItem('budget_trail_savings_goals')) {
    const defaultSavings = [
      {
        id: 's1',
        name: '3-Month Emergency Fund',
        targetAmount: 10000,
        currentAmount: 3500,
        targetDate: '2026-12-31',
        category: 'emergency',
        budgetId: 'main-budget'
      }
    ];
    mockStorage.setItem('budget_trail_savings_goals', defaultSavings);
  }
};

if (isMock) {
  initializeLocalStorage();
}

// Unified Local/Cloud Database Operations Wrapper
export const dbOps = {
  // Authentication Mock
  loginMock: (email, password) => {
    const users = mockStorage.getItem('budget_trail_users') || [];
    const user = users.find(u => u.email === email);
    if (user) {
      mockStorage.setItem('budget_trail_current_user', user);
      return { user };
    }
    // Auto register for testing if not found
    const newUser = { uid: 'uid-' + Math.random().toString(36).substr(2, 9), email, displayName: email.split('@')[0] };
    users.push(newUser);
    mockStorage.setItem('budget_trail_users', users);
    mockStorage.setItem('budget_trail_current_user', newUser);
    return { user: newUser };
  },

  logoutMock: () => {
    mockStorage.setItem('budget_trail_current_user', null);
  },

  getCurrentUserMock: () => {
    return mockStorage.getItem('budget_trail_current_user') || { uid: 'alpha-tester', email: 'alpha@budgettrail.com', displayName: 'Alpha Tester' };
  },

  // Generic Data CRUD Wrappers
  getCollection: async (collectionName, budgetId) => {
    const key = `budget_trail_${collectionName}`;
    let allItems = mockStorage.getItem(key);
    if (!allItems) {
      allItems = await idbStorage.getItem(key) || [];
      if (allItems.length > 0) {
        mockStorage.setItem(key, allItems);
      }
    }
    return allItems.filter(item => item.budgetId === budgetId || item.budgetIdRef === budgetId || item.budgetId === undefined);
  },

  saveItem: async (collectionName, item) => {
    const key = `budget_trail_${collectionName}`;
    const allItems = mockStorage.getItem(key) || await idbStorage.getItem(key) || [];
    const index = allItems.findIndex(i => i.id === item.id);
    if (index >= 0) {
      allItems[index] = item;
    } else {
      allItems.push(item);
    }
    mockStorage.setItem(key, allItems);
    await idbStorage.setItem(key, allItems);
    return item;
  },

  deleteItem: async (collectionName, id) => {
    const key = `budget_trail_${collectionName}`;
    const allItems = mockStorage.getItem(key) || await idbStorage.getItem(key) || [];
    const filtered = allItems.filter(i => i.id !== id);
    mockStorage.setItem(key, filtered);
    await idbStorage.setItem(key, filtered);
    return true;
  }
};

export { auth, db, isMock };
