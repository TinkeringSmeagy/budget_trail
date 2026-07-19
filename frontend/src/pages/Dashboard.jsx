import { useEffect, useState } from "react";
import api from "@/lib/api";
import { CategoryChip } from "@/components/CategoryChip";
import { ArrowUp, ArrowDown, Wallet, Bank, ShoppingBag, Buildings } from "@phosphor-icons/react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
  PieChart, Pie, Cell,
} from "recharts";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

function presetRange(preset) {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  const iso = (d) => d.toISOString().slice(0, 10);
  switch (preset) {
    case "this_month": return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
    case "last_month": return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case "last_3":     return { from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m + 1, 0)) };
    case "ytd":        return { from: `${y}-01-01`, to: iso(today) };
    case "all":        return { from: "", to: "" };
    default:           return { from: "", to: "" };
  }
}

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
  const [preset, setPreset] = useState("all");
  const [range, setRange] = useState({ from: "", to: "" });

  const fetchPl = async (r) => {
    setLoading(true);
    try {
      const params = {};
      if (r.from) params.from = r.from;
      if (r.to) params.to = r.to;
      const { data } = await api.get("/pl", { params });
      setPl(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPl(range); /* eslint-disable-next-line */ }, []);

  const applyPreset = (p) => {
    setPreset(p);
    if (p === "custom") return;
    const r = presetRange(p);
    setRange(r);
    fetchPl(r);
  };

  const applyCustom = () => fetchPl(range);

  if (loading && !pl) return <div className="p-8 overline">Loading your money summary…</div>;

  const t = pl?.totals || {};
  const monthly = pl?.monthly || [];
  const pieData = [
    { name: "Essentials", value: t.essentials || 0, color: "hsl(var(--cat-essentials))" },
    { name: "Lifestyle", value: t.lifestyle || 0, color: "hsl(var(--cat-lifestyle))" },
    { name: "Debt Service", value: t.debt_service || 0, color: "hsl(var(--cat-debt))" },
    { name: "Taxes", value: t.taxes || 0, color: "hsl(var(--cat-taxes))" },
    { name: "Business", value: t.business || 0, color: "hsl(var(--cat-business))" },
    { name: "Savings & Investments", value: t.savings_investments || 0, color: "hsl(var(--cat-savings))" },
    { name: "Uncategorized", value: t.uncategorized || 0, color: "hsl(var(--cat-uncategorized))" },
  ].filter((d) => d.value > 0);

  return (
    <div className="p-8 max-w-[1400px]" data-testid="dashboard-page">
      <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
        <div>
          <div className="overline">Money summary</div>
          <h1 className="font-display font-bold text-4xl sm:text-5xl tracking-tight leading-none mt-2">
            Where your money went
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-2">
            Across {pl?.transaction_count || 0} transactions
            {range.from || range.to ? ` · ${range.from || "…"} → ${range.to || "…"}` : " · all time"}
          </p>
        </div>

        {/* Date range filter */}
        <div className="flex flex-wrap items-end gap-2" data-testid="date-range-controls">
          <div>
            <div className="overline mb-1">Period</div>
            <Select value={preset} onValueChange={applyPreset}>
              <SelectTrigger className="rounded-none w-40" data-testid="period-preset"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All time</SelectItem>
                <SelectItem value="this_month">This month</SelectItem>
                <SelectItem value="last_month">Last month</SelectItem>
                <SelectItem value="last_3">Last 3 months</SelectItem>
                <SelectItem value="ytd">Year to date</SelectItem>
                <SelectItem value="custom">Custom…</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {preset === "custom" && (
            <>
              <div>
                <div className="overline mb-1">From</div>
                <Input type="date" className="rounded-none h-9" value={range.from} onChange={(e) => setRange({...range, from: e.target.value})} data-testid="date-from" />
              </div>
              <div>
                <div className="overline mb-1">To</div>
                <Input type="date" className="rounded-none h-9" value={range.to} onChange={(e) => setRange({...range, to: e.target.value})} data-testid="date-to" />
              </div>
              <button
                onClick={applyCustom}
                className="h-9 px-4 bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)] text-white text-xs font-medium"
                data-testid="apply-range-button"
              >
                Apply
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi label="Income" value={fmt(t.income)} sub="Wages · business · investment" icon={ArrowUp} accent="text-[var(--success)]" />
        <Kpi label="Essentials" value={fmt(t.essentials)} sub="Housing · food · healthcare" icon={Bank} accent="text-[hsl(var(--cat-essentials))]" />
        <Kpi label="Lifestyle" value={fmt(t.lifestyle)} sub="Dining · entertainment · travel" icon={ShoppingBag} accent="text-[var(--warning)]" />
        <Kpi label="Savings & Investments" value={fmt(t.savings_investments)} sub="Long-term wealth" icon={Buildings} accent="text-[hsl(var(--cat-savings))]" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 mt-4 sm:mt-6">
        <div className="lg:col-span-2 modern-card p-6">
          <div className="flex items-end justify-between mb-4">
            <div>
              <div className="overline">Money left over</div>
              <div className="font-display font-bold text-4xl font-mono-num tracking-tight mt-1">
                <span className={pl?.net_income >= 0 ? "num-positive" : "num-negative"}>
                  {fmt(pl?.net_income)}
                </span>
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">
                You saved: {((pl?.savings_rate || 0) * 100).toFixed(1)}% of what you brought in
              </div>
            </div>
            <Wallet size={36} weight="duotone" className="text-[hsl(var(--primary))]" />
          </div>

          {monthly.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={monthly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="income" name="Income" fill="hsl(var(--cat-income))" />
                <Bar dataKey="essentials" name="Essentials" fill="hsl(var(--cat-essentials))" />
                <Bar dataKey="lifestyle" name="Lifestyle" fill="hsl(var(--cat-lifestyle))" />
                <Bar dataKey="debt_service" name="Debt" fill="hsl(var(--cat-debt))" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="text-sm text-[var(--text-secondary)] py-12 text-center border border-dashed border-[var(--border)]">
              Upload a bank statement to see monthly patterns.
            </div>
          )}
        </div>

        <div className="modern-card p-6">
          <div className="overline mb-3">Where you spent it</div>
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
      <div className="mt-6 modern-card overflow-hidden">
        <div className="p-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
          <div className="overline">The details</div>
        </div>
        <table className="w-full ledger-table">
          <thead>
            <tr>
              <th className="text-left">What</th>
              <th className="text-right">Amount</th>
              <th className="text-left">Kind of spending</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Money in (paychecks, side income)</td><td className="text-right font-mono-num num-positive">{fmt(t.income)}</td><td><CategoryChip cat="income" /></td></tr>
            <tr><td>Essentials (housing, food, healthcare)</td><td className="text-right font-mono-num num-negative">({fmt(t.essentials)})</td><td><CategoryChip cat="essentials" /></td></tr>
            <tr><td>Lifestyle (dining, entertainment, travel)</td><td className="text-right font-mono-num num-negative">({fmt(t.lifestyle)})</td><td><CategoryChip cat="lifestyle" /></td></tr>
            <tr><td>Debt payments (credit card, loans)</td><td className="text-right font-mono-num num-negative">({fmt(t.debt_service || 0)})</td><td><CategoryChip cat="debt_service" /></td></tr>
            <tr><td>Taxes</td><td className="text-right font-mono-num num-negative">({fmt(t.taxes || 0)})</td><td><CategoryChip cat="taxes" /></td></tr>
            <tr><td>Work-related spending</td><td className="text-right font-mono-num num-negative">({fmt(t.business || 0)})</td><td><CategoryChip cat="business" /></td></tr>
            <tr><td className="font-semibold">Money left over</td><td className={`text-right font-mono-num font-semibold ${pl?.net_income >= 0 ? "num-positive" : "num-negative"}`}>{fmt(pl?.net_income)}</td><td></td></tr>
            <tr><td>Savings &amp; investments (money you set aside)</td><td className="text-right font-mono-num">{fmt(t.savings_investments)}</td><td><CategoryChip cat="savings_investments" /></td></tr>
            <tr><td className="text-[var(--text-secondary)]">Transfers between accounts</td><td className="text-right font-mono-num text-[var(--text-secondary)]">{fmt(t.transfers || 0)}</td><td><CategoryChip cat="transfers" /></td></tr>
            <tr><td className="text-[var(--text-secondary)]">Not sorted yet</td><td className="text-right font-mono-num text-[var(--text-secondary)]">{fmt(t.uncategorized)}</td><td><CategoryChip cat="uncategorized" /></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
