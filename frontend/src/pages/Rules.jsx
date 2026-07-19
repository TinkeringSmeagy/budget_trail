import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";
import { BUCKETS, BUCKET_LABEL } from "@/lib/buckets";
import { Plus, Trash, Sparkle, Tag } from "@phosphor-icons/react";
import { CategoryChip } from "@/components/CategoryChip";

const BUCKETS_FORM = BUCKETS.filter((b) => b !== "uncategorized");

export default function Rules() {
  const [rules, setRules] = useState([]);
  const [labels, setLabels] = useState([]);
  const [pattern, setPattern] = useState("");
  // target is either "label:<name>" or "bucket:<bucket>"
  const [target, setTarget] = useState("");
  const [loading, setLoading] = useState(true);
  const [reapplying, setReapplying] = useState(false);
  const [jobProgress, setJobProgress] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const [r, l] = await Promise.all([api.get("/rules"), api.get("/labels")]);
      setRules(r.data);
      setLabels(l.data);
      if (!target && l.data.length > 0) {
        const def = l.data.find((x) => x.bucket === "lifestyle") || l.data[0];
        setTarget(`label:${def.name}`);
      }
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const add = async (e) => {
    e.preventDefault();
    if (!pattern.trim() || !target) return;
    const payload = { pattern: pattern.trim(), priority: 100 };
    if (target.startsWith("label:")) payload.label = target.slice("label:".length);
    else if (target.startsWith("bucket:")) payload.category = target.slice("bucket:".length);
    try {
      const { data } = await api.post("/rules", payload);
      setRules((prev) => [...prev, data]);
      setPattern("");
      toast.success("Rule added");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to add rule");
    }
  };

  const remove = async (id) => {
    await api.delete(`/rules/${id}`);
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const reapply = async () => {
    setReapplying(true);
    try {
      const { data } = await api.post("/transactions/recategorize");
      if (data.async) {
        toast.info(`Re-categorizing ${data.total} transactions in the background…`);
        await pollJob(data.job_id);
      } else {
        toast.success(`Recategorized ${data.updated} of ${data.scanned} transactions`);
      }
    } catch {
      toast.error("Recategorize failed");
    } finally {
      setReapplying(false);
    }
  };

  const pollJob = async (jobId) => {
    while (true) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const { data } = await api.get(`/jobs/${jobId}`);
        if (data.status === "done") {
          toast.success(`Re-categorized ${data.updated} of ${data.scanned} transactions`);
          return;
        }
        if (data.status === "failed") {
          toast.error(`Background job failed: ${data.error || "unknown"}`);
          return;
        }
        // running — show progress
        setJobProgress({ pct: data.progress, scanned: data.scanned, total: data.total });
      } catch {
        return;
      }
    }
  };

  // Group labels by bucket for select
  const labelsByBucket = BUCKETS_FORM.map((b) => ({
    bucket: b,
    items: labels.filter((l) => l.bucket === b).sort((a, c) => a.name.localeCompare(c.name)),
  }));

  return (
    <div className="p-4 sm:p-8 max-w-4xl" data-testid="rules-page">
      <div className="overline">Categorization</div>
      <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2 mb-2">Custom rules</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-8 max-w-2xl">
        When a transaction&apos;s description matches your pattern, it gets the chosen label (or bucket).
        Rules run before built-in keyword matching.
      </p>

      {/* Add form */}
      <form onSubmit={add} className="modern-card p-5 mb-6">
        <div className="overline mb-3">New rule</div>
        <div className="grid grid-cols-1 md:grid-cols-[2fr,1.5fr,auto] gap-3 items-end">
          <div>
            <label className="overline mb-1 block">Pattern (substring or regex)</label>
            <Input
              className="rounded-none"
              placeholder='e.g., "starbucks" or "uber|lyft"'
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              data-testid="rule-pattern-input"
            />
          </div>
          <div>
            <label className="overline mb-1 block">Apply</label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger className="rounded-none" data-testid="rule-target-select"><SelectValue placeholder="Choose label or bucket" /></SelectTrigger>
              <SelectContent className="max-h-[60vh]">
                <div className="px-2 py-1 overline text-[10px] text-[var(--text-secondary)]">Labels (recommended)</div>
                {labelsByBucket.map((g) => (
                  g.items.length > 0 && (
                    <div key={g.bucket}>
                      {g.items.map((l) => (
                        <SelectItem key={l.id} value={`label:${l.name}`}>
                          <Tag size={11} className="inline mr-1.5 text-[hsl(var(--primary))]" />
                          {l.name}
                          <span className="text-[10px] text-[var(--text-secondary)] ml-2">{g.bucket}</span>
                        </SelectItem>
                      ))}
                    </div>
                  )
                ))}
                <div className="px-2 py-1 overline text-[10px] text-[var(--text-secondary)] border-t border-[var(--border)] mt-1 pt-2">Buckets only</div>
                {BUCKETS_FORM.map((b) => (
                  <SelectItem key={b} value={`bucket:${b}`}>{BUCKET_LABEL[b] || b}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]" data-testid="rule-add-button">
            <Plus size={14} className="mr-1" /> Add
          </Button>
        </div>
      </form>

      <div className="flex items-center justify-between mb-3">
        <div className="overline">Your rules · {rules.length}</div>
        <Button
          variant="outline"
          className="rounded-md"
          onClick={reapply}
          disabled={reapplying}
          data-testid="reapply-button"
        >
          <Sparkle size={14} className="mr-1" />
          {reapplying
            ? jobProgress ? `Re-categorizing ${jobProgress.scanned}/${jobProgress.total} (${Math.round(jobProgress.pct)}%)` : "Recategorizing…"
            : "Re-apply to all transactions"}
        </Button>
      </div>

      <div className="modern-card overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full ledger-table">
          <thead>
            <tr>
              <th className="text-left">Pattern</th>
              <th className="text-left w-56">Applies</th>
              <th className="w-12"></th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={3} className="text-center py-8 text-[var(--text-secondary)]">Loading…</td></tr>}
            {!loading && rules.length === 0 && (
              <tr><td colSpan={3} className="text-center py-10 text-[var(--text-secondary)]">
                No custom rules yet. Add one above.
              </td></tr>
            )}
            {rules.map((r) => (
              <tr key={r.id} data-testid={`rule-row-${r.id}`}>
                <td className="font-mono-num">{r.pattern}</td>
                <td>
                  {r.label ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Tag size={11} className="text-[hsl(var(--primary))]" />
                      <span className="text-sm font-medium">{r.label}</span>
                      {r.category && <CategoryChip cat={r.category} />}
                    </span>
                  ) : (
                    <CategoryChip cat={r.category} />
                  )}
                </td>
                <td>
                  <button onClick={() => remove(r.id)} className="text-[var(--text-secondary)] hover:text-[var(--danger)]" data-testid={`delete-rule-${r.id}`}>
                    <Trash size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
