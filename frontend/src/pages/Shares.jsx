import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Trash, Copy, Crown, ShareNetwork, Eye, Lock, ArrowClockwise, CheckCircle, XCircle } from "@phosphor-icons/react";

export default function Shares() {
  const navigate = useNavigate();
  const [shares, setShares] = useState([]);
  const [isPro, setIsPro] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [extDialog, setExtDialog] = useState(null); // {share, extensions: []}
  const [form, setForm] = useState({ name: "", expires_in_days: 30, allow_download: true });

  const load = async () => {
    setLoading(true);
    try {
      const [s, p] = await Promise.all([
        api.get("/shares"),
        api.get("/subscription/status"),
      ]);
      setShares(s.data);
      setIsPro(!!p.data.active);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!isPro) { toast.info("Shared dashboard is a Pro feature"); navigate("/billing"); return; }
    setCreating(true);
    try {
      const { data } = await api.post("/shares", form);
      setShares((prev) => [data, ...prev]);
      setForm({ name: "", expires_in_days: 30, allow_download: true });
      toast.success("Share link created");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to create");
    } finally { setCreating(false); }
  };

  const copyLink = (token) => {
    const url = `${window.location.origin}/share/${token}`;
    navigator.clipboard.writeText(url);
    toast.success("Link copied");
  };

  const extend = async (s, days) => {
    try {
      const { data } = await api.post(`/shares/${s.id}/extend`, { additional_days: days });
      setShares((prev) => prev.map((x) => x.id === s.id ? { ...x, ...data } : x));
      toast.success(`Extended +${days} days`);
    } catch { toast.error("Extend failed"); }
  };

  const revoke = async (id) => {
    if (!window.confirm("Revoke this link? Anyone with the URL will lose access immediately.")) return;
    await api.post(`/shares/${id}/revoke`);
    setShares((prev) => prev.map((x) => x.id === id ? { ...x, revoked: true } : x));
    toast.success("Revoked");
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this share link permanently?")) return;
    await api.delete(`/shares/${id}`);
    setShares((prev) => prev.filter((s) => s.id !== id));
  };

  const openExtensions = async (s) => {
    try {
      const { data } = await api.get(`/shares/${s.id}/extensions`);
      setExtDialog({ share: s, extensions: data });
    } catch { toast.error("Failed to load extensions"); }
  };

  const respondExtension = async (extId, action) => {
    try {
      await api.post(`/shares/${extDialog.share.id}/extensions/${extId}/${action}`);
      toast.success(`Extension ${action}d`);
      const { data } = await api.get(`/shares/${extDialog.share.id}/extensions`);
      setExtDialog({ ...extDialog, extensions: data });
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed");
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-4xl" data-testid="shares-page">
      <div className="overline">Read-only sharing</div>
      <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2 mb-2">Shared dashboards</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-6">
        Create a read-only link your accountant (or anyone) can use to view your ledger, P&amp;L, and spending report — no account required.
      </p>

      {!isPro && (
        <div className="border-l-4 border-[var(--primary)] bg-[#eef2ff] p-4 mb-6 flex items-start gap-3" data-testid="pro-banner">
          <Crown size={20} weight="duotone" className="text-[var(--primary)] mt-0.5" />
          <div className="flex-1">
            <div className="font-medium text-sm">Shared dashboard is a Pro feature</div>
            <div className="text-xs text-[var(--text-secondary)]">Upgrade to share your data with your accountant securely.</div>
          </div>
          <Button className="rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]" onClick={() => navigate("/billing")}>
            See plans
          </Button>
        </div>
      )}

      {/* Create form */}
      <div className="border border-[var(--border)] p-5 mb-8">
        <div className="overline mb-3">New share link</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <Label className="overline mb-1 block">Label</Label>
            <Input value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} placeholder="My accountant" className="rounded-none" data-testid="share-name" />
          </div>
          <div>
            <Label className="overline mb-1 block">Expires in (days)</Label>
            <Input type="number" min={1} max={365} value={form.expires_in_days} onChange={(e) => setForm({...form, expires_in_days: parseInt(e.target.value) || 30})} className="rounded-none" data-testid="share-days" />
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="flex-1">
              <Label className="overline mb-1 block">Allow CSV/PDF download</Label>
              <Switch checked={form.allow_download} onCheckedChange={(v) => setForm({...form, allow_download: v})} data-testid="share-download" />
            </div>
          </div>
        </div>
        <Button onClick={create} disabled={creating} className="mt-4 rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]" data-testid="create-share">
          <Plus size={14} className="mr-1" /> {creating ? "Creating…" : "Create link"}
        </Button>
      </div>

      {/* List */}
      <div className="overline mb-2">Active links · {shares.length}</div>
      <div className="space-y-3">
        {loading && <div className="border border-[var(--border)] p-6 text-center text-[var(--text-secondary)] text-sm">Loading…</div>}
        {!loading && shares.length === 0 && (
          <div className="border border-[var(--border)] p-10 text-center text-[var(--text-secondary)] text-sm">
            <ShareNetwork size={20} className="inline-block mr-1 align-text-bottom" /> No links yet.
          </div>
        )}
        {shares.map((s) => {
          const expired = !s.revoked && new Date(s.expires_at) < new Date();
          const active = !s.revoked && !expired;
          return (
            <div key={s.id} className="border border-[var(--border)] p-4" data-testid={`share-${s.id}`}>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <div className="font-medium text-sm">{s.name}</div>
                {active && <span className="chip chip-revenue">Active</span>}
                {expired && <span className="chip chip-uncategorized">Expired</span>}
                {s.revoked && <span className="chip chip-discretionary">Revoked</span>}
                {s.pending_extensions > 0 && (
                  <button
                    onClick={() => openExtensions(s)}
                    className="ml-auto text-xs text-[var(--primary)] underline"
                    data-testid={`pending-ext-${s.id}`}
                  >
                    {s.pending_extensions} extension request{s.pending_extensions > 1 ? "s" : ""} →
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2 items-center mb-3">
                <code className="text-xs bg-[var(--surface)] px-2 py-1 border border-[var(--border)] flex-1 min-w-0 truncate font-mono-num">
                  {window.location.origin}/share/{s.token}
                </code>
                <Button variant="outline" className="rounded-none h-8" onClick={() => copyLink(s.token)} data-testid={`copy-${s.id}`}>
                  <Copy size={12} className="mr-1" /> Copy
                </Button>
              </div>
              <div className="text-xs text-[var(--text-secondary)] flex flex-wrap gap-3 items-center">
                <span><Eye size={12} className="inline mr-1" /> {s.view_count} views</span>
                <span>Expires {new Date(s.expires_at).toLocaleDateString()}</span>
                <span>{s.allow_download ? "Downloads enabled" : "View-only"}</span>
                <div className="ml-auto flex gap-2">
                  <Button variant="outline" className="rounded-none h-7 px-2 text-xs" onClick={() => extend(s, 30)} data-testid={`extend-${s.id}`}>
                    <ArrowClockwise size={11} className="mr-1" /> +30 days
                  </Button>
                  <Button variant="outline" className="rounded-none h-7 px-2 text-xs" onClick={() => openExtensions(s)}>
                    Extensions
                  </Button>
                  {!s.revoked && (
                    <Button variant="outline" className="rounded-none h-7 px-2 text-xs border-[var(--warning)] text-[var(--warning)]" onClick={() => revoke(s.id)} data-testid={`revoke-${s.id}`}>
                      <Lock size={11} className="mr-1" /> Revoke
                    </Button>
                  )}
                  <Button variant="outline" className="rounded-none h-7 px-2 text-xs border-[var(--danger)] text-[var(--danger)]" onClick={() => remove(s.id)} data-testid={`delete-${s.id}`}>
                    <Trash size={11} />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Extension review dialog */}
      <Dialog open={!!extDialog} onOpenChange={(o) => !o && setExtDialog(null)}>
        <DialogContent className="max-w-lg rounded-none">
          <DialogHeader>
            <DialogTitle>Extension requests · {extDialog?.share?.name}</DialogTitle>
          </DialogHeader>
          {extDialog?.extensions.length === 0 ? (
            <div className="text-sm text-[var(--text-secondary)] py-6 text-center">No requests yet.</div>
          ) : (
            <div className="space-y-3 max-h-[60vh] overflow-auto">
              {extDialog?.extensions.map((e) => (
                <div key={e.id} className="border border-[var(--border)] p-3" data-testid={`ext-${e.id}`}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium">+{e.requested_days} days</span>
                    <span className={`chip ${e.status === "pending" ? "chip-uncategorized" : e.status === "approved" ? "chip-revenue" : "chip-discretionary"}`}>
                      {e.status}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)] ml-auto">
                      {new Date(e.created_at).toLocaleString()}
                    </span>
                  </div>
                  {(e.requester_name || e.requester_email) && (
                    <div className="text-xs text-[var(--text-secondary)]">
                      From: {e.requester_name || ""} {e.requester_email && `<${e.requester_email}>`}
                    </div>
                  )}
                  <div className="text-sm mt-2 whitespace-pre-wrap">{e.justification}</div>
                  {e.status === "pending" && (
                    <div className="flex gap-2 mt-3">
                      <Button className="rounded-none h-8 bg-[var(--success)] hover:bg-emerald-700" onClick={() => respondExtension(e.id, "approve")} data-testid={`approve-${e.id}`}>
                        <CheckCircle size={14} className="mr-1" /> Approve
                      </Button>
                      <Button variant="outline" className="rounded-none h-8 border-[var(--danger)] text-[var(--danger)]" onClick={() => respondExtension(e.id, "reject")} data-testid={`reject-${e.id}`}>
                        <XCircle size={14} className="mr-1" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
