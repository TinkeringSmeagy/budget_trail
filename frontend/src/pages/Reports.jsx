import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Plus, Trash, PaperPlaneTilt, CalendarBlank, Crown } from "@phosphor-icons/react";

const PERIOD_LABELS = {
  last_month: "Last month",
  month_to_date: "Month to date",
  year_to_date: "Year to date",
};

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export default function Reports() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [isPro, setIsPro] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  // New schedule form
  const [form, setForm] = useState({
    day_of_month: 1,
    period: "last_month",
    recipients: [],
    cc: [],
    note: "",
  });
  const [draft, setDraft] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const [s, c, p] = await Promise.all([
        api.get("/reports"),
        api.get("/contacts"),
        api.get("/subscription/status"),
      ]);
      setSchedules(s.data);
      setContacts(c.data);
      setIsPro(!!p.data.active);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (user?.email && form.recipients.length === 0) {
      setForm((f) => ({ ...f, recipients: [user.email] }));
    }
  }, [user]); // eslint-disable-line

  const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  const addRecipient = (target, email) => {
    const e = email.trim().toLowerCase();
    if (!validEmail(e)) return toast.error("Invalid email");
    const list = form[target];
    if (list.includes(e)) return;
    setForm((f) => ({ ...f, [target]: [...list, e] }));
  };

  const removeRecipient = (target, email) => {
    setForm((f) => ({ ...f, [target]: f[target].filter((x) => x !== email) }));
  };

  const create = async () => {
    if (!isPro) { toast.info("Scheduled reports is a Pro feature"); navigate("/billing"); return; }
    if (form.recipients.length === 0) return toast.error("At least one recipient");
    setCreating(true);
    try {
      const { data } = await api.post("/reports", {
        day_of_month: form.day_of_month,
        period: form.period,
        recipients: form.recipients,
        cc: form.cc.length ? form.cc : null,
        note: form.note || null,
      });
      setSchedules((prev) => [data, ...prev]);
      toast.success("Schedule created");
      setForm({ day_of_month: 1, period: "last_month", recipients: [user?.email].filter(Boolean), cc: [], note: "" });
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to create schedule");
    } finally { setCreating(false); }
  };

  const toggleEnabled = async (s) => {
    try {
      const { data } = await api.patch(`/reports/${s.id}`, { ...s, enabled: !s.enabled });
      setSchedules((prev) => prev.map((x) => x.id === s.id ? data : x));
    } catch { toast.error("Failed to update"); }
  };

  const runNow = async (id) => {
    try {
      const { data } = await api.post(`/reports/${id}/run`);
      if (data.ok) {
        toast.success("Report sent");
        load();
      } else {
        toast.error(data.error || "Run failed");
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Run failed");
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this schedule?")) return;
    await api.delete(`/reports/${id}`);
    setSchedules((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="p-8 max-w-4xl" data-testid="reports-page">
      <div className="overline">Automation</div>
      <h1 className="font-display font-bold text-4xl tracking-tight leading-none mt-2 mb-2">Reports</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-6">
        Generate money summaries on demand and schedule them to email automatically to your accountant, spouse, or yourself.
      </p>

      {!isPro && (
        <div className="border-l-4 border-[hsl(var(--primary))] bg-[var(--surface-tint)] p-4 mb-6 flex items-start gap-3" data-testid="pro-banner">
          <Crown size={20} weight="duotone" className="text-[hsl(var(--primary))] mt-0.5" />
          <div className="flex-1">
            <div className="font-medium text-sm">Scheduled reports is a Pro feature</div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              Upgrade to send automatic monthly money-summary emails to anyone.
            </div>
          </div>
          <Button className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]" onClick={() => navigate("/billing")}>
            See plans
          </Button>
        </div>
      )}

      {/* New schedule form */}
      <div className="modern-card p-6 mb-8">
        <div className="overline mb-4">New schedule</div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <div>
            <Label className="overline">Day of month</Label>
            <Select value={String(form.day_of_month)} onValueChange={(v) => setForm({...form, day_of_month: parseInt(v)})}>
              <SelectTrigger className="rounded-none mt-1" data-testid="day-of-month"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-64">
                {DAYS.map((d) => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label className="overline">Period included</Label>
            <Select value={form.period} onValueChange={(v) => setForm({...form, period: v})}>
              <SelectTrigger className="rounded-none mt-1" data-testid="period-select"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(PERIOD_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Recipients */}
        <div className="mb-3">
          <Label className="overline">Recipients</Label>
          <div className="flex flex-wrap gap-1.5 p-2 border border-[var(--border)] mt-1 min-h-[40px]">
            {form.recipients.map((e) => (
              <span key={e} className="inline-flex items-center gap-1.5 px-2 py-1 bg-[var(--surface)] border border-[var(--border)] text-xs">
                {e}
                <button onClick={() => removeRecipient("recipients", e)} className="text-[var(--text-secondary)] hover:text-[var(--danger)]">×</button>
              </span>
            ))}
            {form.recipients.length === 0 && <span className="text-xs text-[var(--text-secondary)] py-1">No recipients</span>}
          </div>
        </div>

        <div className="mb-3">
          <Label className="overline">CC</Label>
          <div className="flex flex-wrap gap-1.5 p-2 border border-[var(--border)] mt-1 min-h-[40px]">
            {form.cc.map((e) => (
              <span key={e} className="inline-flex items-center gap-1.5 px-2 py-1 bg-[var(--surface)] border border-[var(--border)] text-xs">
                {e}
                <button onClick={() => removeRecipient("cc", e)} className="text-[var(--text-secondary)] hover:text-[var(--danger)]">×</button>
              </span>
            ))}
            {form.cc.length === 0 && <span className="text-xs text-[var(--text-secondary)] py-1">No CC</span>}
          </div>
        </div>

        <div className="flex gap-2 mb-3">
          <Input
            type="email"
            placeholder="Add email and press Enter"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); addRecipient("recipients", draft); setDraft(""); }
            }}
            className="rounded-none h-9 flex-1"
            data-testid="recipient-input"
          />
          <Button variant="outline" className="rounded-none h-9" onClick={() => { addRecipient("recipients", draft); setDraft(""); }} data-testid="add-to">
            Add to
          </Button>
          <Button variant="outline" className="rounded-none h-9" onClick={() => { addRecipient("cc", draft); setDraft(""); }} data-testid="add-cc">
            Add CC
          </Button>
        </div>

        {contacts.length > 0 && (
          <div className="mb-3">
            <div className="overline mb-1.5">Quick CC from contacts</div>
            <div className="flex flex-wrap gap-1.5">
              {contacts.map((c) => {
                const taken = form.recipients.includes(c.email) || form.cc.includes(c.email);
                return (
                  <button
                    key={c.id}
                    disabled={taken}
                    onClick={() => addRecipient("cc", c.email)}
                    className={`text-xs px-2 py-1 border ${taken ? "border-[var(--border)] opacity-50 cursor-not-allowed" : "border-[var(--border)] hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))]"}`}
                  >
                    {c.name ? `${c.name} <${c.email}>` : c.email}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <Label className="overline">Note (optional)</Label>
          <textarea
            rows={2}
            value={form.note}
            onChange={(e) => setForm({...form, note: e.target.value})}
            placeholder="A friendly message included in the email body"
            className="w-full text-sm p-2 mt-1 border border-[var(--border)] rounded-md bg-[var(--surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--primary))]"
            data-testid="note-input"
          />
        </div>

        <div className="mt-4 flex justify-end">
          <Button
            className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
            onClick={create}
            disabled={creating}
            data-testid="create-schedule"
          >
            <Plus size={14} className="mr-1" /> {creating ? "Creating…" : "Create schedule"}
          </Button>
        </div>
      </div>

      {/* List */}
      <div className="overline mb-2">Active schedules · {schedules.length}</div>
      <div className="modern-card overflow-hidden">
        {loading && <div className="p-8 text-center text-[var(--text-secondary)] text-sm">Loading…</div>}
        {!loading && schedules.length === 0 && (
          <div className="p-10 text-center text-[var(--text-secondary)] text-sm">
            <CalendarBlank size={24} className="inline-block mr-1 align-text-bottom" />
            No schedules yet. Create one above.
          </div>
        )}
        {schedules.map((s) => (
          <div key={s.id} className="p-4 border-b border-[var(--border)] last:border-b-0 flex flex-wrap gap-4 items-center" data-testid={`schedule-${s.id}`}>
            <div className="flex-1 min-w-[200px]">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm">{s.name}</span>
                <Switch checked={s.enabled} onCheckedChange={() => toggleEnabled(s)} data-testid={`toggle-${s.id}`} />
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-1 font-mono-num">
                Day {s.day_of_month} · {PERIOD_LABELS[s.period]} · to {s.recipients.join(", ")}
                {s.cc.length > 0 && ` · CC ${s.cc.join(", ")}`}
              </div>
              {s.last_run_at && (
                <div className="text-xs text-[var(--text-secondary)] mt-1">
                  Last run: {new Date(s.last_run_at).toLocaleString()} · {s.last_status}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="rounded-none h-8" onClick={() => runNow(s.id)} data-testid={`run-${s.id}`}>
                <PaperPlaneTilt size={12} className="mr-1" /> Send now
              </Button>
              <Button variant="outline" className="rounded-none h-8 border-[var(--danger)] text-[var(--danger)] hover:bg-[hsl(var(--destructive)/0.1)]" onClick={() => remove(s.id)} data-testid={`delete-${s.id}`}>
                <Trash size={12} />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
