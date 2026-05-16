import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Trash, Sparkle } from "@phosphor-icons/react";
import { CategoryChip } from "@/components/CategoryChip";

const CATS = ["revenue", "fixed_cost", "discretionary", "asset"];

export default function Rules() {
  const [rules, setRules] = useState([]);
  const [pattern, setPattern] = useState("");
  const [category, setCategory] = useState("discretionary");
  const [loading, setLoading] = useState(true);
  const [reapplying, setReapplying] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/rules");
      setRules(data);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    if (!pattern.trim()) return;
    try {
      const { data } = await api.post("/rules", { pattern: pattern.trim(), category, priority: 100 });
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
      toast.success(`Recategorized ${data.updated} of ${data.scanned} transactions`);
    } catch {
      toast.error("Recategorize failed");
    } finally {
      setReapplying(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl" data-testid="rules-page">
      <div className="overline">Categorization</div>
      <h1 className="font-display font-bold text-4xl tracking-tight leading-none mt-2 mb-2">Custom rules</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-8">
        Define keyword → category mappings. Applied first during imports, then built-in rules as fallback.
      </p>

      {/* Add form */}
      <form onSubmit={add} className="border border-[var(--border)] p-5 mb-6">
        <div className="overline mb-3">New rule</div>
        <div className="grid grid-cols-1 md:grid-cols-[2fr,1fr,auto] gap-3 items-end">
          <div>
            <label className="overline mb-1 block">Pattern (keyword or regex)</label>
            <Input
              className="rounded-none"
              placeholder='e.g., "Whole Foods" or "uber|lyft"'
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              data-testid="rule-pattern-input"
            />
          </div>
          <div>
            <label className="overline mb-1 block">Category</label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="rounded-none" data-testid="rule-category-select"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CATS.map((c) => <SelectItem key={c} value={c}>{c.replace("_", " ")}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]" data-testid="rule-add-button">
            <Plus size={14} className="mr-1" /> Add
          </Button>
        </div>
      </form>

      <div className="flex items-center justify-between mb-3">
        <div className="overline">Your rules · {rules.length}</div>
        <Button
          variant="outline"
          className="rounded-none"
          onClick={reapply}
          disabled={reapplying || rules.length === 0}
          data-testid="reapply-button"
        >
          <Sparkle size={14} className="mr-1" />
          {reapplying ? "Recategorizing…" : "Re-apply to all transactions"}
        </Button>
      </div>

      <div className="border border-[var(--border)]">
        <table className="w-full ledger-table">
          <thead>
            <tr>
              <th className="text-left">Pattern</th>
              <th className="text-left w-48">Category</th>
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
                <td><CategoryChip cat={r.category} /></td>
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
  );
}
