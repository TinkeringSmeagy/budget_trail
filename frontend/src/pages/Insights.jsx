import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Sparkle, TrendUp, TrendDown, Warning, Lightbulb, Trophy, Flame,
  ArrowSquareOut, BookOpen, EnvelopeSimple, Confetti,
} from "@phosphor-icons/react";

const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
const fmt0 = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

export default function Insights() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("week");
  const [tipState, setTipState] = useState(null);
  const [resources, setResources] = useState([]);
  const [resourceFilter, setResourceFilter] = useState("All");
  const [sendingDigest, setSendingDigest] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [insights, tip, res] = await Promise.all([
        api.get(`/insights?period=${period}`),
        api.get(`/insights/tip`),
        api.get(`/insights/resources`),
      ]);
      setData(insights.data);
      setTipState(tip.data);
      setResources(res.data.resources);
    } catch {
      toast.error("Failed to load insights");
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [period]);

  const markTipRead = async () => {
    try {
      const { data } = await api.post("/insights/tip/read");
      setTipState((prev) => ({ ...prev, ...data, read_today: true }));
      if (data.new_badge) {
        toast.success(`Badge unlocked: ${data.new_badge.name}!`, {
          icon: <Trophy size={16} weight="fill" />,
          duration: 4500,
        });
      } else if (!data.already_read) {
        toast.success(`Streak: ${data.streak} day${data.streak !== 1 ? "s" : ""}`);
      }
    } catch {
      toast.error("Could not record tip");
    }
  };

  const sendDigest = async () => {
    setSendingDigest(true);
    try {
      const { data } = await api.post(`/insights/digest/send?period=${period}`);
      toast.success(`Digest emailed to ${data.to}`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Digest send failed");
    } finally { setSendingDigest(false); }
  };

  if (loading) {
    return <div className="p-8 text-[var(--text-secondary)] text-sm">Loading insights…</div>;
  }
  if (!data) return null;

  const s = data.summary;
  const trendIcon = (delta) => delta > 0 ? <TrendUp size={14} weight="bold" /> : delta < 0 ? <TrendDown size={14} weight="bold" /> : null;
  const trendColor = (delta, invert = false) => {
    const positive = invert ? delta < 0 : delta > 0;
    return delta === 0 ? "text-[var(--text-secondary)]" : positive ? "text-[var(--success)]" : "text-[var(--danger)]";
  };

  const filteredResources = resourceFilter === "All"
    ? resources
    : resources.filter((r) => r.category === resourceFilter);

  return (
    <div className="p-4 sm:p-8 max-w-6xl space-y-6" data-testid="insights-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="overline">Looking back · {data.period_label}</div>
          <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2">Insights</h1>
        </div>
        <div className="flex gap-2 items-center">
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-32 rounded-md" data-testid="period-select"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="week">This week</SelectItem>
              <SelectItem value="month">This month</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="rounded-md"
            onClick={sendDigest}
            disabled={sendingDigest}
            data-testid="send-digest"
          >
            <EnvelopeSimple size={14} className="mr-1" />
            {sendingDigest ? "Sending…" : "Email me this"}
          </Button>
        </div>
      </div>

      {/* Did you know? — gamified card */}
      {tipState && (
        <div className="modern-card overflow-hidden" data-testid="tip-card">
          <div className="surface-tint flex items-center justify-between px-5 py-3 border-b border-[hsl(var(--primary)/0.25)]">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Lightbulb size={16} weight="fill" className="text-[hsl(var(--primary))]" />
              Did you know?
            </div>
            <div className="flex items-center gap-3 text-xs">
              <div className="flex items-center gap-1" title="Read-in-a-row streak">
                <Flame size={13} weight="fill" className="text-[hsl(var(--cat-discretionary))]" />
                <span className="font-mono-num font-semibold">{tipState.streak}</span>
                <span className="text-[var(--text-secondary)] hidden sm:inline">streak</span>
              </div>
              <div className="flex items-center gap-1" title="Badges earned">
                <Trophy size={13} weight="fill" className="text-[hsl(var(--cat-asset))]" />
                <span className="font-mono-num font-semibold">{tipState.badges?.earned_count || 0}/{tipState.badges?.total_badges || 0}</span>
              </div>
            </div>
          </div>
          <div className="p-5">
            <p className="text-base sm:text-lg leading-relaxed text-[var(--text-primary)]">{tipState.tip.fact}</p>
            <div className="mt-3 text-xs text-[var(--text-secondary)] italic">{tipState.tip.source}</div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {tipState.tip.resource && (
                <a
                  href={tipState.tip.resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-[hsl(var(--primary))] font-medium hover:underline"
                  data-testid="tip-resource-link"
                >
                  <BookOpen size={14} /> Learn at {tipState.tip.resource.org}
                  <ArrowSquareOut size={11} />
                </a>
              )}
              <div className="flex-1" />
              {tipState.read_today ? (
                <span className="inline-flex items-center gap-1 text-xs text-[var(--success)]">
                  <Confetti size={13} /> Marked read today
                </span>
              ) : (
                <Button
                  variant="outline"
                  className="rounded-md h-8 text-xs"
                  onClick={markTipRead}
                  data-testid="mark-tip-read"
                >
                  Got it — keep the streak going
                </Button>
              )}
            </div>
            {tipState.badges?.next && (
              <div className="mt-4 text-xs text-[var(--text-secondary)]">
                Next badge — <span className="font-medium text-[var(--text-primary)]">{tipState.badges.next.name}</span>: {tipState.badges.next.remaining} more tip{tipState.badges.next.remaining !== 1 ? "s" : ""} to read.
              </div>
            )}
          </div>
        </div>
      )}

      {/* KPI deltas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="kpi-card" data-testid="kpi-revenue">
          <div className="overline mb-2">Revenue</div>
          <div className="font-display font-bold text-2xl font-mono-num">{fmt(s.revenue.current)}</div>
          <div className={`text-xs mt-1 flex items-center gap-1 ${trendColor(s.revenue.delta)}`}>
            {trendIcon(s.revenue.delta)} {fmt(Math.abs(s.revenue.delta))} vs prev
          </div>
        </div>
        <div className="kpi-card" data-testid="kpi-spend">
          <div className="overline mb-2">Spending</div>
          <div className="font-display font-bold text-2xl font-mono-num">{fmt(s.spend.current)}</div>
          <div className={`text-xs mt-1 flex items-center gap-1 ${trendColor(s.spend.delta, true)}`}>
            {trendIcon(s.spend.delta)} {fmt(Math.abs(s.spend.delta))} vs prev
          </div>
        </div>
        <div className="kpi-card" data-testid="kpi-net">
          <div className="overline mb-2">Net income</div>
          <div className={`font-display font-bold text-2xl font-mono-num ${s.net.current >= 0 ? "text-[var(--success)]" : "text-[var(--danger)]"}`}>
            {fmt(s.net.current)}
          </div>
          <div className={`text-xs mt-1 flex items-center gap-1 ${trendColor(s.net.delta)}`}>
            {trendIcon(s.net.delta)} {fmt(Math.abs(s.net.delta))} vs prev
            {data.savings_rate.current !== null && <span className="ml-2">· Savings {data.savings_rate.current}%</span>}
          </div>
        </div>
      </div>

      {/* Anomalies */}
      <div className="modern-card p-5" data-testid="anomalies-section">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Warning size={16} weight="fill" className="text-[hsl(var(--cat-discretionary))]" />
            <h2 className="text-sm font-semibold">Things to review</h2>
          </div>
          <span className="overline">{data.anomalies.length} found</span>
        </div>
        {data.anomalies.length === 0 ? (
          <div className="text-sm text-[var(--success)]">All clear — no unusual spending this period.</div>
        ) : (
          <div className="space-y-2">
            {data.anomalies.map((a, i) => (
              <div key={a.txn_id + a.type} className="flex items-start justify-between gap-3 p-3 border border-[hsl(var(--border))] rounded-md" data-testid={`anomaly-${i}`}>
                <div className="flex-1 min-w-0">
                  <div className="overline text-[10px]">
                    {a.type === "unusual_amount" ? "Unusual amount" : "New merchant"}
                    {a.context?.multiplier && <span className="text-[var(--text-secondary)]"> · {a.context.multiplier}× typical</span>}
                  </div>
                  <div className="text-sm truncate">{a.description}</div>
                  <div className="text-xs text-[var(--text-secondary)] font-mono-num">{a.date} · {a.label || "unlabeled"}</div>
                </div>
                <div className="text-sm font-mono-num num-negative shrink-0">{fmt(a.amount)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top spending labels */}
        <div className="modern-card p-5" data-testid="top-labels">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Sparkle size={14} weight="fill" /> Top spending labels
          </h2>
          {Object.keys(data.top_labels).length === 0 ? (
            <div className="text-sm text-[var(--text-secondary)]">No spending recorded.</div>
          ) : (
            <div className="space-y-2">
              {Object.entries(data.top_labels).map(([label, amount]) => {
                const max = Math.max(...Object.values(data.top_labels));
                const pct = (amount / max) * 100;
                return (
                  <div key={label}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span>{label}</span>
                      <span className="font-mono-num">{fmt(amount)}</span>
                    </div>
                    <div className="progress-track mt-1">
                      <div className="progress-fill" style={{ width: `${pct}%`, background: "hsl(var(--cat-discretionary))" }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top budgets */}
        <div className="modern-card p-5" data-testid="top-budgets">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">Top budgets</h2>
          {data.top_budgets.length === 0 ? (
            <div className="text-sm text-[var(--text-secondary)]">No budgets set yet.</div>
          ) : (
            <div className="space-y-3">
              {data.top_budgets.slice(0, 4).map((b) => {
                const pct = Math.min(b.progress * 100, 100);
                const color = b.over_budget ? "var(--danger)" : (b.near_limit ? "#f59e0b" : "var(--success)");
                return (
                  <div key={b.id}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span>{b.scope_value}</span>
                      <span className="font-mono-num text-xs">
                        {fmt0(b.spent)} / {fmt0(b.amount)}
                      </span>
                    </div>
                    <div className="progress-track mt-1">
                      <div className="progress-fill" style={{ width: `${pct}%`, background: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Velocity (monthly only) */}
      {data.velocity?.length > 0 && (
        <div className="modern-card p-5" data-testid="velocity-section">
          <h2 className="text-sm font-semibold mb-3">On-pace projections (rest of month)</h2>
          <div className="space-y-2">
            {data.velocity.map((v) => (
              <div key={v.label} className="flex items-baseline justify-between text-sm">
                <div>
                  <span className="font-medium">{v.label}</span>
                  <span className="text-xs text-[var(--text-secondary)] ml-2">
                    {v.elapsed_days}/{v.total_days} days elapsed
                  </span>
                </div>
                <div className="font-mono-num text-xs">
                  <span className="text-[var(--text-secondary)]">{fmt(v.spent_so_far)} → </span>
                  <span className="text-[var(--danger)]">{fmt(v.projected)} projected</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New recurring */}
      {data.new_recurring?.length > 0 && (
        <div className="modern-card p-5" data-testid="new-recurring-section">
          <h2 className="text-sm font-semibold mb-3">New recurring detected this period</h2>
          <div className="space-y-2">
            {data.new_recurring.map((r) => (
              <div key={r.key} className="flex items-baseline justify-between text-sm">
                <div className="truncate">
                  <span className="font-medium">{r.description_sample}</span>
                  <span className="text-xs text-[var(--text-secondary)] ml-2">{r.occurrences}× · {r.label || "no label"}</span>
                </div>
                <div className="font-mono-num text-xs">~{fmt(r.median_amount)} each</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Financial literacy resources */}
      <div className="modern-card p-5" data-testid="resources-section">
        <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <BookOpen size={14} weight="fill" /> Curated financial literacy resources
          </h2>
          <div className="flex gap-1">
            {["All", "Government", "Non-profit", "Firm"].map((c) => (
              <button
                key={c}
                onClick={() => setResourceFilter(c)}
                className={`px-2.5 h-7 text-xs rounded-md border transition-colors ${
                  resourceFilter === c
                    ? "border-[hsl(var(--primary))] bg-[var(--surface-tint)] text-[hsl(var(--primary))]"
                    : "border-[hsl(var(--border))] hover:bg-[hsl(var(--accent))]"
                }`}
                data-testid={`resource-filter-${c}`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredResources.map((r) => (
            <a
              key={r.url}
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="modern-card modern-card-hover p-4 block"
              data-testid={`resource-${r.title}`}
            >
              <div className="overline text-[10px] mb-1">{r.category}</div>
              <div className="text-sm font-semibold mb-1 flex items-start justify-between gap-2">
                {r.title}
                <ArrowSquareOut size={12} className="text-[var(--text-secondary)] shrink-0 mt-0.5" />
              </div>
              <div className="text-xs text-[var(--text-secondary)] mb-2">{r.org}</div>
              <div className="text-xs text-[var(--text-primary)] line-clamp-3">{r.description}</div>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
