import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api, { API } from "@/lib/api";
import { CategoryChip } from "@/components/CategoryChip";
import { useAuth } from "@/context/AuthContext";
import EmailReportDialog from "@/components/EmailReportDialog";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Paperclip, MagnifyingGlass, Trash, X, DownloadSimple, Lock, Crown, EnvelopeSimple } from "@phosphor-icons/react";

const CATS = ["revenue", "fixed_cost", "discretionary", "asset", "uncategorized"];

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);

export default function Ledger() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [filterCat, setFilterCat] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isPro, setIsPro] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [emailOpen, setEmailOpen] = useState(false);
  const fileInputs = useRef({});

  useEffect(() => {
    api.get("/subscription/status").then(({ data }) => setIsPro(!!data.active)).catch(() => {});
  }, []);

  const doExport = async (kind) => {
    if (!isPro) {
      toast.info("Tax-Ready Export is a Pro feature");
      navigate("/billing");
      return;
    }
    try {
      const url = kind === "csv" ? "/export/transactions.csv" : "/export/pl.pdf";
      const resp = await api.get(url, { responseType: "blob" });
      const blob = new Blob([resp.data], { type: kind === "csv" ? "text/csv" : "application/pdf" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = kind === "csv" ? "smeagy-transactions.csv" : "smeagy-pl.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      toast.success(`${kind.toUpperCase()} exported`);
    } catch (err) {
      if (err.response?.status === 402) {
        toast.error("Pro subscription required");
        navigate("/billing");
      } else {
        toast.error("Export failed");
      }
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const params = {};
      if (filterCat !== "all") params.category = filterCat;
      if (search) params.search = search;
      const { data } = await api.get("/transactions", { params });
      setRows(data.items);
    } catch {
      toast.error("Failed to load transactions");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [filterCat]);

  // Bulk operations
  const toggleRow = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAll = () => {
    if (selectedIds.size === rows.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(rows.map((r) => r.id)));
  };
  const clearSelection = () => setSelectedIds(new Set());

  const bulkCategorize = async (category) => {
    if (selectedIds.size === 0) return;
    try {
      const { data } = await api.post("/transactions/bulk", {
        ids: Array.from(selectedIds),
        action: "categorize",
        category,
      });
      toast.success(`Recategorized ${data.matched ?? data.updated} transactions`);
      clearSelection();
      await load();
    } catch {
      toast.error("Bulk update failed");
    }
  };
  const bulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Delete ${selectedIds.size} transaction${selectedIds.size > 1 ? "s" : ""}?`)) return;
    try {
      const { data } = await api.post("/transactions/bulk", {
        ids: Array.from(selectedIds),
        action: "delete",
      });
      toast.success(`Deleted ${data.deleted} transactions`);
      clearSelection();
      await load();
    } catch {
      toast.error("Bulk delete failed");
    }
  };

  const updateRow = async (id, patch) => {
    try {
      const { data } = await api.patch(`/transactions/${id}`, patch);
      setRows((prev) => prev.map((r) => (r.id === id ? data : r)));
    } catch {
      toast.error("Update failed");
    }
  };

  const deleteRow = async (id) => {
    if (!window.confirm("Delete this transaction?")) return;
    await api.delete(`/transactions/${id}`);
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const uploadReceipt = async (txnId, file) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const { data } = await api.post(`/transactions/${txnId}/receipt`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setRows((prev) => prev.map((r) => (r.id === txnId ? { ...r, receipt_id: data.receipt_id } : r)));
      toast.success("Receipt attached");
    } catch (e) {
      toast.error(e.response?.data?.detail || "Upload failed");
    }
  };

  const openReceipt = async (receiptId) => {
    try {
      const resp = await api.get(`/receipts/${receiptId}/download`, { responseType: "blob" });
      const url = URL.createObjectURL(resp.data);
      setPreviewUrl(url);
    } catch {
      toast.error("Could not load receipt");
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-[1600px]" data-testid="ledger-page">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <div className="overline">Transactions</div>
          <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2">Ledger</h1>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="rounded-none" data-testid="export-menu">
              <DownloadSimple size={14} className="mr-2" /> Export
              {!isPro && <Lock size={11} className="ml-2 text-[var(--text-secondary)]" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="rounded-none">
            <DropdownMenuItem onClick={() => doExport("csv")} data-testid="export-csv">
              <DownloadSimple size={14} className="mr-2" /> Transactions CSV {!isPro && <Crown size={12} className="ml-auto text-[var(--primary)]" />}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => doExport("pdf")} data-testid="export-pdf">
              <DownloadSimple size={14} className="mr-2" /> P&amp;L Statement PDF {!isPro && <Crown size={12} className="ml-auto text-[var(--primary)]" />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                if (!isPro) { toast.info("Email reports is a Pro feature"); navigate("/billing"); return; }
                setEmailOpen(true);
              }}
              data-testid="email-pdf"
            >
              <EnvelopeSimple size={14} className="mr-2" /> Email P&amp;L Report {!isPro && <Crown size={12} className="ml-auto text-[var(--primary)]" />}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="border border-[var(--primary)] bg-[#eef2ff] px-4 py-2 mb-3 flex items-center gap-3" data-testid="bulk-action-bar">
          <span className="text-sm font-medium" data-testid="bulk-count">
            {selectedIds.size} selected
          </span>
          <span className="text-xs text-[var(--text-secondary)]">·</span>
          <Select onValueChange={bulkCategorize}>
            <SelectTrigger className="rounded-none h-8 w-48 bg-white" data-testid="bulk-category">
              <SelectValue placeholder="Set category…" />
            </SelectTrigger>
            <SelectContent>
              {CATS.map((c) => <SelectItem key={c} value={c}>{c.replace("_", " ")}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="rounded-none h-8 border-[var(--danger)] text-[var(--danger)] hover:bg-red-50"
            onClick={bulkDelete}
            data-testid="bulk-delete"
          >
            <Trash size={14} className="mr-1" /> Delete
          </Button>
          <button onClick={clearSelection} className="ml-auto text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]" data-testid="bulk-clear">
            Clear selection
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative">
          <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
          <Input
            placeholder="Search description…"
            className="rounded-none pl-8 w-72"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load()}
            data-testid="ledger-search"
          />
        </div>
        <Select value={filterCat} onValueChange={setFilterCat}>
          <SelectTrigger className="w-52 rounded-none" data-testid="filter-category">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {CATS.map((c) => <SelectItem key={c} value={c}>{c.replace("_", " ")}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" className="rounded-none" onClick={load} data-testid="ledger-refresh">Refresh</Button>
        <div className="ml-auto text-xs overline">{rows.length} rows</div>
      </div>

      {/* Table - desktop */}
      <div className="hidden md:block border border-[var(--border)] overflow-x-auto">
        <table className="w-full ledger-table">
          <thead>
            <tr>
              <th className="w-10">
                <Checkbox
                  checked={rows.length > 0 && selectedIds.size === rows.length}
                  onCheckedChange={toggleAll}
                  data-testid="select-all"
                />
              </th>
              <th className="text-left w-28">Date</th>
              <th className="text-left">Description</th>
              <th className="text-right w-32">Amount</th>
              <th className="text-left w-48">Category</th>
              <th className="text-left">Comment</th>
              <th className="text-left w-28">Receipt</th>
              <th className="w-10"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={8} className="text-center py-8 text-[var(--text-secondary)]">Loading…</td></tr>
            )}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={8} className="text-center py-12 text-[var(--text-secondary)]">
                No transactions. Import a CSV to get started.
              </td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} data-testid={`txn-row-${r.id}`} className={selectedIds.has(r.id) ? "bg-[var(--surface-hover)]" : ""}>
                <td>
                  <Checkbox
                    checked={selectedIds.has(r.id)}
                    onCheckedChange={() => toggleRow(r.id)}
                    data-testid={`row-checkbox-${r.id}`}
                  />
                </td>
                <td className="font-mono-num text-[var(--text-secondary)]">{r.date}</td>
                <td>{r.description}</td>
                <td className={`text-right font-mono-num ${r.amount >= 0 ? "num-positive" : "num-negative"}`}>
                  {fmt(r.amount)}
                </td>
                <td>
                  <Select value={r.category} onValueChange={(v) => updateRow(r.id, { category: v })}>
                    <SelectTrigger className="rounded-none h-8 border-[var(--border)]" data-testid={`category-select-${r.id}`}>
                      <CategoryChip cat={r.category} />
                    </SelectTrigger>
                    <SelectContent>
                      {CATS.map((c) => <SelectItem key={c} value={c}>{c.replace("_", " ")}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </td>
                <td>
                  <Input
                    defaultValue={r.comment || ""}
                    placeholder="Add note…"
                    className="rounded-none h-8 text-xs"
                    onBlur={(e) => {
                      if ((r.comment || "") !== e.target.value) updateRow(r.id, { comment: e.target.value });
                    }}
                    data-testid={`comment-input-${r.id}`}
                  />
                </td>
                <td>
                  {r.receipt_id ? (
                    <button
                      onClick={() => openReceipt(r.receipt_id)}
                      className="text-[var(--primary)] text-xs flex items-center gap-1 hover:underline"
                      data-testid={`view-receipt-${r.id}`}
                    >
                      <Paperclip size={14} /> View
                    </button>
                  ) : (
                    <>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        ref={(el) => (fileInputs.current[r.id] = el)}
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && uploadReceipt(r.id, e.target.files[0])}
                        data-testid={`receipt-file-${r.id}`}
                      />
                      <button
                        onClick={() => fileInputs.current[r.id]?.click()}
                        className="text-xs text-[var(--text-secondary)] flex items-center gap-1 hover:text-[var(--primary)]"
                        data-testid={`attach-receipt-${r.id}`}
                      >
                        <Paperclip size={14} /> Attach
                      </button>
                    </>
                  )}
                </td>
                <td>
                  <button onClick={() => deleteRow(r.id)} className="text-[var(--text-secondary)] hover:text-[var(--danger)]" data-testid={`delete-txn-${r.id}`}>
                    <Trash size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-2" data-testid="ledger-mobile-list">
        {loading && (
          <div className="border border-[var(--border)] p-6 text-center text-[var(--text-secondary)] text-sm">Loading…</div>
        )}
        {!loading && rows.length === 0 && (
          <div className="border border-[var(--border)] p-8 text-center text-[var(--text-secondary)] text-sm">
            No transactions. Import a CSV to get started.
          </div>
        )}
        {rows.map((r) => (
          <div
            key={r.id}
            className={`border border-[var(--border)] p-3 ${selectedIds.has(r.id) ? "bg-[var(--surface)] border-[var(--primary)]" : "bg-white"}`}
            data-testid={`txn-card-${r.id}`}
          >
            <div className="flex items-start gap-3">
              <Checkbox
                checked={selectedIds.has(r.id)}
                onCheckedChange={() => toggleRow(r.id)}
                data-testid={`row-checkbox-mobile-${r.id}`}
                className="mt-1"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-medium truncate">{r.description}</div>
                  <div className={`font-mono-num text-sm whitespace-nowrap ${r.amount >= 0 ? "num-positive" : "num-negative"}`}>
                    {fmt(r.amount)}
                  </div>
                </div>
                <div className="text-xs text-[var(--text-secondary)] font-mono-num mt-0.5">{r.date}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Select value={r.category} onValueChange={(v) => updateRow(r.id, { category: v })}>
                    <SelectTrigger className="rounded-none h-7 px-2 border-[var(--border)] w-auto" data-testid={`category-select-mobile-${r.id}`}>
                      <CategoryChip cat={r.category} />
                    </SelectTrigger>
                    <SelectContent>
                      {CATS.map((c) => <SelectItem key={c} value={c}>{c.replace("_", " ")}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {r.receipt_id ? (
                    <button
                      onClick={() => openReceipt(r.receipt_id)}
                      className="text-xs text-[var(--primary)] flex items-center gap-1"
                    >
                      <Paperclip size={12} /> View receipt
                    </button>
                  ) : (
                    <>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        ref={(el) => (fileInputs.current[`m_${r.id}`] = el)}
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && uploadReceipt(r.id, e.target.files[0])}
                      />
                      <button
                        onClick={() => fileInputs.current[`m_${r.id}`]?.click()}
                        className="text-xs text-[var(--text-secondary)] flex items-center gap-1"
                      >
                        <Paperclip size={12} /> Attach
                      </button>
                    </>
                  )}
                  <button onClick={() => deleteRow(r.id)} className="ml-auto text-[var(--text-secondary)]" data-testid={`delete-txn-mobile-${r.id}`}>
                    <Trash size={14} />
                  </button>
                </div>
                <Input
                  defaultValue={r.comment || ""}
                  placeholder="Add note…"
                  className="rounded-none h-8 text-xs mt-2"
                  onBlur={(e) => {
                    if ((r.comment || "") !== e.target.value) updateRow(r.id, { comment: e.target.value });
                  }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Lightbox */}
      <Dialog open={!!previewUrl} onOpenChange={(o) => { if (!o) { URL.revokeObjectURL(previewUrl); setPreviewUrl(null); } }}>
        <DialogContent className="max-w-3xl rounded-none">
          <DialogHeader>
            <DialogTitle>Receipt</DialogTitle>
          </DialogHeader>
          {previewUrl && (
            previewUrl.endsWith(".pdf") || previewUrl.startsWith("blob:")
              ? <img src={previewUrl} alt="Receipt" className="w-full max-h-[70vh] object-contain" />
              : null
          )}
        </DialogContent>
      </Dialog>
      {/* Email Report Dialog */}
      <EmailReportDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        userEmail={user?.email}
      />
    </div>
  );
}
