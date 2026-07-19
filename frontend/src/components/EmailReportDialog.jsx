import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { PaperPlaneTilt, X, Plus, BookmarkSimple } from "@phosphor-icons/react";

/**
 * EmailReportDialog
 * Sends generated P&L PDF via Resend with user confirmation.
 * Includes period preset selector (default: Last month) and date inputs.
 */
export default function EmailReportDialog({ open, onOpenChange, userEmail }) {
  const [to, setTo] = useState([]);
  const [cc, setCc] = useState([]);
  const [note, setNote] = useState("");
  const [contacts, setContacts] = useState([]);
  const [draftEmail, setDraftEmail] = useState("");
  const [draftContext, setDraftContext] = useState("to");
  const [preset, setPreset] = useState("last_month");
  const [range, setRange] = useState({ from: "", to: "" });
  const [sending, setSending] = useState(false);

  // Compute date range for a preset
  function presetRange(p) {
    const today = new Date();
    const y = today.getFullYear();
    const m = today.getMonth();
    const iso = (d) => d.toISOString().slice(0, 10);
    if (p === "last_month") return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    if (p === "this_month") return { from: iso(new Date(y, m, 1)), to: iso(today) };
    if (p === "ytd") return { from: `${y}-01-01`, to: iso(today) };
    if (p === "last_3") return { from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m + 1, 0)) };
    if (p === "all") return { from: "", to: "" };
    return { from: "", to: "" };
  }

  useEffect(() => {
    if (!open) return;
    setTo([userEmail].filter(Boolean));
    setCc([]);
    setNote("");
    setDraftEmail("");
    setPreset("last_month");
    setRange(presetRange("last_month"));
    api.get("/contacts").then(({ data }) => setContacts(data)).catch(() => setContacts([]));
  }, [open, userEmail]);

  const applyPreset = (p) => {
    setPreset(p);
    if (p !== "custom") setRange(presetRange(p));
  };

  const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  const addEmail = (target, email) => {
    const e = email.trim().toLowerCase();
    if (!e || !validEmail(e)) return toast.error("Invalid email");
    const list = target === "to" ? to : cc;
    if (list.includes(e)) return;
    if (target === "to") setTo([...to, e]);
    else setCc([...cc, e]);
  };

  const removeEmail = (target, email) => {
    if (target === "to") setTo(to.filter((x) => x !== email));
    else setCc(cc.filter((x) => x !== email));
  };

  const saveAsContact = async (email) => {
    try {
      const { data } = await api.post("/contacts", { email });
      setContacts((prev) => prev.find((c) => c.email === data.email) ? prev : [...prev, data]);
      toast.success(`Saved ${email}`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Could not save contact");
    }
  };

  const send = async () => {
    if (to.length === 0) return toast.error("At least one recipient required");
    setSending(true);
    try {
      const payload = {
        to,
        cc: cc.length ? cc : null,
        note: note || null,
        from_: range.from || null,
        to_date: range.to || null,
      };
      const { data } = await api.post("/email/pl-report", payload);
      toast.success(`Sent to ${data.to.length} recipient${data.to.length > 1 ? "s" : ""}`);
      onOpenChange(false);
    } catch (err) {
      const detail = err.response?.data?.detail || "";
      if (err.response?.status === 502 && detail.includes("verify a domain")) {
        toast.error("Resend test mode: only your verified account email can receive. Verify a domain at resend.com/domains to send to other recipients.");
      } else if (err.response?.status === 402) {
        toast.error("Pro subscription required to email reports");
      } else {
        toast.error(detail || "Failed to send");
      }
    } finally {
      setSending(false);
    }
  };

  const Chip = ({ email, target }) => (
    <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-[var(--surface)] border border-[var(--border)] text-xs">
      {email}
      <button
        onClick={() => saveAsContact(email)}
        title="Save as contact"
        className="text-[var(--text-secondary)] hover:text-[hsl(var(--primary))]"
      ><BookmarkSimple size={11} /></button>
      <button
        onClick={() => removeEmail(target, email)}
        title="Remove"
        className="text-[var(--text-secondary)] hover:text-[var(--danger)]"
      ><X size={11} /></button>
    </span>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-none" data-testid="email-dialog">
        <DialogHeader>
          <DialogTitle className="font-display tracking-tight">Email P&amp;L Report</DialogTitle>
          <DialogDescription>
            Generates a PDF P&amp;L statement covering all your transactions and emails it to the recipients below.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          {/* Period */}
          <div>
            <div className="overline mb-1">Report period</div>
            <div className="flex flex-wrap gap-2 items-center">
              <select
                value={preset}
                onChange={(e) => applyPreset(e.target.value)}
                className="border border-[var(--border)] text-xs px-2 h-9 rounded-none bg-[var(--surface)]"
                data-testid="email-preset"
              >
                <option value="last_month">Last month</option>
                <option value="this_month">This month</option>
                <option value="last_3">Last 3 months</option>
                <option value="ytd">Year to date</option>
                <option value="all">All time</option>
                <option value="custom">Custom…</option>
              </select>
              {preset === "custom" && (
                <>
                  <Input type="date" className="rounded-none h-9 w-36" value={range.from} onChange={(e) => setRange({...range, from: e.target.value})} data-testid="email-from" />
                  <span className="text-xs text-[var(--text-secondary)]">to</span>
                  <Input type="date" className="rounded-none h-9 w-36" value={range.to} onChange={(e) => setRange({...range, to: e.target.value})} data-testid="email-to" />
                </>
              )}
            </div>
            {(range.from || range.to) && preset !== "custom" && (
              <div className="text-xs text-[var(--text-secondary)] mt-1 font-mono-num">
                {range.from || "…"} → {range.to || "…"}
              </div>
            )}
          </div>

          {/* To */}
          <div>
            <div className="overline mb-1">To</div>
            <div className="flex flex-wrap gap-1.5 p-2 border border-[var(--border)] min-h-[40px]">
              {to.map((e) => <Chip key={e} email={e} target="to" />)}
              {to.length === 0 && <span className="text-xs text-[var(--text-secondary)] py-1">No recipients</span>}
            </div>
          </div>

          {/* CC */}
          <div>
            <div className="overline mb-1">CC</div>
            <div className="flex flex-wrap gap-1.5 p-2 border border-[var(--border)] min-h-[40px]">
              {cc.map((e) => <Chip key={e} email={e} target="cc" />)}
              {cc.length === 0 && <span className="text-xs text-[var(--text-secondary)] py-1">No CC</span>}
            </div>
          </div>

          {/* Add email */}
          <div>
            <div className="overline mb-1">Add email</div>
            <div className="flex gap-2">
              <select
                value={draftContext}
                onChange={(e) => setDraftContext(e.target.value)}
                className="border border-[var(--border)] text-xs px-2 h-9 rounded-none bg-[var(--surface)]"
                data-testid="recipient-context"
              >
                <option value="to">To</option>
                <option value="cc">CC</option>
              </select>
              <Input
                type="email"
                placeholder="email@example.com"
                value={draftEmail}
                onChange={(e) => setDraftEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addEmail(draftContext, draftEmail);
                    setDraftEmail("");
                  }
                }}
                className="rounded-none h-9 flex-1"
                data-testid="recipient-input"
              />
              <Button
                variant="outline"
                className="rounded-none h-9"
                onClick={() => { addEmail(draftContext, draftEmail); setDraftEmail(""); }}
                data-testid="add-recipient"
              >
                <Plus size={12} className="mr-1" /> Add
              </Button>
            </div>
          </div>

          {/* Saved contacts */}
          {contacts.length > 0 && (
            <div>
              <div className="overline mb-1">Saved contacts · click to add as CC</div>
              <div className="flex flex-wrap gap-1.5">
                {contacts.map((c) => {
                  const inAny = to.includes(c.email) || cc.includes(c.email);
                  return (
                    <button
                      key={c.id}
                      disabled={inAny}
                      onClick={() => addEmail("cc", c.email)}
                      className={`text-xs px-2 py-1 border ${inAny ? "border-[var(--border)] text-[var(--text-secondary)] opacity-50 cursor-not-allowed" : "border-[var(--border)] hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))]"}`}
                      data-testid={`contact-${c.email}`}
                    >
                      {c.name ? `${c.name} <${c.email}>` : c.email}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Note */}
          <div>
            <div className="overline mb-1">Note (optional)</div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="e.g., Hi Sarah, here's last month's P&L for review."
              className="w-full text-sm p-2 border border-[var(--border)] rounded-none focus:outline-none focus:ring-1 focus:ring-[hsl(var(--primary))] font-sans"
              data-testid="email-note"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-[var(--border)]">
          <Button variant="outline" className="rounded-none" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
            onClick={send}
            disabled={sending || to.length === 0}
            data-testid="email-send-button"
          >
            <PaperPlaneTilt size={14} className="mr-2" />
            {sending ? "Sending…" : `Send to ${to.length + cc.length} recipient${to.length + cc.length > 1 ? "s" : ""}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
