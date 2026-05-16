import { useEffect, useState } from "react";
import api from "@/lib/api";
import { CategoryChip } from "@/components/CategoryChip";
import { ArrowUp, ArrowDown, Wallet, Bank, ShoppingBag, Buildings } from "@phosphor-icons/react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
  PieChart, Pie, Cell,
} from "recharts";

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

function Kpi({ label, value, sub, icon: Icon, accent }) {
  return (
    <div className="kpi-card" data-testid={`kpi-${label.toLowerCase().replace(/\s+/g,'-')}`}>
      <div className="flex items-center justify-between mb-3">
        <span className="overline">{label}</span>
        <Icon size={18} weight="duotone" className={accent} />
      </div>
      <div className="font-display font-bold text-3xl font-mono-num tracking-tight">{value}</div>
      {sub && <div className="text-xs text-[var(--text-secondary)] mt-2">{sub}</div>}
    </div>
  );
}

export default function Dashboard() {
  const [pl, setPl] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/pl");
        setPl(data);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="p-8 overline">Loading P&amp;L…</div>;

  const t = pl?.totals || {};
  const monthly = pl?.monthly || [];
  const pieData = [
    { name: "Fixed", value: t.fixed_cost || 0, color: "#1e40af" },
    { name: "Discretionary", value: t.discretionary || 0, color: "#d97706" },
    { name: "Assets", value: t.asset || 0, color: "#6b21a8" },
    { name: "Uncategorized", value: t.uncategorized || 0, color: "#9ca3af" },
  ].filter((d) => d.value > 0);

  return (
    <div className="p-8 max-w-[1400px]" data-testid="dashboard-page">
      <div className="flex items-end justify-between mb-8">
        <div>
          <div className="overline">P&amp;L Statement</div>
          <h1 className="font-display font-bold text-4xl sm:text-5xl tracking-tight leading-none mt-2">
            Household P&amp;L
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-2">
            Across {pl?.transaction_count || 0} transactions · all time
          </p>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-0 border-l border-t border-[var(--border)]" style={{borderRight:"1px solid var(--border)", borderBottom:"1px solid var(--border)"}}>
        <Kpi label="Revenue" value={fmt(t.revenue)} sub="Inflows" icon={ArrowUp} accent="text-[var(--success)]" />
        <Kpi label="Fixed Costs" value={fmt(t.fixed_cost)} sub="Rent · utilities · subscriptions" icon={Bank} accent="text-[#1e40af]" />
        <Kpi label="Discretionary" value={fmt(t.discretionary)} sub="Lifestyle · variable" icon={ShoppingBag} accent="text-[var(--warning)]" />
        <Kpi label="Assets" value={fmt(t.asset)} sub="Invested or stored" icon={Buildings} accent="text-[#6b21a8]" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        <div className="lg:col-span-2 border border-[var(--border)] p-6">
          <div className="flex items-end justify-between mb-4">
            <div>
              <div className="overline">Net income</div>
              <div className="font-display font-bold text-4xl font-mono-num tracking-tight mt-1">
                <span className={pl?.net_income >= 0 ? "num-positive" : "num-negative"}>
                  {fmt(pl?.net_income)}
                </span>
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">
                Savings rate: {((pl?.savings_rate || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <Wallet size={36} weight="duotone" className="text-[var(--primary)]" />
          </div>

          {monthly.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={monthly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#e5e7eb" vertical={false} />
                <XAxis dataKey="month" stroke="#6b7280" fontSize={11} />
                <YAxis stroke="#6b7280" fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name="Revenue" fill="#059669" />
                <Bar dataKey="fixed_cost" name="Fixed" fill="#1e40af" />
                <Bar dataKey="discretionary" name="Discretionary" fill="#d97706" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="text-sm text-[var(--text-secondary)] py-12 text-center border border-dashed border-[var(--border)]">
              Import a CSV to see monthly trends.
            </div>
          )}
        </div>

        <div className="border border-[var(--border)] p-6">
          <div className="overline mb-3">Expense composition</div>
          {pieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={pieData} dataKey="value" innerRadius={48} outerRadius={80} paddingAngle={2}>
                  {pieData.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Pie>
                <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="text-sm text-[var(--text-secondary)] py-12 text-center">No expense data yet.</div>
          )}
          <ul className="mt-2 space-y-1">
            {pieData.map((d) => (
              <li key={d.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2" style={{ background: d.color }} />
                  {d.name}
                </span>
                <span className="font-mono-num">{fmt(d.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* P&L Statement table */}
      <div className="mt-6 border border-[var(--border)]">
        <div className="p-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="overline">Statement view</div>
        </div>
        <table className="w-full ledger-table">
          <thead>
            <tr>
              <th className="text-left">Line Item</th>
              <th className="text-right">Amount</th>
              <th className="text-left">Classification</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Total Revenue</td><td className="text-right font-mono-num num-positive">{fmt(t.revenue)}</td><td><CategoryChip cat="revenue" /></td></tr>
            <tr><td>Fixed Operating Costs</td><td className="text-right font-mono-num num-negative">({fmt(t.fixed_cost)})</td><td><CategoryChip cat="fixed_cost" /></td></tr>
            <tr><td>Discretionary Spending</td><td className="text-right font-mono-num num-negative">({fmt(t.discretionary)})</td><td><CategoryChip cat="discretionary" /></td></tr>
            <tr><td className="font-semibold">Net Income</td><td className={`text-right font-mono-num font-semibold ${pl?.net_income >= 0 ? "num-positive" : "num-negative"}`}>{fmt(pl?.net_income)}</td><td></td></tr>
            <tr><td>Asset Allocations</td><td className="text-right font-mono-num">{fmt(t.asset)}</td><td><CategoryChip cat="asset" /></td></tr>
            <tr><td className="text-[var(--text-secondary)]">Uncategorized</td><td className="text-right font-mono-num text-[var(--text-secondary)]">{fmt(t.uncategorized)}</td><td><CategoryChip cat="uncategorized" /></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
