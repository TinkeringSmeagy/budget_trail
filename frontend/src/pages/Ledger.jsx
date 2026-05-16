import { useEffect, useState, useRef } from "react";
import api, { API } from "@/lib/api";
import { CategoryChip } from "@/components/CategoryChip";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Paperclip, MagnifyingGlass, Trash, X } from "@phosphor-icons/react";

const CATS = ["revenue", "fixed_cost", "discretionary", "asset", "uncategorized"];

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);

export default function Ledger() {
  const [rows, setRows] = useState([]);
  const [filterCat, setFilterCat] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState(null);
  const fileInputs = useRef({});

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
    <div className="p-8 max-w-[1600px]" data-testid="ledger-page">
      <div className="flex items-end justify-between mb-6">
        <div>
          <div className="overline">Transactions</div>
          <h1 className="font-display font-bold text-4xl tracking-tight leading-none mt-2">Ledger</h1>
        </div>
      </div>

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

      {/* Table */}
      <div className="border border-[var(--border)] overflow-x-auto">
        <table className="w-full ledger-table">
          <thead>
            <tr>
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
              <tr><td colSpan={7} className="text-center py-8 text-[var(--text-secondary)]">Loading…</td></tr>
            )}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={7} className="text-center py-12 text-[var(--text-secondary)]">
                No transactions. Import a CSV to get started.
              </td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} data-testid={`txn-row-${r.id}`}>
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
    </div>
  );
}
