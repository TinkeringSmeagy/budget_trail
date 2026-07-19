import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Repeat, ArrowsClockwise, CalendarBlank, Plus } from "@phosphor-icons/react";

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);

const CADENCE_COLORS = {
  weekly: "var(--cat-discretionary)",
  biweekly: "var(--cat-discretionary)",
  monthly: "hsl(var(--primary))",
  quarterly: "var(--cat-fixed)",
  yearly: "var(--cat-asset)",
};

export default function Recurring() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/recurring");
      setData(data);
    } catch {
      toast.error("Failed to detect recurring");
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const promote = async (item) => {
    const pattern = (item.key || "").split(" ")[0];
    if (!pattern) return;
    try {
      await api.post("/rules", {
        pattern,
        label: item.label || null,
        category: !item.label ? item.bucket : null,
        priority: 80,
      });
      toast.success(`Rule saved: "${pattern}" → ${item.label || item.bucket}`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save rule");
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-5xl" data-testid="recurring-page">
      <div className="flex items-end justify-between gap-3 mb-2">
        <div>
          <div className="overline">Subscriptions & recurring charges</div>
          <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2">Recurring</h1>
        </div>
        <Button variant="outline" className="rounded-none" onClick={load} disabled={loading} data-testid="recurring-refresh">
          <ArrowsClockwise size={14} className="mr-1" /> {loading ? "Scanning…" : "Re-scan"}
        </Button>
      </div>
      <p className="text-sm text-[var(--text-secondary)] mb-6 max-w-2xl">
        Detected charges that hit on a regular cadence with stable amounts. Use this to spot forgotten subscriptions
        or convert them to rules so future imports auto-classify them.
      </p>

      {data && data.count > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-0 border-l border-t border-[var(--border)] mb-6"
             style={{ borderRight: "1px solid var(--border)", borderBottom: "1px solid var(--border)" }}>
          <Kpi label="Detected" value={data.count} mono />
          <Kpi label="Monthly equivalent" value={fmt(data.total_monthly_equivalent)} mono accent="num-negative" />
          <Kpi label="Yearly equivalent" value={fmt(data.total_monthly_equivalent * 12)} mono accent="num-negative" />
        </div>
      )}

      {loading && (
        <div className="modern-card p-10 text-center text-[var(--text-secondary)] text-sm">Scanning your transactions…</div>
      )}

      {!loading && data?.count === 0 && (
        <div className="modern-card border-dashed p-10 text-center text-[var(--text-secondary)] text-sm" data-testid="empty-recurring">
          <Repeat size={28} weight="duotone" className="mx-auto mb-3 text-[var(--text-secondary)]" />
          No recurring charges detected. Import at least 2 months of data for accurate detection.
        </div>
      )}

      {!loading && data?.items?.length > 0 && (
        <div className="modern-card overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full ledger-table">
            <thead>
              <tr>
                <th className="text-left">Merchant</th>
                <th className="text-left w-28">Cadence</th>
                <th className="text-right w-28">Avg amount</th>
                <th className="text-right w-28">Per month</th>
                <th className="text-left w-32">Next expected</th>
                <th className="text-left w-32">Label</th>
                <th className="w-28"></th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((it) => (
                <tr key={it.key} data-testid={`recurring-${it.key.replace(/\s+/g, "_")}`}>
                  <td>
                    <div className="font-medium text-sm truncate max-w-[280px]">{it.description_sample}</div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {it.occurrences}x since {it.first_seen}
                    </div>
                  </td>
                  <td>
                    <span
                      className="chip"
                      style={{ background: CADENCE_COLORS[it.cadence] + "20", color: CADENCE_COLORS[it.cadence], borderColor: CADENCE_COLORS[it.cadence] + "40" }}
                    >
                      {it.cadence}
                    </span>
                    <div className="text-[10px] text-[var(--text-secondary)] mt-0.5">~{it.mean_interval_days}d</div>
                  </td>
                  <td className="text-right font-mono-num num-negative">{fmt(it.avg_amount)}</td>
                  <td className="text-right font-mono-num num-negative">{fmt(it.monthly_equivalent)}</td>
                  <td className="text-xs text-[var(--text-secondary)] font-mono-num">
                    <CalendarBlank size={11} className="inline mr-1" />{it.est_next}
                  </td>
                  <td>
                    {it.label ? (
                      <span className="text-sm">{it.label}</span>
                    ) : (
                      <span className="text-xs text-[var(--text-secondary)] italic">none</span>
                    )}
                  </td>
                  <td>
                    <Button
                      variant="outline"
                      className="rounded-none h-7 px-2 text-xs"
                      onClick={() => promote(it)}
                      data-testid={`promote-${it.key.replace(/\s+/g, "_")}`}
                    >
                      <Plus size={11} className="mr-1" /> Rule
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, accent, mono }) {
  return (
    <div className="kpi-card">
      <div className="overline mb-2">{label}</div>
      <div className={`font-display font-bold text-2xl tracking-tight ${mono ? "font-mono-num" : ""} ${accent || ""}`}>{value}</div>
    </div>
  );
}
