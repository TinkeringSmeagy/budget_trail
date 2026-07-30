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

// ---------------- MOCK OFFLINE DATABASE ENGINE (LOCAL STORAGE) ----------------
const mockStorage = {
  getItem: (key) => {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },
  setItem: (key, val) => {
    localStorage.setItem(key, JSON.stringify(val));
  }
};

// Initial local storage seeds if empty
const initializeLocalStorage = () => {
  if (!mockStorage.getItem('aegis_users')) {
    mockStorage.setItem('aegis_users', [
      { uid: 'alpha-tester', email: 'alpha@aegis.com', displayName: 'Alpha Tester' }
    ]);
  }
  if (!mockStorage.getItem('aegis_budgets')) {
    mockStorage.setItem('aegis_budgets', [
      {
        id: 'main-budget',
        name: 'Personal & Spouse Budget',
        ownerId: 'alpha-tester',
        collaborators: { 'spouse-tester': 'write' },
        createdAt: new Date().toISOString()
      }
    ]);
  }
  if (!mockStorage.getItem('aegis_buckets')) {
    mockStorage.setItem('aegis_buckets', [
      { id: 'b1', name: 'Housing & Rent', gaapCategory: 'operating', budgetedAmount: 2000, actualSpend: 0, budgetId: 'main-budget' },
      { id: 'b2', name: 'Groceries & Foods', gaapCategory: 'operating', budgetedAmount: 600, actualSpend: 0, budgetId: 'main-budget' },
      { id: 'b3', name: 'Electric & Utilities', gaapCategory: 'operating', budgetedAmount: 250, actualSpend: 0, budgetId: 'main-budget' },
      { id: 'b4', name: 'Emergency Savings Goal', gaapCategory: 'capex', budgetedAmount: 500, actualSpend: 0, budgetId: 'main-budget' },
      { id: 'b5', name: 'Credit Card minimums', gaapCategory: 'debt', budgetedAmount: 300, actualSpend: 0, budgetId: 'main-budget' },
      { id: 'b6', name: 'Side Hustle Tools', gaapCategory: 'cogs', budgetedAmount: 100, actualSpend: 0, budgetId: 'main-budget' },
      { id: 'b7', name: 'Estimated Self-Employment Tax', gaapCategory: 'tax', budgetedAmount: 400, actualSpend: 0, budgetId: 'main-budget' }
    ]);
  }
  if (!mockStorage.getItem('aegis_transactions')) {
    mockStorage.setItem('aegis_transactions', [
      {
        id: 't1',
        budgetId: 'b1',
        date: new Date().toISOString().split('T')[0],
        description: 'Monthly Apartment Rent',
        amount: 2000,
        type: 'expense',
        status: 'cleared',
        paymentMethod: 'Checking',
        category: 'Housing & Rent',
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
        status: 'cleared',
        paymentMethod: 'Credit Card',
        category: 'Groceries & Foods',
        isLiabilityPayment: false,
        budgetIdRef: 'main-budget'
      }
    ]);
  }
  if (!mockStorage.getItem('aegis_income_sources')) {
    mockStorage.setItem('aegis_income_sources', [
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
    ]);
  }
  if (!mockStorage.getItem('aegis_savings_goals')) {
    mockStorage.setItem('aegis_savings_goals', [
      {
        id: 's1',
        name: '3-Month Emergency Fund',
        targetAmount: 10000,
        currentAmount: 3500,
        targetDate: '2026-12-31',
        category: 'emergency',
        budgetId: 'main-budget'
      }
    ]);
  }
};

if (isMock) {
  initializeLocalStorage();
}

// Unified Local/Cloud Database Operations Wrapper
export const dbOps = {
  // Authentication Mock
  loginMock: (email, password) => {
    const users = mockStorage.getItem('aegis_users') || [];
    const user = users.find(u => u.email === email);
    if (user) {
      mockStorage.setItem('aegis_current_user', user);
      return { user };
    }
    // Auto register for testing if not found
    const newUser = { uid: 'uid-' + Math.random().toString(36).substr(2, 9), email, displayName: email.split('@')[0] };
    users.push(newUser);
    mockStorage.setItem('aegis_users', users);
    mockStorage.setItem('aegis_current_user', newUser);
    return { user: newUser };
  },

  logoutMock: () => {
    mockStorage.setItem('aegis_current_user', null);
  },

  getCurrentUserMock: () => {
    return mockStorage.getItem('aegis_current_user') || { uid: 'alpha-tester', email: 'alpha@aegis.com', displayName: 'Alpha Tester' };
  },

  // Generic Data CRUD Wrappers
  getCollection: async (collectionName, budgetId) => {
    if (!isMock) {
      // Cloud Firestore implementation here if needed (e.g. read subcollection)
      // Since this is the SDK setup, we will hook it up in AppContext.
    }
    // Return Local Storage Mock
    const key = `aegis_${collectionName}`;
    const allItems = mockStorage.getItem(key) || [];
    return allItems.filter(item => item.budgetId === budgetId || item.budgetIdRef === budgetId || item.budgetId === undefined);
  },

  saveItem: async (collectionName, item) => {
    const key = `aegis_${collectionName}`;
    const allItems = mockStorage.getItem(key) || [];
    const index = allItems.findIndex(i => i.id === item.id);
    if (index >= 0) {
      allItems[index] = item;
    } else {
      allItems.push(item);
    }
    mockStorage.setItem(key, allItems);
    return item;
  },

  deleteItem: async (collectionName, id) => {
    const key = `aegis_${collectionName}`;
    const allItems = mockStorage.getItem(key) || [];
    const filtered = allItems.filter(i => i.id !== id);
    mockStorage.setItem(key, filtered);
    return true;
  }
};

export { auth, db, isMock };
