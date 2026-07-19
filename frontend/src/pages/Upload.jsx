import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem
} from "@/components/ui/select";
import { toast } from "sonner";
import { UploadSimple, FileCsv, ArrowRight, CheckCircle } from "@phosphor-icons/react";

export default function Upload() {
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null); // {columns, sample, filename}
  const [mapping, setMapping] = useState({ date_col: "", description_col: "", amount_col: "", bank_category_col: "", mcc_col: "" });
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1);
  const [result, setResult] = useState(null);

  const guess = (cols, keywords) => cols.find((c) => keywords.some((k) => c.toLowerCase().includes(k))) || "";

  const handleFile = async (f) => {
    if (!f) return;
    setFile(f);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const { data } = await api.post("/csv/preview", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setPreview(data);
      setMapping({
        date_col: guess(data.columns, ["date", "posted"]),
        description_col: guess(data.columns, ["description", "merchant", "memo", "narrative", "details"]),
        amount_col: guess(data.columns, ["amount", "debit", "value"]),
        bank_category_col: guess(data.columns, ["category", "type"]),
        mcc_col: guess(data.columns, ["mcc", "merchant category", "mcc_code"]),
      });
      setStep(2);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Could not parse CSV");
    } finally {
      setBusy(false);
    }
  };

  const doImport = async () => {
    if (!mapping.date_col || !mapping.description_col || !mapping.amount_col) {
      return toast.error("Map all required columns");
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("date_col", mapping.date_col);
      fd.append("description_col", mapping.description_col);
      fd.append("amount_col", mapping.amount_col);
      if (mapping.bank_category_col) {
        fd.append("bank_category_col", mapping.bank_category_col);
      }
      if (mapping.mcc_col) {
        fd.append("mcc_col", mapping.mcc_col);
      }
      const { data } = await api.post("/csv/import", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const dupMsg = data.duplicates_skipped ? ` · ${data.duplicates_skipped} duplicates skipped` : "";
      toast.success(`Imported ${data.imported} transactions (${data.skipped} skipped${dupMsg})`);
      setResult(data);
      setStep(3);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Import failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl" data-testid="upload-page">
      <div className="overline">CSV import</div>
      <h1 className="font-display font-bold text-4xl tracking-tight leading-none mt-2 mb-8">
        Bring in your transactions
      </h1>

      {/* Step indicator */}
      <div className="flex items-center gap-4 mb-8 text-xs overline">
        <span className={step >= 1 ? "text-[hsl(var(--primary))]" : ""}>1 · Upload</span>
        <ArrowRight size={12} />
        <span className={step >= 2 ? "text-[hsl(var(--primary))]" : ""}>2 · Map columns</span>
        <ArrowRight size={12} />
        <span className={step >= 3 ? "text-[hsl(var(--primary))]" : ""}>3 · Done</span>
      </div>

      {step === 1 && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
          className="border-2 border-dashed border-[var(--border)] p-12 text-center hover:border-[hsl(var(--primary))] transition-colors"
          data-testid="upload-dropzone"
        >
          <UploadSimple size={36} weight="duotone" className="mx-auto text-[var(--text-secondary)]" />
          <p className="mt-4 font-medium">Drag &amp; drop your CSV here</p>
          <p className="text-xs text-[var(--text-secondary)] mt-1">or</p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
            data-testid="csv-file-input"
          />
          <Button
            className="mt-4 rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            data-testid="choose-file-button"
          >
            {busy ? "Reading…" : "Choose CSV file"}
          </Button>
          <p className="text-xs text-[var(--text-secondary)] mt-6">
            Files are parsed in-memory and stored with AES-256-GCM field encryption.
          </p>
        </div>
      )}

      {step === 2 && preview && (
        <div className="space-y-6">
          <div className="modern-card p-4">
            <div className="flex items-center gap-2">
              <FileCsv size={20} weight="duotone" className="text-[hsl(var(--primary))]" />
              <div className="font-medium">{preview.filename}</div>
              <span className="overline ml-auto">{preview.columns.length} columns</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { key: "date_col", label: "Date column" },
              { key: "description_col", label: "Description column" },
              { key: "amount_col", label: "Amount column" },
            ].map(({ key, label }) => (
              <div key={key}>
                <div className="overline mb-1">{label}</div>
                <Select value={mapping[key]} onValueChange={(v) => setMapping({...mapping, [key]: v})}>
                  <SelectTrigger className="rounded-none" data-testid={`map-${key}`}>
                    <SelectValue placeholder="Select column" />
                  </SelectTrigger>
                  <SelectContent>
                    {preview.columns.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>

          {/* Optional bank category column */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="overline mb-1">
                Bank category column <span className="text-[var(--text-secondary)] normal-case tracking-normal">(optional)</span>
              </div>
              <Select
                value={mapping.bank_category_col || "__NONE__"}
                onValueChange={(v) => setMapping({...mapping, bank_category_col: v === "__NONE__" ? "" : v})}
              >
                <SelectTrigger className="rounded-none" data-testid="map-bank_category_col">
                  <SelectValue placeholder="— None —" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__NONE__">— None —</SelectItem>
                  {preview.columns.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="overline mb-1">
                MCC column <span className="text-[var(--text-secondary)] normal-case tracking-normal">(optional · 4-digit merchant code)</span>
              </div>
              <Select
                value={mapping.mcc_col || "__NONE__"}
                onValueChange={(v) => setMapping({...mapping, mcc_col: v === "__NONE__" ? "" : v})}
              >
                <SelectTrigger className="rounded-none" data-testid="map-mcc_col">
                  <SelectValue placeholder="— None —" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__NONE__">— None —</SelectItem>
                  {preview.columns.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Sample preview */}
          <div className="border border-[var(--border)] overflow-x-auto">
            <table className="w-full ledger-table">
              <thead>
                <tr>{preview.columns.map((c) => <th key={c} className="text-left">{c}</th>)}</tr>
              </thead>
              <tbody>
                {preview.sample.map((row, i) => (
                  <tr key={i}>{preview.columns.map((c) => <td key={c}>{row[c]}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex gap-3">
            <Button variant="outline" className="rounded-none" onClick={() => { setStep(1); setPreview(null); }} data-testid="back-button">
              Back
            </Button>
            <Button
              className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
              onClick={doImport}
              disabled={busy}
              data-testid="import-button"
            >
              {busy ? "Importing…" : "Import transactions"}
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="modern-card p-10 text-center" data-testid="import-success">
          <CheckCircle size={48} weight="duotone" className="mx-auto text-[var(--success)]" />
          <h3 className="font-display font-bold text-2xl mt-4">Import complete</h3>
          <p className="text-sm text-[var(--text-secondary)] mt-2">
            Imported <strong>{result?.imported ?? 0}</strong>
            {result?.duplicates_skipped > 0 && <> · {result.duplicates_skipped} duplicates skipped</>}
            {result?.skipped > 0 && <> · {result.skipped} other skipped</>}
          </p>

          {result?.skipped > 0 && (
            <div className="mt-6 text-left bg-[var(--surface)] border border-[var(--border)] p-4" data-testid="skip-details">
              <div className="overline mb-2">Skipped rows</div>
              <div className="text-xs text-[var(--text-secondary)] mb-3">
                {Object.entries(result.skip_reasons || {})
                  .map(([k, v]) => `${k.replace("_", " ")}: ${v}`)
                  .join(" · ")}
              </div>
              {result.skip_samples?.length > 0 && (
                <div className="space-y-1">
                  {result.skip_samples.map((s, i) => (
                    <div key={i} className="font-mono-num text-xs text-[var(--text-secondary)]">
                      Row {s.row} — <span className="text-[var(--danger)]">{s.reason}</span>:{" "}
                      {Object.values(s.data).filter(Boolean).join(" · ")}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Categorization breakdown */}
          {result?.categorization && Object.keys(result.categorization).length > 0 && (
            <div className="mt-6 text-left bg-[var(--surface)] border border-[var(--border)] p-4" data-testid="categorization-summary">
              <div className="overline mb-2">How each transaction was categorized</div>
              <div className="space-y-1 text-xs">
                {[
                  ["bank_mapped", "Matched your bank's category column", "var(--success)"],
                  ["user_rule", "From your custom rules", "hsl(var(--primary))"],
                  ["history", "Inferred from past transactions", "var(--cat-asset)"],
                  ["mcc", "Matched MCC code", "var(--cat-fixed)"],
                  ["label_keyword", "Matched a label's keywords", "var(--cat-fixed)"],
                  ["sign_heuristic", "Sign-based fallback (revenue)", "var(--cat-discretionary)"],
                  ["uncategorized", "Uncategorized — add rules or labels to improve this", "var(--text-secondary)"],
                ].map(([key, label, color]) => {
                  const v = result.categorization[key];
                  if (!v) return null;
                  return (
                    <div key={key} className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <span className="w-2 h-2 inline-block" style={{ background: color }} />
                        {label}
                      </span>
                      <span className="font-mono-num font-medium">{v}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-6 flex gap-3 justify-center">
            <Button variant="outline" className="rounded-none" onClick={() => { setStep(1); setFile(null); setPreview(null); setResult(null); }}>Import another</Button>
            <Button className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]" onClick={() => navigate("/ledger")} data-testid="goto-ledger">
              Open ledger
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
