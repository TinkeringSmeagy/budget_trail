import { useState, useRef } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Camera, MagnifyingGlass, Sparkle, ArrowsClockwise } from "@phosphor-icons/react";

const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);

/**
 * ReceiptScanDialog — mobile-first scan-a-receipt flow.
 * Steps: capture → OCR → confirm/edit → create transaction (and optionally attach image).
 */
export default function ReceiptScanDialog({ open, onOpenChange, onCreated, allLabels = [] }) {
  const [step, setStep] = useState("capture"); // capture | scanning | confirm
  const [preview, setPreview] = useState(null);
  const [scanned, setScanned] = useState(null);
  const [imageB64, setImageB64] = useState(null);
  const [filename, setFilename] = useState("");
  const [form, setForm] = useState({
    date: "", description: "", amount: "", label: "", attach_receipt: true,
  });
  const [creating, setCreating] = useState(false);
  const inputRef = useRef(null);

  const reset = () => {
    setStep("capture");
    setPreview(null);
    setScanned(null);
    setImageB64(null);
    setFilename("");
    setForm({ date: "", description: "", amount: "", label: "", attach_receipt: true });
  };

  const handleFile = async (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    setStep("scanning");
    setFilename(file.name || "receipt.jpg");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post("/receipts/scan", fd, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 45000,
      });
      setScanned(data);
      setImageB64(data.image_b64);
      const amt = typeof data.amount === "number"
        ? (data.amount > 0 ? -Math.abs(data.amount) : data.amount)
        : "";
      setForm({
        date: data.date || new Date().toISOString().slice(0, 10),
        description: data.merchant || "",
        amount: amt === "" ? "" : amt.toFixed(2),
        label: data.suggested_label || "",
        attach_receipt: true,
      });
      setStep("confirm");
    } catch (err) {
      const msg = err.response?.data?.detail || "OCR failed. Try a clearer photo.";
      toast.error(msg);
      setStep("capture");
    }
  };

  const createTxn = async () => {
    if (!form.date || !form.description || !form.amount) {
      return toast.error("Date, description, and amount are required");
    }
    setCreating(true);
    try {
      // 1) Create transaction manually
      const { data: created } = await api.post("/transactions", {
        date: form.date,
        description: form.description,
        amount: parseFloat(form.amount),
        label: form.label || null,
      });
      // 2) Optionally attach receipt image
      if (form.attach_receipt && imageB64) {
        try {
          const blob = base64ToBlob(imageB64, "image/jpeg");
          const fd = new FormData();
          fd.append("file", new File([blob], filename, { type: "image/jpeg" }));
          await api.post(`/transactions/${created.id}/receipt`, fd, {
            headers: { "Content-Type": "multipart/form-data" },
          });
        } catch {
          toast.info("Transaction saved, but receipt attachment failed.");
        }
      }
      toast.success("Transaction created from receipt");
      onCreated?.(created);
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Could not create transaction");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="rounded-lg max-w-lg" data-testid="receipt-scan-dialog">
        <DialogHeader>
          <DialogTitle>Scan a receipt</DialogTitle>
          <DialogDescription>
            Snap a photo of the receipt. We&apos;ll extract the merchant, amount, date, and suggest a label — you review before saving.
          </DialogDescription>
        </DialogHeader>

        {step === "capture" && (
          <div className="space-y-3">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              data-testid="receipt-file-input"
            />
            <button
              onClick={() => inputRef.current?.click()}
              className="w-full modern-card modern-card-hover p-8 flex flex-col items-center gap-3 text-[var(--text-primary)]"
              data-testid="receipt-capture-cta"
            >
              <Camera size={40} weight="duotone" className="text-[hsl(var(--primary))]" />
              <div className="text-sm font-medium">Take a photo or choose an image</div>
              <div className="text-xs text-[var(--text-secondary)]">JPEG, PNG, or WEBP · 8 MB max</div>
            </button>
          </div>
        )}

        {step === "scanning" && (
          <div className="p-8 text-center space-y-3" data-testid="receipt-scanning">
            {preview && (
              <img src={preview} alt="Receipt preview" className="max-h-48 mx-auto rounded-md border border-[hsl(var(--border))]" />
            )}
            <div className="flex items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
              <ArrowsClockwise size={16} className="animate-spin" />
              Reading receipt…
            </div>
          </div>
        )}

        {step === "confirm" && scanned && (
          <div className="space-y-3" data-testid="receipt-confirm">
            <div className="flex gap-3 items-start">
              {preview && (
                <img src={preview} alt="Receipt" className="w-24 h-24 object-cover rounded-md border border-[hsl(var(--border))] shrink-0" />
              )}
              <div className="text-xs text-[var(--text-secondary)] flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <Sparkle size={12} weight="fill" className="text-[hsl(var(--primary))]" />
                  <span>Auto-extracted with {Math.round((scanned.confidence || 0.5) * 100)}% confidence</span>
                </div>
                {scanned.notes && <div className="italic">{scanned.notes}</div>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="overline mb-1 block">Date</label>
                <Input type="date" className="rounded-md" value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  data-testid="receipt-date"
                />
              </div>
              <div>
                <label className="overline mb-1 block">Amount</label>
                <Input type="number" step="0.01" className="rounded-md font-mono-num" value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  data-testid="receipt-amount"
                />
              </div>
            </div>
            <div>
              <label className="overline mb-1 block">Merchant / Description</label>
              <Input className="rounded-md" value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                data-testid="receipt-description"
              />
            </div>
            <div>
              <label className="overline mb-1 block">Label</label>
              <Select value={form.label || "__none__"} onValueChange={(v) => setForm({ ...form, label: v === "__none__" ? "" : v })}>
                <SelectTrigger className="rounded-md" data-testid="receipt-label"><SelectValue placeholder="Choose a label" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="__none__">— No label —</SelectItem>
                  {allLabels.map((l) => (
                    <SelectItem key={l.id} value={l.name}>{l.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={form.attach_receipt}
                onChange={(e) => setForm({ ...form, attach_receipt: e.target.checked })}
                data-testid="receipt-attach"
              />
              Attach the receipt image to this transaction
            </label>
            <div className="p-3 surface-tint text-xs">
              Original amount: <span className="font-mono-num font-medium">{fmt(parseFloat(form.amount) || 0)}</span> · Amounts are stored as negative for purchases.
            </div>
          </div>
        )}

        <DialogFooter>
          {step === "confirm" ? (
            <>
              <Button variant="outline" className="rounded-md" onClick={reset} data-testid="receipt-rescan">
                Retake
              </Button>
              <Button
                className="rounded-md bg-[hsl(var(--primary))] hover:opacity-90"
                onClick={createTxn}
                disabled={creating}
                data-testid="receipt-create"
              >
                {creating ? "Saving…" : "Save transaction"}
              </Button>
            </>
          ) : (
            <Button variant="outline" className="rounded-md" onClick={() => { reset(); onOpenChange(false); }}>
              Cancel
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function base64ToBlob(b64, mime) {
  const bytes = atob(b64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
