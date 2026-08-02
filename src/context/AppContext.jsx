import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth, db, isMock, dbOps } from '../firebase';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, onSnapshot, setDoc, deleteDoc } from 'firebase/firestore';

const AppContext = createContext();

export const useApp = () => useContext(AppContext);

export const AppProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeBudgetId, setActiveBudgetId] = useState('main-budget');
  const [activeBudget, setActiveBudget] = useState(null);
  
  // Selected Month for Filtering (YYYY-MM)
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().substring(0, 7));

  // Helper to read localStorage with fallback
  const getStoredItem = (key, defaultVal) => {
    const val = localStorage.getItem(key);
    if (val !== null) return val;
    const legacyVal = localStorage.getItem(key.replace('budget_trail_', 'aegis_'));
    return legacyVal !== null ? legacyVal : defaultVal;
  };

  // --- ACCESSIBILITY & THEME ENGINE STATE ---
  const [theme, setThemeState] = useState(() => getStoredItem('budget_trail_theme', 'dark'));
  const [colorBlindMode, setColorBlindModeState] = useState(() => getStoredItem('budget_trail_colorblind', 'none'));
  const [dyslexicFont, setDyslexicFontState] = useState(() => getStoredItem('budget_trail_dyslexic', 'false') === 'true');
  const [fontSize, setFontSizeState] = useState(() => getStoredItem('budget_trail_fontsize', 'normal'));
  const [reducedMotion, setReducedMotionState] = useState(() => getStoredItem('budget_trail_reduced_motion', 'false') === 'true');

  // Apply root document attributes whenever accessibility settings change
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-colorblind', colorBlindMode);
    document.documentElement.setAttribute('data-dyslexic', dyslexicFont ? 'true' : 'false');
    document.documentElement.setAttribute('data-fontsize', fontSize);
    document.documentElement.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false');
  }, [theme, colorBlindMode, dyslexicFont, fontSize, reducedMotion]);

  const setTheme = (val) => {
    setThemeState(val);
    localStorage.setItem('budget_trail_theme', val);
    addToast(`Theme set to ${val}`, "info");
  };

  const setColorBlindMode = (val) => {
    setColorBlindModeState(val);
    localStorage.setItem('budget_trail_colorblind', val);
    addToast(`Color mode updated (${val})`, "info");
  };

  const setDyslexicFont = (val) => {
    setDyslexicFontState(val);
    localStorage.setItem('budget_trail_dyslexic', val ? 'true' : 'false');
    addToast(val ? "Dyslexia font enabled" : "Standard font enabled", "info");
  };

  const setFontSize = (val) => {
    setFontSizeState(val);
    localStorage.setItem('budget_trail_fontsize', val);
    addToast(`Text scale set to ${val}`, "info");
  };

  const setReducedMotion = (val) => {
    setReducedMotionState(val);
    localStorage.setItem('budget_trail_reduced_motion', val ? 'true' : 'false');
    addToast(val ? "Reduced motion safety enabled" : "Standard animations enabled", "info");
  };

  // Configurable Starting Account Balances
  const [startingBalances, setStartingBalances] = useState(() => {
    try {
      const saved = getStoredItem('budget_trail_starting_balances', null);
      return saved ? JSON.parse(saved) : { checking: 5000, creditCard: -800, cash: 350, savings: 3500 };
    } catch {
      return { checking: 5000, creditCard: -800, cash: 350, savings: 3500 };
    }
  });

  // Data lists
  const [incomeSources, setIncomeSources] = useState([]);
  const [buckets, setBuckets] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [savingsGoals, setSavingsGoals] = useState([]);
  
  // Toasts
  const [toasts, setToasts] = useState([]);

  const addToast = (message, type = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      removeToast(id);
    }, 4000);
  };

  const removeToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const updateStartingBalances = (newBalances) => {
    setStartingBalances(newBalances);
    try {
      localStorage.setItem('budget_trail_starting_balances', JSON.stringify(newBalances));
      addToast("Starting account balances updated", "success");
    } catch (e) {
      console.error("Failed to save starting balances:", e);
    }
  };

  // Auth Handler
  useEffect(() => {
    if (isMock) {
      const user = dbOps.getCurrentUserMock();
      setCurrentUser(user);
      if (user && user.uid && user.uid !== 'alpha-tester') {
        setActiveBudgetId(`budget_${user.uid}`);
      } else {
        setActiveBudgetId('main-budget');
      }
      setLoading(false);
    } else {
      const unsubscribe = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
        if (user && user.uid) {
          setActiveBudgetId(`budget_${user.uid}`);
        } else {
          setActiveBudgetId('main-budget');
        }
        setLoading(false);
      });
      return unsubscribe;
    }
  }, []);

  // Syncing budgets and budget lists
  useEffect(() => {
    if (!currentUser) return;
    
    let unsubscribes = [];

    const loadLocalData = async () => {
      const budgetList = await dbOps.getCollection('budgets', activeBudgetId);
      if (budgetList.length > 0) {
        setActiveBudget(budgetList[0]);
      } else {
        const initialBudget = {
          id: activeBudgetId,
          name: `${currentUser.displayName || 'User'}'s Vault Budget`,
          ownerId: currentUser.uid,
          collaborators: {},
          createdAt: new Date().toISOString()
        };
        await dbOps.saveItem('budgets', initialBudget);
        setActiveBudget(initialBudget);
      }
      
      const sources = await dbOps.getCollection('income_sources', activeBudgetId);
      setIncomeSources(sources);
      
      const bks = await dbOps.getCollection('buckets', activeBudgetId);
      setBuckets(bks);
      
      const txs = await dbOps.getCollection('transactions', activeBudgetId);
      setTransactions(txs.sort((a,b) => new Date(b.date) - new Date(a.date)));
      
      const goals = await dbOps.getCollection('savings_goals', activeBudgetId);
      setSavingsGoals(goals);
    };

    if (isMock) {
      loadLocalData();
    } else {
      try {
        const budgetRef = doc(db, 'budgets', activeBudgetId);
        const unsubBudget = onSnapshot(budgetRef, (docSnap) => {
          if (docSnap.exists()) {
            setActiveBudget(docSnap.data());
          } else {
            setDoc(budgetRef, {
              id: activeBudgetId,
              name: `${currentUser.displayName || 'User'}'s Vault Budget`,
              ownerId: currentUser.uid,
              collaborators: {},
              createdAt: new Date().toISOString()
            });
          }
        });
        unsubscribes.push(unsubBudget);

        const setupSubcollectionListener = (subName, setter) => {
          const colRef = collection(db, 'budgets', activeBudgetId, subName);
          return onSnapshot(colRef, (querySnap) => {
            const list = [];
            querySnap.forEach((doc) => {
              list.push({ id: doc.id, ...doc.data() });
            });
            if (subName === 'transactions') {
              list.sort((a,b) => new Date(b.date) - new Date(a.date));
            }
            setter(list);
          });
        };

        unsubscribes.push(setupSubcollectionListener('income_sources', setIncomeSources));
        unsubscribes.push(setupSubcollectionListener('buckets', setBuckets));
        unsubscribes.push(setupSubcollectionListener('transactions', setTransactions));
        unsubscribes.push(setupSubcollectionListener('savings_goals', setSavingsGoals));
      } catch (err) {
        console.error("Firestore sync failed, loading fallback local data:", err);
        loadLocalData();
      }
    }

    return () => {
      unsubscribes.forEach(unsub => unsub());
    };
  }, [currentUser, activeBudgetId]);

  const login = async (email, password) => {
    setLoading(true);
    try {
      if (isMock) {
        const res = dbOps.loginMock(email, password);
        setCurrentUser(res.user);
        if (res.user && res.user.uid && res.user.uid !== 'alpha-tester') {
          setActiveBudgetId(`budget_${res.user.uid}`);
        } else {
          setActiveBudgetId('main-budget');
        }
        addToast("Logged in successfully (offline local mode)", "success");
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        addToast("Logged in to Budget Trail Cloud", "success");
      }
    } catch (error) {
      addToast(error.message, "error");
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    if (isMock) {
      dbOps.logoutMock();
      setCurrentUser(null);
      addToast("Logged out of offline profile", "info");
    } else {
      await signOut(auth);
      addToast("Logged out of Budget Trail Cloud", "info");
    }
  };

  const saveRecord = async (collectionName, record) => {
    const isEdit = Boolean(record.id);
    const id = record.id || Math.random().toString(36).substring(2, 9);
    const enrichedRecord = { 
      ...record, 
      id,
      budgetId: record.budgetId || activeBudgetId,
      budgetIdRef: activeBudgetId
    };
    
    if (isMock) {
      await dbOps.saveItem(collectionName, enrichedRecord);
      if (collectionName === 'income_sources') {
        setIncomeSources(prev => {
          const idx = prev.findIndex(i => i.id === id);
          if (idx >= 0) {
            const updated = [...prev];
            updated[idx] = enrichedRecord;
            return updated;
          }
          return [...prev, enrichedRecord];
        });
      } else if (collectionName === 'buckets') {
        setBuckets(prev => {
          const idx = prev.findIndex(i => i.id === id);
          if (idx >= 0) {
            const updated = [...prev];
            updated[idx] = enrichedRecord;
            return updated;
          }
          return [...prev, enrichedRecord];
        });
      } else if (collectionName === 'transactions') {
        setTransactions(prev => {
          const idx = prev.findIndex(i => i.id === id);
          let newTxs = [...prev];
          if (idx >= 0) {
            newTxs[idx] = enrichedRecord;
          } else {
            newTxs.push(enrichedRecord);
          }
          return newTxs.sort((a,b) => new Date(b.date) - new Date(a.date));
        });
      } else if (collectionName === 'savings_goals') {
        setSavingsGoals(prev => {
          const idx = prev.findIndex(i => i.id === id);
          if (idx >= 0) {
            const updated = [...prev];
            updated[idx] = enrichedRecord;
            return updated;
          }
          return [...prev, enrichedRecord];
        });
      }
    } else {
      const docRef = doc(db, 'budgets', activeBudgetId, collectionName, id);
      await setDoc(docRef, enrichedRecord, { merge: true });
    }
    
    addToast(`${collectionName.replace('_', ' ')} ${isEdit ? 'updated' : 'saved'}`, "success");
    return enrichedRecord;
  };

  const deleteRecord = async (collectionName, id) => {
    if (isMock) {
      await dbOps.deleteItem(collectionName, id);
      if (collectionName === 'income_sources') {
        setIncomeSources(prev => prev.filter(i => i.id !== id));
      } else if (collectionName === 'buckets') {
        setBuckets(prev => prev.filter(i => i.id !== id));
      } else if (collectionName === 'transactions') {
        setTransactions(prev => prev.filter(i => i.id !== id));
      } else if (collectionName === 'savings_goals') {
        setSavingsGoals(prev => prev.filter(i => i.id !== id));
      }
    } else {
      const docRef = doc(db, 'budgets', activeBudgetId, collectionName, id);
      await deleteDoc(docRef);
    }
    addToast("Item deleted", "info");
  };

  // --- Dynamic Financial Calculations & Intelligence ---
  
  const getAccountBalances = () => {
    let checking = Number(startingBalances.checking || 0);
    let creditCard = Number(startingBalances.creditCard || 0);
    let cash = Number(startingBalances.cash || 0);
    let savings = Number(startingBalances.savings || 0);

    transactions.forEach(tx => {
      const amount = Number(tx.amount || 0);
      if (tx.type === 'income') {
        if (tx.paymentMethod === 'Checking') checking += amount;
        else if (tx.paymentMethod === 'Cash') cash += amount;
        else if (tx.paymentMethod === 'Savings') savings += amount;
      } else { // expense
        if (tx.paymentMethod === 'Checking') checking -= amount;
        else if (tx.paymentMethod === 'Credit Card') creditCard -= amount;
        else if (tx.paymentMethod === 'Cash') cash -= amount;
        else if (tx.paymentMethod === 'Savings') savings -= amount;

        if (tx.isLiabilityPayment && tx.paymentMethod === 'Checking') {
          creditCard += amount;
        }
      }
    });

    return { checking, creditCard, cash, savings };
  };

  const getBucketSpend = (targetMonth = selectedMonth) => {
    const map = {};
    buckets.forEach(b => { map[b.id] = 0; });
    
    transactions.forEach(tx => {
      if (tx.type === 'expense' && tx.budgetId && tx.date && tx.date.startsWith(targetMonth)) {
        map[tx.budgetId] = (map[tx.budgetId] || 0) + Number(tx.amount || 0);
      }
    });
    return map;
  };

  const getCategoryRollups = (targetMonth = selectedMonth) => {
    const spendMap = getBucketSpend(targetMonth);
    const rollups = {};

    buckets.forEach(b => {
      const cat = b.category || 'Other';
      if (!rollups[cat]) {
        rollups[cat] = { budgeted: 0, actual: 0, label: cat };
      }
      rollups[cat].budgeted += Number(b.budgetedAmount || 0);
      rollups[cat].actual += Number(spendMap[b.id] || 0);
    });

    return rollups;
  };

  const reorderBuckets = async (bucketId, direction) => {
    const sorted = [...buckets].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const index = sorted.findIndex(b => b.id === bucketId);
    if (index < 0) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sorted.length) return;

    const temp = sorted[index];
    sorted[index] = sorted[targetIndex];
    sorted[targetIndex] = temp;

    const updatedList = sorted.map((item, idx) => ({ ...item, sortOrder: idx }));
    setBuckets(updatedList);

    for (const item of updatedList) {
      await saveRecord('buckets', item);
    }
  };

  const moveBucket = async (draggedId, targetId) => {
    if (draggedId === targetId) return;
    const sorted = [...buckets].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const draggedIndex = sorted.findIndex(b => b.id === draggedId);
    const targetIndex = sorted.findIndex(b => b.id === targetId);
    
    if (draggedIndex < 0 || targetIndex < 0) return;

    const itemToMove = sorted.splice(draggedIndex, 1)[0];
    sorted.splice(targetIndex, 0, itemToMove);

    const updatedList = sorted.map((item, idx) => ({ ...item, sortOrder: idx }));
    setBuckets(updatedList);

    for (const item of updatedList) {
      await saveRecord('buckets', item);
    }
  };

  const toggleBillPaidStatus = async (bucketId) => {
    const target = buckets.find(b => b.id === bucketId);
    if (!target) return;
    const newPaidState = !target.isPaid;
    const updated = { ...target, isPaid: newPaidState };
    await saveRecord('buckets', updated);
    addToast(`${target.name} marked as ${newPaidState ? 'Paid' : 'Unpaid'}`, "success");
  };

  const getNormalizedMonthlyIncome = () => {
    let total = 0;
    incomeSources.forEach(s => {
      if (!s.isActive) return;
      let amount = 0;
      if (s.amountType === 'fixed') {
        amount = Number(s.amount || 0);
      } else {
        amount = Number(s.hourlyWage || 0) * Number(s.hoursPerWeek || 0) * 4.33;
      }

      if (s.frequency === 'weekly') total += amount * 4.33;
      else if (s.frequency === 'biweekly') total += amount * 2.16;
      else if (s.frequency === 'semimonthly') total += amount * 2;
      else if (s.frequency === 'monthly') total += amount;
      else if (s.frequency === 'one-time') total += amount / 12;
    });
    return total;
  };

  const getSafeToSpend = () => {
    const { checking, cash } = getAccountBalances();
    const totalCash = checking + cash;

    const activePayDates = incomeSources
      .filter(s => s.isActive && s.nextPayDate)
      .map(s => new Date(s.nextPayDate));
      
    if (activePayDates.length === 0) {
      activePayDates.push(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000));
    }

    const nextPayday = new Date(Math.min(...activePayDates));

    let upcomingObligations = 0;
    const spendMap = getBucketSpend();

    buckets.forEach(b => {
      const isObligation = b.itemType === 'standalone_bill' || 
                           b.category === 'Loans' || 
                           b.category === 'Credit Cards' ||
                           b.name.toLowerCase().includes('rent') || 
                           b.name.toLowerCase().includes('mortgage') || 
                           b.name.toLowerCase().includes('utilities');
      if (isObligation) {
        const budgeted = Number(b.budgetedAmount || 0);
        const actual = Number(spendMap[b.id] || 0);
        const remaining = Math.max(0, budgeted - actual);
        upcomingObligations += remaining;
      }
    });

    const safeToSpend = totalCash - upcomingObligations;

    return {
      safeToSpend,
      totalCash,
      upcomingObligations,
      nextPayday: nextPayday.toISOString().split('T')[0]
    };
  };

  return (
    <AppContext.Provider value={{
      currentUser,
      isMock,
      loading,
      activeBudgetId,
      activeBudget,
      selectedMonth,
      setSelectedMonth,
      theme,
      setTheme,
      colorBlindMode,
      setColorBlindMode,
      dyslexicFont,
      setDyslexicFont,
      fontSize,
      setFontSize,
      reducedMotion,
      setReducedMotion,
      startingBalances,
      updateStartingBalances,
      incomeSources,
      buckets,
      transactions,
      savingsGoals,
      toasts,
      login,
      logout,
      saveRecord,
      deleteRecord,
      getAccountBalances,
      getBucketSpend,
      getCategoryRollups,
      reorderBuckets,
      moveBucket,
      toggleBillPaidStatus,
      getNormalizedMonthlyIncome,
      getSafeToSpend,
      addToast,
      removeToast
    }}>
      {children}
    </AppContext.Provider>
  );
};
