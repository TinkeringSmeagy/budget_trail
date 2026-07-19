import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CategoryChip } from "@/components/CategoryChip";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line, Legend,
} from "recharts";
import { TrendUp, ChartBar, ChartDonut, ChartLine } from "@phosphor-icons/react";

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

const CAT_COLORS = {
  revenue: "#059669",
  fixed_cost: "#1e40af",
  discretionary: "#d97706",
  asset: "#6b21a8",
  uncategorized: "#9ca3af",
};

function presetRange(p) {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  const iso = (d) => d.toISOString().slice(0, 10);
  if (p === "this_month") return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
  if (p === "last_month") return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (p === "last_3") return { from: iso(new Date(y, m - 2, 1)), to: iso(today) };
  if (p === "ytd") return { from: `${y}-01-01`, to: iso(today) };
  if (p === "all") return { from: "", to: "" };
  return { from: "", to: "" };
}

/**
 * Spending — visualizations of where money goes.
 * Reused for both auth users (/api/spending) and public share (/api/share/{token}/spending).
 */
export default function Spending({ tokenMode = null }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [preset, setPreset] = useState("last_3");
  const [range, setRange] = useState(() => presetRange("last_3"));
  const [merchantView, setMerchantView] = useState("bar"); // bar | donut
  const [categoryView, setCategoryView] = useState("donut"); // bar | donut
  const [trendView, setTrendView] = useState("line"); // line | bar

  const fetchData = async (r) => {
    setLoading(true);
    try {
      const url = tokenMode ? `/share/${tokenMode}/spending` : "/spending";
      const params = {};
      if (r.from) params.from = r.from;
      if (r.to) params.to = r.to;
      const { data: d } = await api.get(url, { params });
      setData(d);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(range); /* eslint-disable-next-line */ }, []);

  const applyPreset = (p) => {
    setPreset(p);
    if (p === "custom") return;
    const r = presetRange(p);
    setRange(r);
    fetchData(r);
  };

  const totals = data?.totals || {};
  const merchants = data?.top_merchants || [];
  const cats = data?.category_totals || {};
  const monthly = data?.monthly || [];

  const catPie = Object.entries(cats)
    .filter(([k, v]) => k !== "income" && v > 0)
    .map(([k, v]) => ({ name: k.replace("_", " "), value: v, color: CAT_COLORS[k] }));

  return (
    <div className="p-4 sm:p-8 max-w-[1400px]" data-testid="spending-page">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <div className="overline">Where the money goes</div>
          <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2">Spending</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-2">
            {data?.transaction_count ?? 0} transactions
            {range.from || range.to ? ` · ${range.from || "…"} → ${range.to || "…"}` : " · all time"}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div>
            <div className="overline mb-1">Period</div>
            <Select value={preset} onValueChange={applyPreset}>
              <SelectTrigger className="rounded-none w-40" data-testid="period-preset"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="this_month">This month</SelectItem>
                <SelectItem value="last_month">Last month</SelectItem>
                <SelectItem value="last_3">Last 3 months</SelectItem>
                <SelectItem value="ytd">Year to date</SelectItem>
                <SelectItem value="all">All time</SelectItem>
                <SelectItem value="custom">Custom…</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {preset === "custom" && (
            <>
              <Input type="date" className="rounded-none h-9 w-40" value={range.from} onChange={(e) => setRange({...range, from: e.target.value})} />
              <Input type="date" className="rounded-none h-9 w-40" value={range.to} onChange={(e) => setRange({...range, to: e.target.value})} />
              <Button onClick={() => fetchData(range)} className="h-9 rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]">Apply</Button>
            </>
          )}
        </div>
      </div>

      {loading && !data ? <div className="overline">Loading…</div> : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <Kpi label="Income" value={fmt(totals.income)} accent="num-positive" />
            <Kpi label="Total spending" value={fmt(totals.spending)} accent="num-negative" />
            <Kpi label="Net" value={fmt(totals.net)} accent={totals.net >= 0 ? "num-positive" : "num-negative"} />
          </div>

          {/* Top merchants */}
          <Card title="Top merchants" view={merchantView} setView={setMerchantView} options={[["bar", ChartBar], ["donut", ChartDonut]]}>
            {merchants.length === 0 ? (
              <Empty msg="No spending in this period." />
            ) : merchantView === "bar" ? (
              <ResponsiveContainer width="100%" height={Math.max(260, merchants.length * 26)}>
                <BarChart data={merchants} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 12 }}>
                  <CartesianGrid stroke="hsl(var(--border))" horizontal={false} />
                  <XAxis type="number" fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                  <YAxis dataKey="merchant" type="category" width={180} fontSize={11} />
                  <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                  <Bar dataKey="total" fill="hsl(var(--primary))" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height={340}>
                <PieChart>
                  <Pie data={merchants} dataKey="total" nameKey="merchant" innerRadius={60} outerRadius={130} paddingAngle={1}>
                    {merchants.map((m, i) => <Cell key={i} fill={`hsl(${(i * 36) % 360}, 60%, 45%)`} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </Card>

          {/* By category */}
          <Card title="Spending by category" view={categoryView} setView={setCategoryView} options={[["donut", ChartDonut], ["bar", ChartBar]]}>
            {catPie.length === 0 ? <Empty msg="No category spending yet." /> :
              categoryView === "donut" ? (
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie data={catPie} dataKey="value" innerRadius={50} outerRadius={100} paddingAngle={2}>
                      {catPie.map((d, i) => <Cell key={i} fill={d.color} />)}
                    </Pie>
                    <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={catPie}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" fontSize={11} />
                    <YAxis fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                    <Bar dataKey="value">
                      {catPie.map((d, i) => <Cell key={i} fill={d.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
          </Card>

          {/* Monthly trend */}
          <Card title="Monthly trend" view={trendView} setView={setTrendView} options={[["line", ChartLine], ["bar", ChartBar]]}>
            {monthly.length === 0 ? <Empty msg="Need at least one month of data." /> :
              trendView === "line" ? (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={monthly}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="month" fontSize={11} />
                    <YAxis fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line dataKey="income" stroke="hsl(var(--cat-revenue))" strokeWidth={2} dot={{ r: 2 }} />
                    <Line dataKey="spending" stroke="hsl(var(--danger))" strokeWidth={2} dot={{ r: 2 }} />
                    <Line dataKey="net" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 2 }} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={monthly}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="month" fontSize={11} />
                    <YAxis fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="income" fill="hsl(var(--cat-revenue))" />
                    <Bar dataKey="spending" fill="hsl(var(--danger))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
          </Card>

          {/* Table */}
          <div className="border border-[var(--border)] overflow-x-auto">
            <table className="w-full ledger-table">
              <thead>
                <tr>
                  <th className="text-left">Merchant</th>
                  <th className="text-left w-40">Category</th>
                  <th className="text-right w-32">Total</th>
                  <th className="text-right w-24">Count</th>
                </tr>
              </thead>
              <tbody>
                {merchants.map((m, i) => (
                  <tr key={i}>
                    <td className="font-medium">{m.merchant}</td>
                    <td><CategoryChip cat={m.category} /></td>
                    <td className="text-right font-mono-num num-negative">{fmt(m.total)}</td>
                    <td className="text-right font-mono-num">{m.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, accent }) {
  return (
    <div className="kpi-card" data-testid={`kpi-${label.toLowerCase().replace(/\s+/g,'-')}`}>
      <div className="overline mb-2">{label}</div>
      <div className={`font-display font-bold text-2xl font-mono-num tracking-tight ${accent || ""}`}>{value}</div>
    </div>
  );
}

function Card({ title, view, setView, options, children }) {
  return (
    <div className="modern-card p-4 mb-6">
      <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
        <div className="overline">{title}</div>
        <div className="flex gap-1" role="tablist">
          {options.map(([v, Icon]) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              data-testid={`view-${title.toLowerCase().replace(/\s+/g,'-')}-${v}`}
              className={`px-2 h-7 text-xs border ${view === v ? "border-[hsl(var(--primary))] bg-[var(--surface)] text-[hsl(var(--primary))]" : "border-[var(--border)] text-[var(--text-secondary)]"}`}
            >
              <Icon size={12} className="inline mr-1" /> {v}
            </button>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}

function Empty({ msg }) {
  return <div className="py-12 text-center text-[var(--text-secondary)] text-sm">{msg}</div>;
}
