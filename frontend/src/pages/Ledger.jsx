import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { CategoryChip } from "@/components/CategoryChip";
import LabelCombobox, { fetchLabels } from "@/components/LabelCombobox";
import ReceiptScanDialog from "@/components/ReceiptScanDialog";
import { useAuth } from "@/context/AuthContext";
import EmailReportDialog from "@/components/EmailReportDialog";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  Paperclip, MagnifyingGlass, Trash, DownloadSimple, Lock, Crown, EnvelopeSimple, Camera,
} from "@phosphor-icons/react";

import { BUCKETS, BUCKET_LABEL } from "@/lib/buckets";

const CATS = BUCKETS;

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
  const [allLabels, setAllLabels] = useState([]);
  // Delete confirm state
  const [delTxn, setDelTxn] = useState(null); // single-row delete target
  const [delBulkOpen, setDelBulkOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const fileInputs = useRef({});

  useEffect(() => {
    api.get("/subscription/status").then(({ data }) => setIsPro(!!data.active)).catch(() => {});
    fetchLabels().then(setAllLabels).catch(() => {});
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

  // Bulk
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

  const bulkLabel = async (labelName) => {
    if (selectedIds.size === 0) return;
    try {
      const { data } = await api.post("/transactions/bulk", {
        ids: Array.from(selectedIds),
        action: "label",
        label: labelName || "__clear__",
      });
      toast.success(`Labeled ${data.matched ?? data.updated} transactions`);
      clearSelection();
      await load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Bulk label failed");
    }
  };

  const confirmBulkDelete = async () => {
    try {
      const { data } = await api.post("/transactions/bulk", {
        ids: Array.from(selectedIds),
        action: "delete",
      });
      toast.success(`Deleted ${data.deleted} transactions`);
      clearSelection();
      setDelBulkOpen(false);
      await load();
    } catch {
      toast.error("Bulk delete failed");
    }
  };

  // Extract a candidate substring pattern from a description (first significant word)
  const extractPattern = (desc) => {
    if (!desc) return null;
    const tokens = desc
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !/^\d+$/.test(t) && !["card", "purchase", "credit", "debit", "online", "store", "online", "auto"].includes(t));
    return tokens[0] || null;
  };

  const promoteToRule = async (pattern, labelName) => {
    try {
      await api.post("/rules", { pattern, label: labelName, priority: 100 });
      toast.success(`Rule saved: "${pattern}" → ${labelName}`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save rule");
    }
  };

  const updateRow = async (id, patch) => {
    const prevRow = rows.find((r) => r.id === id);
    try {
      const { data } = await api.patch(`/transactions/${id}`, patch);
      setRows((prev) => prev.map((r) => (r.id === id ? data : r)));
      // If user manually set a non-null label, offer to save a rule
      if (
        patch.label !== undefined &&
        patch.label &&
        prevRow &&
        prevRow.label !== patch.label
      ) {
        const pat = extractPattern(prevRow.description);
        if (pat) {
          toast(`Always label "${pat}" as ${patch.label}?`, {
            action: {
              label: "Save rule",
              onClick: () => promoteToRule(pat, patch.label),
            },
            duration: 6000,
          });
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Update failed");
    }
  };

  const confirmDeleteRow = async () => {
    const id = delTxn?.id;
    if (!id) return;
    try {
      await api.delete(`/transactions/${id}`);
      setRows((prev) => prev.filter((r) => r.id !== id));
      setSelectedIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
      toast.success("Transaction deleted");
    } catch {
      toast.error("Delete failed");
    } finally {
      setDelTxn(null);
    }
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
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="rounded-md"
            onClick={() => setScanOpen(true)}
            data-testid="scan-receipt-btn"
          >
            <Camera size={14} className="mr-2" /> Scan receipt
          </Button>
          <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="rounded-none" data-testid="export-menu">
              <DownloadSimple size={14} className="mr-2" /> Export
              {!isPro && <Lock size={11} className="ml-2 text-[var(--text-secondary)]" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="rounded-none">
            <DropdownMenuItem onClick={() => doExport("csv")} data-testid="export-csv">
              <DownloadSimple size={14} className="mr-2" /> Transactions CSV {!isPro && <Crown size={12} className="ml-auto text-[hsl(var(--primary))]" />}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => doExport("pdf")} data-testid="export-pdf">
              <DownloadSimple size={14} className="mr-2" /> P&amp;L Statement PDF {!isPro && <Crown size={12} className="ml-auto text-[hsl(var(--primary))]" />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                if (!isPro) { toast.info("Email reports is a Pro feature"); navigate("/billing"); return; }
                setEmailOpen(true);
              }}
              data-testid="email-pdf"
            >
              <EnvelopeSimple size={14} className="mr-2" /> Email P&amp;L Report {!isPro && <Crown size={12} className="ml-auto text-[hsl(var(--primary))]" />}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="surface-tint px-4 py-2.5 mb-3 flex flex-wrap items-center gap-3" data-testid="bulk-action-bar">
          <span className="text-sm font-medium" data-testid="bulk-count">
            {selectedIds.size} selected
          </span>
          <span className="text-xs text-[var(--text-secondary)]">·</span>
          <Select onValueChange={bulkLabel}>
            <SelectTrigger className="rounded-none h-8 w-52 bg-[var(--surface)]" data-testid="bulk-label">
              <SelectValue placeholder="Set label…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__clear__" data-testid="bulk-label-item-clear">— Clear label —</SelectItem>
              {allLabels.map((l) => (
                <SelectItem key={l.id} value={l.name} data-testid={`bulk-label-item-${l.name}`}>{l.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select onValueChange={bulkCategorize}>
            <SelectTrigger className="rounded-none h-8 w-48 bg-[var(--surface)]" data-testid="bulk-category">
              <SelectValue placeholder="Set bucket…" />
            </SelectTrigger>
            <SelectContent>
              {CATS.map((c) => <SelectItem key={c} value={c}>{BUCKET_LABEL[c] || c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="rounded-none h-8 border-[var(--danger)] text-[var(--danger)] hover:bg-[hsl(var(--destructive)/0.1)]"
            onClick={() => setDelBulkOpen(true)}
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
            <SelectItem value="all">All buckets</SelectItem>
            {CATS.map((c) => <SelectItem key={c} value={c}>{BUCKET_LABEL[c] || c}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" className="rounded-none" onClick={load} data-testid="ledger-refresh">Refresh</Button>
        <div className="ml-auto text-xs overline">{rows.length} rows</div>
      </div>

      {/* Table - desktop */}
      <div className="hidden md:block modern-card overflow-hidden">
        <div className="overflow-x-auto">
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
              <th className="text-left w-52">Label</th>
              <th className="text-left w-36">Bucket</th>
              <th className="text-left">Comment</th>
              <th className="text-left w-24">Receipt</th>
              <th className="w-14 text-right pr-3">Delete</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={9} className="text-center py-8 text-[var(--text-secondary)]">Loading…</td></tr>
            )}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={9} className="text-center py-12 text-[var(--text-secondary)]">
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
                  <LabelCombobox
                    value={r.label}
                    bucket={r.category}
                    onChange={(name) => updateRow(r.id, { label: name ?? "" })}
                    testId={`label-${r.id}`}
                  />
                </td>
                <td>
                  <Select value={r.category} onValueChange={(v) => updateRow(r.id, { category: v })}>
                    <SelectTrigger className="rounded-none h-8 border-[var(--border)]" data-testid={`category-select-${r.id}`}>
                      <CategoryChip cat={r.category} />
                    </SelectTrigger>
                    <SelectContent>
                      {CATS.map((c) => <SelectItem key={c} value={c}>{BUCKET_LABEL[c] || c}</SelectItem>)}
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
                      className="text-[hsl(var(--primary))] text-xs flex items-center gap-1 hover:underline"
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
                        className="text-xs text-[var(--text-secondary)] flex items-center gap-1 hover:text-[hsl(var(--primary))]"
                        data-testid={`attach-receipt-${r.id}`}
                      >
                        <Paperclip size={14} /> Attach
                      </button>
                    </>
                  )}
                </td>
                <td className="text-right pr-3">
                  <button
                    onClick={() => setDelTxn(r)}
                    className="inline-flex items-center justify-center w-7 h-7 text-[var(--text-secondary)] hover:text-white hover:bg-[var(--danger)] border border-transparent hover:border-[var(--danger)] transition-colors"
                    data-testid={`delete-txn-${r.id}`}
                    aria-label="Delete transaction"
                    title="Delete transaction"
                  >
                    <Trash size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-2.5" data-testid="ledger-mobile-list">
        {loading && (
          <div className="modern-card p-6 text-center text-[var(--text-secondary)] text-sm">Loading…</div>
        )}
        {!loading && rows.length === 0 && (
          <div className="modern-card p-8 text-center text-[var(--text-secondary)] text-sm">
            No transactions. Import a CSV to get started.
          </div>
        )}
        {rows.map((r) => (
          <div
            key={r.id}
            className={`modern-card p-3 transition-colors ${selectedIds.has(r.id) ? "border-[hsl(var(--primary))] surface-tint" : ""}`}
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
                  <LabelCombobox
                    value={r.label}
                    bucket={r.category}
                    onChange={(name) => updateRow(r.id, { label: name ?? "" })}
                    size="xs"
                    testId={`label-mobile-${r.id}`}
                  />
                  <Select value={r.category} onValueChange={(v) => updateRow(r.id, { category: v })}>
                    <SelectTrigger className="rounded-none h-7 px-2 border-[var(--border)] w-auto" data-testid={`category-select-mobile-${r.id}`}>
                      <CategoryChip cat={r.category} />
                    </SelectTrigger>
                    <SelectContent>
                      {CATS.map((c) => <SelectItem key={c} value={c}>{BUCKET_LABEL[c] || c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {r.receipt_id ? (
                    <button
                      onClick={() => openReceipt(r.receipt_id)}
                      className="text-xs text-[hsl(var(--primary))] flex items-center gap-1"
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
                  <button
                    onClick={() => setDelTxn(r)}
                    className="ml-auto inline-flex items-center gap-1 text-xs text-[var(--danger)] border border-[var(--danger)] px-2 py-1 hover:bg-[var(--danger)] hover:text-white transition-colors"
                    data-testid={`delete-txn-mobile-${r.id}`}
                  >
                    <Trash size={12} /> Delete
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

      {/* Receipt lightbox */}
      <Dialog open={!!previewUrl} onOpenChange={(o) => { if (!o) { URL.revokeObjectURL(previewUrl); setPreviewUrl(null); } }}>
        <DialogContent className="max-w-3xl rounded-none">
          <DialogHeader>
            <DialogTitle>Receipt</DialogTitle>
          </DialogHeader>
          {previewUrl && (
            <img src={previewUrl} alt="Receipt" className="w-full max-h-[70vh] object-contain" />
          )}
        </DialogContent>
      </Dialog>

      {/* Single delete confirm */}
      <AlertDialog open={!!delTxn} onOpenChange={(o) => !o && setDelTxn(null)}>
        <AlertDialogContent className="rounded-none" data-testid="confirm-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              {delTxn && (
                <span>
                  <strong>{delTxn.description}</strong>{" "}
                  <span className="text-[var(--text-secondary)]">({delTxn.date}, {fmt(delTxn.amount)})</span> will be permanently removed from your ledger.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none" data-testid="confirm-delete-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-none bg-[var(--danger)] hover:bg-red-700"
              onClick={confirmDeleteRow}
              data-testid="confirm-delete-confirm"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk delete confirm */}
      <AlertDialog open={delBulkOpen} onOpenChange={setDelBulkOpen}>
        <AlertDialogContent className="rounded-none" data-testid="confirm-bulk-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedIds.size} transaction{selectedIds.size !== 1 ? "s" : ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the selected transactions from your ledger. Receipts attached to them remain in storage.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-none bg-[var(--danger)] hover:bg-red-700"
              onClick={confirmBulkDelete}
              data-testid="confirm-bulk-delete-confirm"
            >
              Delete {selectedIds.size}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EmailReportDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        userEmail={user?.email}
      />

      <ReceiptScanDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        allLabels={allLabels}
        onCreated={() => load()}
      />
    </div>
  );
}
