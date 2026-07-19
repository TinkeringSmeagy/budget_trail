import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import Spending from "@/pages/Spending";
import { CategoryChip } from "@/components/CategoryChip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { toast } from "sonner";
import { Vault, DownloadSimple, Lock, ChartLineUp, Receipt, ChartPie, Clock } from "@phosphor-icons/react";

const API = process.env.REACT_APP_BACKEND_URL;
const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

export default function PublicShare() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("pl");
  const [extOpen, setExtOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await axios.get(`${API}/api/share/${token}/info`);
        setInfo(data);
      } catch {
        setInfo({ active: false, name: "Unknown" });
      } finally { setLoading(false); }
    })();
  }, [token]);

  if (loading) return <div className="min-h-screen flex items-center justify-center overline">Loading…</div>;

  if (!info?.active) {
    return (
      <ExpiredView token={token} info={info} onRequestExt={() => setExtOpen(true)} />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <header className="border-b border-[var(--border)] px-4 sm:px-6 py-4 bg-[var(--surface)]">
        <div className="flex items-center gap-3 max-w-[1400px] mx-auto flex-wrap">
          <Vault size={22} weight="duotone" className="text-[hsl(var(--primary))]" />
          <div>
            <div className="font-display font-bold tracking-tight">Smeagy Ledger</div>
            <div className="text-xs text-[var(--text-secondary)]">Shared by {info.owner_name} · {info.name}</div>
          </div>
          <div className="ml-auto flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Clock size={12} /> Expires {new Date(info.expires_at).toLocaleDateString()}
            <Button variant="outline" className="rounded-none h-7 px-2 text-xs" onClick={() => setExtOpen(true)} data-testid="request-extension-button">
              Request extension
            </Button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="border-b border-[var(--border)] px-4 sm:px-6 bg-[var(--surface)]">
        <div className="max-w-[1400px] mx-auto flex gap-1 overflow-x-auto" role="tablist">
          {[
            { id: "pl", label: "P&L", icon: ChartLineUp },
            { id: "ledger", label: "Ledger", icon: Receipt },
            { id: "spending", label: "Spending", icon: ChartPie },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              data-testid={`tab-${id}`}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
                tab === id ? "border-[hsl(var(--primary))] text-[hsl(var(--primary))]" : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
          {info.allow_download && (
            <div className="ml-auto flex items-center gap-2 py-2">
              <Button variant="outline" className="rounded-none h-8 text-xs" asChild>
                <a href={`${API}/api/share/${token}/export.csv`} target="_blank" rel="noreferrer" data-testid="download-csv">
                  <DownloadSimple size={12} className="mr-1" /> CSV
                </a>
              </Button>
              <Button variant="outline" className="rounded-none h-8 text-xs" asChild>
                <a href={`${API}/api/share/${token}/export.pdf`} target="_blank" rel="noreferrer" data-testid="download-pdf">
                  <DownloadSimple size={12} className="mr-1" /> PDF
                </a>
              </Button>
            </div>
          )}
        </div>
      </div>

      <main className="max-w-[1400px] mx-auto">
        {tab === "pl" && <SharedPL token={token} />}
        {tab === "ledger" && <SharedLedger token={token} />}
        {tab === "spending" && <Spending tokenMode={token} />}
      </main>

      <ExtensionDialog token={token} open={extOpen} onOpenChange={setExtOpen} />
    </div>
  );
}

function SharedPL({ token }) {
  const [pl, setPl] = useState(null);
  useEffect(() => {
    axios.get(`${API}/api/share/${token}/pl`).then(({ data }) => setPl(data));
  }, [token]);
  if (!pl) return <div className="p-8 overline">Loading…</div>;
  const t = pl.totals;
  return (
    <div className="p-4 sm:p-8">
      <div className="overline">Household P&amp;L</div>
      <h2 className="font-display font-bold text-3xl sm:text-4xl tracking-tight mt-2 mb-6">Profit &amp; Loss</h2>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 border-l border-t border-[var(--border)] mb-6"
           style={{ borderRight: "1px solid var(--border)", borderBottom: "1px solid var(--border)" }}>
        <Kpi label="Revenue" value={fmt(t.revenue)} accent="num-positive" />
        <Kpi label="Fixed Costs" value={fmt(t.fixed_cost)} />
        <Kpi label="Discretionary" value={fmt(t.discretionary)} />
        <Kpi label="Assets" value={fmt(t.asset)} />
      </div>

      <div className="modern-card p-6 mb-6">
        <div className="overline">Net income</div>
        <div className={`font-display font-bold text-4xl font-mono-num tracking-tight mt-1 ${pl.net_income >= 0 ? "num-positive" : "num-negative"}`}>
          {fmt(pl.net_income)}
        </div>
        <div className="text-xs text-[var(--text-secondary)] mt-1">
          Savings rate: {((pl.savings_rate || 0) * 100).toFixed(1)}% · {pl.transaction_count} transactions
        </div>
        {pl.monthly.length > 0 && (
          <ResponsiveContainer width="100%" height={240} className="mt-4">
            <BarChart data={pl.monthly}>
              <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="month" fontSize={11} />
              <YAxis fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
              <Tooltip formatter={(v) => fmt(v)} contentStyle={{ borderRadius: 0, fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="income" name="Income" fill="hsl(var(--cat-income))" />
              <Bar dataKey="essentials" name="Essentials" fill="hsl(var(--cat-essentials))" />
              <Bar dataKey="lifestyle" name="Lifestyle" fill="hsl(var(--cat-lifestyle))" />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

function SharedLedger({ token }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    axios.get(`${API}/api/share/${token}/transactions`).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  }, [token]);
  return (
    <div className="p-4 sm:p-8">
      <div className="overline">Transactions</div>
      <h2 className="font-display font-bold text-3xl sm:text-4xl tracking-tight mt-2 mb-4">Ledger</h2>
      <p className="text-sm text-[var(--text-secondary)] mb-4">{rows.length} transactions (read-only)</p>
      <div className="border border-[var(--border)] overflow-x-auto">
        <table className="w-full ledger-table">
          <thead>
            <tr>
              <th className="text-left w-28">Date</th>
              <th className="text-left">Description</th>
              <th className="text-right w-32">Amount</th>
              <th className="text-left w-40">Category</th>
              <th className="text-left">Comment</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={5} className="text-center py-8 text-[var(--text-secondary)]">Loading…</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} data-testid={`shared-txn-${r.id}`}>
                <td className="font-mono-num text-[var(--text-secondary)]">{r.date}</td>
                <td>{r.description}</td>
                <td className={`text-right font-mono-num ${r.amount >= 0 ? "num-positive" : "num-negative"}`}>{fmt(r.amount)}</td>
                <td><CategoryChip cat={r.category} /></td>
                <td className="text-xs text-[var(--text-secondary)]">{r.comment || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Kpi({ label, value, accent }) {
  return (
    <div className="kpi-card">
      <div className="overline mb-2">{label}</div>
      <div className={`font-display font-bold text-2xl sm:text-3xl font-mono-num tracking-tight ${accent || ""}`}>{value}</div>
    </div>
  );
}

function ExpiredView({ token, info, onRequestExt }) {
  const [open, setOpen] = useState(true);
  useEffect(() => { setOpen(true); }, []);
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="modern-card p-8 max-w-md w-full">
        <Lock size={28} weight="duotone" className="text-[var(--text-secondary)] mb-3" />
        <div className="overline">Access ended</div>
        <h1 className="font-display font-bold text-2xl tracking-tight mt-1 mb-3">
          This shared dashboard is {info?.revoked ? "revoked" : "expired"}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mb-5">
          You can request an extension. The owner will review your justification and approve or reject it.
        </p>
        <Button className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]" onClick={() => setOpen(true)}>
          Request extension
        </Button>
      </div>
      <ExtensionDialog token={token} open={open} onOpenChange={setOpen} />
    </div>
  );
}

function ExtensionDialog({ token, open, onOpenChange }) {
  const [days, setDays] = useState(30);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [justification, setJustification] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (justification.trim().length < 3) return toast.error("Please provide a justification");
    setBusy(true);
    try {
      await axios.post(`${API}/api/share/${token}/extension`, {
        requested_days: days,
        justification,
        requester_name: name || null,
        requester_email: email || null,
      });
      setSent(true);
      toast.success("Request sent");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to send");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setSent(false); }}>
      <DialogContent className="max-w-md rounded-none" data-testid="extension-dialog">
        <DialogHeader>
          <DialogTitle>Request access extension</DialogTitle>
          <DialogDescription>
            The owner will see your justification and decide. You&apos;ll need to refresh once they approve.
          </DialogDescription>
        </DialogHeader>
        {sent ? (
          <div className="py-4 text-sm">
            <div className="text-[var(--success)] font-medium">Your request has been sent.</div>
            <div className="text-xs text-[var(--text-secondary)] mt-1">
              Check back later, or ask the owner to refresh the link.
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <Label className="overline mb-1 block">Your name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} className="rounded-none" data-testid="ext-name" />
            </div>
            <div>
              <Label className="overline mb-1 block">Your email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-none" data-testid="ext-email" />
            </div>
            <div>
              <Label className="overline mb-1 block">Days requested</Label>
              <Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(parseInt(e.target.value) || 30)} className="rounded-none w-32" data-testid="ext-days" />
            </div>
            <div>
              <Label className="overline mb-1 block">Justification</Label>
              <textarea
                rows={4}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="e.g., I'm still finalizing your Q1 tax filing and need access through April 15."
                className="w-full text-sm p-2 border border-[var(--border)] rounded-none focus:outline-none focus:ring-1 focus:ring-[hsl(var(--primary))]"
                data-testid="ext-justification"
              />
            </div>
            <Button onClick={submit} disabled={busy} className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)] w-full" data-testid="ext-submit">
              {busy ? "Sending…" : "Send request"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
