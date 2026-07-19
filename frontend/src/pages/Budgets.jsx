import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label as UILabel } from "@/components/ui/label";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Plus, Trash, Target, Warning } from "@phosphor-icons/react";

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

import { BUCKET_LABEL } from "@/lib/buckets";

const BUCKETS = [
  { value: "essentials", label: "Essentials" },
  { value: "lifestyle", label: "Lifestyle" },
  { value: "debt_service", label: "Debt Service" },
  { value: "savings_investments", label: "Savings & Investments" },
  { value: "taxes", label: "Taxes" },
  { value: "business", label: "Business" },
];

export default function Budgets() {
  const [budgets, setBudgets] = useState([]);
  const [labels, setLabels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    scope_type: "label", scope_value: "", amount: 200, alert_threshold: 0.8,
  });
  const [confirmDel, setConfirmDel] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const [b, l] = await Promise.all([api.get("/budgets"), api.get("/labels")]);
      setBudgets(b.data);
      setLabels(l.data);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!form.scope_value) return toast.error("Pick a target");
    try {
      await api.post("/budgets", form);
      toast.success("Budget added");
      setOpen(false);
      setForm({ scope_type: "label", scope_value: "", amount: 200, alert_threshold: 0.8 });
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed");
    }
  };

  const updateAmount = async (id, amount) => {
    try {
      await api.patch(`/budgets/${id}`, { amount: parseFloat(amount) || 0 });
      load();
    } catch { toast.error("Update failed"); }
  };

  const doDelete = async () => {
    try {
      await api.delete(`/budgets/${confirmDel.id}`);
      setBudgets((prev) => prev.filter((b) => b.id !== confirmDel.id));
      toast.success("Budget removed");
    } catch { toast.error("Delete failed"); }
    setConfirmDel(null);
  };

  // Eligible labels (all expense buckets)
  const expenseLabels = labels.filter((l) =>
    ["essentials", "lifestyle", "debt_service", "taxes", "business"].includes(l.bucket)
  );

  const period = budgets[0]?.period_label;
  const totals = budgets.reduce(
    (acc, b) => ({
      amount: acc.amount + b.amount,
      spent: acc.spent + b.spent,
    }),
    { amount: 0, spent: 0 }
  );

  return (
    <div className="p-4 sm:p-8 max-w-5xl" data-testid="budgets-page">
      <div className="overline">Spending caps</div>
      <div className="flex flex-wrap items-end justify-between gap-3 mt-2 mb-2">
        <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none">Budgets</h1>
        <Button
          className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
          onClick={() => setOpen(true)}
          data-testid="add-budget-btn"
        >
          <Plus size={14} className="mr-1" /> New budget
        </Button>
      </div>
      <p className="text-sm text-[var(--text-secondary)] mb-6 max-w-2xl">
        Set a monthly cap on any label or bucket. Progress recalculates from transactions in the current calendar month.
      </p>

      {/* Summary */}
      {budgets.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-0 border-l border-t border-[var(--border)] mb-6"
             style={{ borderRight: "1px solid var(--border)", borderBottom: "1px solid var(--border)" }}>
          <Kpi label="Period" value={period || "—"} mono />
          <Kpi label="Budgets" value={budgets.length} mono />
          <Kpi label="Total cap" value={fmt(totals.amount)} mono />
          <Kpi label="Spent so far" value={fmt(totals.spent)} accent={totals.spent > totals.amount ? "num-negative" : ""} mono />
        </div>
      )}

      {loading && (
        <div className="modern-card p-10 text-center text-[var(--text-secondary)] text-sm">Loading…</div>
      )}

      {!loading && budgets.length === 0 && (
        <div className="modern-card border-dashed p-10 text-center text-[var(--text-secondary)] text-sm" data-testid="empty-budgets">
          <Target size={28} weight="duotone" className="mx-auto mb-3 text-[var(--text-secondary)]" />
          No budgets yet. Create one to start tracking spend against a cap.
        </div>
      )}

      <div className="space-y-3" data-testid="budgets-list">
        {budgets.map((b) => {
          const pct = Math.min(b.progress * 100, 100);
          const overflow = b.progress > 1 ? Math.min((b.progress - 1) * 100, 100) : 0;
          const stateColor = b.over_budget
            ? "var(--danger)"
            : b.near_limit
            ? "#f59e0b"
            : "var(--success)";
          return (
            <div key={b.id} className="modern-card modern-card-hover p-4" data-testid={`budget-${b.scope_value}`}>
              <div className="flex flex-wrap items-baseline gap-2 mb-2">
                <span className="font-medium text-sm">{b.scope_value}</span>
                <span className="overline text-[10px] text-[var(--text-secondary)]">
                  {b.scope_type === "label" ? "Label" : "Bucket"}
                </span>
                {b.over_budget && (
                  <span className="chip chip-debt_service inline-flex items-center gap-1" style={{ color: "var(--danger)" }}>
                    <Warning size={11} /> Over budget
                  </span>
                )}
                {!b.over_budget && b.near_limit && (
                  <span className="chip chip-uncategorized" style={{ color: "#f59e0b" }}>Near limit</span>
                )}
                <span className="ml-auto text-xs text-[var(--text-secondary)]">{b.txn_count} txns</span>
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-mono-num text-lg font-semibold" style={{ color: stateColor }}>
                  {fmt(b.spent)}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  of <Input
                    type="number"
                    min={1}
                    defaultValue={b.amount}
                    onBlur={(e) => {
                      const v = parseFloat(e.target.value);
                      if (v && v !== b.amount) updateAmount(b.id, v);
                    }}
                    className="rounded-none inline-block w-24 h-7 text-xs font-mono-num"
                    data-testid={`budget-amount-${b.scope_value}`}
                  /> · {Math.round(b.progress * 100)}%
                </span>
                <button
                  onClick={() => setConfirmDel(b)}
                  className="ml-auto text-[var(--text-secondary)] hover:text-[var(--danger)] p-1"
                  data-testid={`delete-budget-${b.scope_value}`}
                  aria-label="Delete budget"
                >
                  <Trash size={14} />
                </button>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${pct}%`, background: stateColor }}
                />
                {overflow > 0 && (
                  <div
                    className="absolute top-0 right-0 h-full opacity-40"
                    style={{ width: `${overflow}%`, background: "var(--danger)" }}
                  />
                )}
              </div>
              <div className="flex justify-between text-xs text-[var(--text-secondary)] mt-1">
                <span>{b.remaining >= 0 ? `${fmt(b.remaining)} left` : `${fmt(Math.abs(b.remaining))} over`}</span>
                <span>Alert at {Math.round(b.alert_threshold * 100)}%</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-none max-w-md" data-testid="budget-dialog">
          <DialogHeader>
            <DialogTitle>New budget</DialogTitle>
            <DialogDescription>Set a monthly cap on a label or whole bucket.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <UILabel className="overline mb-1 block">Target type</UILabel>
              <Select
                value={form.scope_type}
                onValueChange={(v) => setForm({ ...form, scope_type: v, scope_value: "" })}
              >
                <SelectTrigger className="rounded-none" data-testid="budget-scope-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="label">Label (fine-grained)</SelectItem>
                  <SelectItem value="bucket">Bucket (broad)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <UILabel className="overline mb-1 block">
                {form.scope_type === "label" ? "Label" : "Bucket"}
              </UILabel>
              <Select
                value={form.scope_value}
                onValueChange={(v) => setForm({ ...form, scope_value: v })}
              >
                <SelectTrigger className="rounded-none" data-testid="budget-scope-value">
                  <SelectValue placeholder="Choose…" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {form.scope_type === "label"
                    ? expenseLabels
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((l) => (
                          <SelectItem key={l.id} value={l.name}>
                            {l.name} <span className="text-[10px] text-[var(--text-secondary)] ml-2">{l.bucket.replace("_", " ")}</span>
                          </SelectItem>
                        ))
                    : BUCKETS.map((b) => (
                        <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>
                      ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <UILabel className="overline mb-1 block">Monthly cap (USD)</UILabel>
              <Input
                type="number"
                min={1}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })}
                className="rounded-none font-mono-num"
                data-testid="budget-amount"
              />
            </div>
            <div>
              <UILabel className="overline mb-1 block">Alert at (% of cap)</UILabel>
              <Input
                type="number"
                min={10}
                max={150}
                step={5}
                value={Math.round(form.alert_threshold * 100)}
                onChange={(e) => setForm({ ...form, alert_threshold: (parseInt(e.target.value) || 80) / 100 })}
                className="rounded-none font-mono-num w-32"
                data-testid="budget-threshold"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-none" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
              onClick={create}
              data-testid="budget-save"
            >
              Create budget
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent className="rounded-none">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete budget?</AlertDialogTitle>
            <AlertDialogDescription>
              The cap for <strong>{confirmDel?.scope_value}</strong> will be removed. Transactions are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-none bg-[var(--danger)] hover:bg-red-700"
              onClick={doDelete}
              data-testid="confirm-delete-budget"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Kpi({ label, value, accent, mono }) {
  return (
    <div className="kpi-card">
      <div className="overline mb-2">{label}</div>
      <div className={`font-display font-bold text-xl sm:text-2xl tracking-tight ${mono ? "font-mono-num" : ""} ${accent || ""}`}>{value}</div>
    </div>
  );
}
