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
import { Plus, PencilSimple, Trash, Tag, Sparkle } from "@phosphor-icons/react";
import { invalidateLabelsCache } from "@/components/LabelCombobox";

const BUCKETS = [
  { value: "revenue", label: "Revenue", desc: "Money coming in" },
  { value: "fixed_cost", label: "Fixed cost", desc: "Recurring obligations" },
  { value: "discretionary", label: "Discretionary", desc: "Optional spending" },
  { value: "asset", label: "Asset", desc: "Savings & investments" },
];

const BUCKET_LABEL = Object.fromEntries(BUCKETS.map((b) => [b.value, b.label]));

const blank = { name: "", bucket: "discretionary", keywords: "", mcc_codes: "" };

export default function Labels() {
  const [labels, setLabels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // {id?, name, bucket, keywords, mcc_codes}
  const [confirmDel, setConfirmDel] = useState(null);
  const [reapplying, setReapplying] = useState(false);
  const [jobProgress, setJobProgress] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/labels");
      setLabels(data);
      invalidateLabelsCache();
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const grouped = BUCKETS.map((b) => ({
    ...b,
    items: labels.filter((l) => l.bucket === b.value).sort((a, c) => a.name.localeCompare(c.name)),
  }));

  const save = async () => {
    const payload = {
      name: editing.name.trim(),
      bucket: editing.bucket,
      keywords: editing.keywords.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
      mcc_codes: editing.mcc_codes.split(/[,\s]/).map((s) => s.trim()).filter(Boolean),
    };
    if (!payload.name) return toast.error("Name is required");
    try {
      if (editing.id) {
        const { data } = await api.patch(`/labels/${editing.id}`, payload);
        setLabels((prev) => prev.map((l) => l.id === data.id ? data : l));
        toast.success("Label updated");
      } else {
        const { data } = await api.post("/labels", payload);
        setLabels((prev) => [...prev, data]);
        toast.success("Label created");
      }
      invalidateLabelsCache();
      setEditing(null);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Save failed");
    }
  };

  const doDelete = async () => {
    const id = confirmDel.id;
    try {
      await api.delete(`/labels/${id}`);
      setLabels((prev) => prev.filter((l) => l.id !== id));
      invalidateLabelsCache();
      toast.success("Label deleted");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Delete failed");
    } finally {
      setConfirmDel(null);
    }
  };

  const reapply = async () => {
    setReapplying(true);
    try {
      const { data } = await api.post("/transactions/recategorize");
      if (data.async) {
        toast.info(`Re-categorizing ${data.total} transactions in the background…`);
        await pollJob(data.job_id);
      } else {
        toast.success(`Re-categorized ${data.updated} of ${data.scanned} transactions`);
      }
    } catch {
      toast.error("Re-categorize failed");
    } finally {
      setReapplying(false);
      setJobProgress(null);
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
        setJobProgress({ pct: data.progress, scanned: data.scanned, total: data.total });
      } catch {
        return;
      }
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-5xl" data-testid="labels-page">
      <div className="overline">Fine-grained categories</div>
      <div className="flex flex-wrap items-end justify-between gap-3 mt-2 mb-3">
        <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none">Labels</h1>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="rounded-none"
            onClick={reapply}
            disabled={reapplying}
            data-testid="labels-reapply"
          >
            <Sparkle size={14} className="mr-1" /> {reapplying
              ? jobProgress ? `${jobProgress.scanned}/${jobProgress.total} (${Math.round(jobProgress.pct)}%)` : "Re-categorizing…"
              : "Re-categorize all"}
          </Button>
          <Button
            className="rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]"
            onClick={() => setEditing({ ...blank })}
            data-testid="add-label-btn"
          >
            <Plus size={14} className="mr-1" /> New label
          </Button>
        </div>
      </div>
      <p className="text-sm text-[var(--text-secondary)] mb-6 max-w-2xl">
        Fine-grained tags applied to every transaction. Each label maps to a P&amp;L bucket. Keywords
        (substrings of the description) and MCC codes drive automatic suggestions during CSV import.
      </p>

      {loading && (
        <div className="modern-card p-10 text-center text-[var(--text-secondary)] text-sm">
          Loading…
        </div>
      )}

      {!loading && grouped.map((g) => (
        <section key={g.value} className="mb-8" data-testid={`bucket-${g.value}`}>
          <div className="flex items-baseline gap-3 mb-3">
            <div className="overline">{g.label}</div>
            <div className="text-xs text-[var(--text-secondary)]">{g.desc} · {g.items.length}</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {g.items.map((l) => (
              <div
                key={l.id}
                className="modern-card modern-card-hover p-3"
                data-testid={`label-card-${l.name}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag size={14} className="text-[var(--primary)] shrink-0" />
                    <div className="font-medium text-sm truncate">{l.name}</div>
                    {l.is_default && <span className="text-[10px] overline text-[var(--text-secondary)]">default</span>}
                  </div>
                  <div className="flex items-center shrink-0">
                    <button
                      onClick={() => setEditing({
                        id: l.id,
                        name: l.name,
                        bucket: l.bucket,
                        keywords: l.keywords.join(", "),
                        mcc_codes: l.mcc_codes.join(", "),
                      })}
                      className="text-[var(--text-secondary)] hover:text-[var(--primary)] p-1"
                      data-testid={`edit-label-${l.name}`}
                      aria-label="Edit"
                    >
                      <PencilSimple size={12} />
                    </button>
                    <button
                      onClick={() => setConfirmDel(l)}
                      className="text-[var(--text-secondary)] hover:text-[var(--danger)] p-1"
                      data-testid={`delete-label-${l.name}`}
                      aria-label="Delete"
                    >
                      <Trash size={12} />
                    </button>
                  </div>
                </div>
                {(l.keywords.length > 0 || l.mcc_codes.length > 0) && (
                  <div className="mt-2 text-xs text-[var(--text-secondary)] line-clamp-2">
                    {l.keywords.length > 0 && <span>{l.keywords.slice(0, 6).join(" · ")}{l.keywords.length > 6 && "…"}</span>}
                    {l.mcc_codes.length > 0 && (
                      <span className="block font-mono-num text-[10px] mt-1">MCC: {l.mcc_codes.join(", ")}</span>
                    )}
                  </div>
                )}
              </div>
            ))}
            {g.items.length === 0 && (
              <div className="modern-card border-dashed p-4 text-xs text-[var(--text-secondary)] text-center">
                No labels in this bucket.
              </div>
            )}
          </div>
        </section>
      ))}

      {/* Edit/Create dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="rounded-none max-w-lg" data-testid="label-edit-dialog">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit label" : "New label"}</DialogTitle>
            <DialogDescription>
              Keywords drive auto-suggestions on import. MCC codes are optional 4-digit merchant codes (e.g., 5411 for groceries).
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div>
                <UILabel className="overline mb-1 block">Name</UILabel>
                <Input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="rounded-none"
                  placeholder="e.g., Coffee, Date Nights, Pet Food"
                  data-testid="label-name"
                />
              </div>
              <div>
                <UILabel className="overline mb-1 block">P&amp;L bucket</UILabel>
                <Select
                  value={editing.bucket}
                  onValueChange={(v) => setEditing({ ...editing, bucket: v })}
                >
                  <SelectTrigger className="rounded-none" data-testid="label-bucket"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {BUCKETS.map((b) => (
                      <SelectItem key={b.value} value={b.value}>
                        {b.label} <span className="text-[var(--text-secondary)] text-xs ml-2">— {b.desc}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <UILabel className="overline mb-1 block">Keywords <span className="normal-case tracking-normal text-[var(--text-secondary)]">(comma or newline separated)</span></UILabel>
                <textarea
                  value={editing.keywords}
                  onChange={(e) => setEditing({ ...editing, keywords: e.target.value })}
                  rows={3}
                  className="w-full text-sm p-2 border border-[var(--border)] rounded-md bg-[var(--surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--primary))] font-mono-num"
                  placeholder="kroger, safeway, whole foods"
                  data-testid="label-keywords"
                />
              </div>
              <div>
                <UILabel className="overline mb-1 block">MCC codes <span className="normal-case tracking-normal text-[var(--text-secondary)]">(optional)</span></UILabel>
                <Input
                  value={editing.mcc_codes}
                  onChange={(e) => setEditing({ ...editing, mcc_codes: e.target.value })}
                  className="rounded-none font-mono-num"
                  placeholder="5411, 5499"
                  data-testid="label-mcc"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" className="rounded-none" onClick={() => setEditing(null)}>Cancel</Button>
            <Button
              className="rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]"
              onClick={save}
              data-testid="label-save"
            >
              {editing?.id ? "Save changes" : "Create label"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent className="rounded-none">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete label?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{confirmDel?.name}</strong> will be removed. Transactions currently tagged with it will keep their P&amp;L bucket ({BUCKET_LABEL[confirmDel?.bucket]}) but lose the label.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-none bg-[var(--danger)] hover:bg-red-700"
              onClick={doDelete}
              data-testid="confirm-delete-label"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
