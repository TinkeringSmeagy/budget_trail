import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  UploadSimple, Receipt, Camera, Lightbulb, Vault, ArrowRight, X,
} from "@phosphor-icons/react";

const STORAGE_KEY = "smeagy_tour_seen_v1";

const STEPS = [
  {
    icon: Vault,
    title: "Welcome to Smeagy Ledger",
    body: "Treat your household like a business. We'll walk you through the four things worth knowing in under a minute.",
    cta: "Let's go",
    nav: null,
  },
  {
    icon: UploadSimple,
    title: "1. Import a CSV",
    body: "Head to Import CSV and drop a bank or credit-card export. Flexible column mapping handles most banks; duplicates are auto-detected.",
    cta: "Show me Import",
    nav: "/upload",
  },
  {
    icon: Receipt,
    title: "2. Reconcile in the Ledger",
    body: "Every transaction lands in the Ledger with an auto-suggested GAAP category. Click any row to edit the category, label, add a comment, or attach a receipt image.",
    cta: "Open Ledger",
    nav: "/ledger",
  },
  {
    icon: Camera,
    title: "3. Scan receipts on the go",
    body: "In the Ledger, tap Scan receipt to snap a photo. Our OCR extracts merchant, date, amount and a suggested label — one tap to save.",
    cta: "Next",
    nav: null,
  },
  {
    icon: Lightbulb,
    title: "4. Learn from Insights",
    body: "Every week you get gamified insights: net-income deltas, anomalies, budget velocity, a rotating financial-literacy tip, and streak badges. Optional weekly email digest.",
    cta: "Open Insights",
    nav: "/insights",
  },
  {
    icon: Vault,
    title: "You're set",
    body: "Your data is AES-256-GCM encrypted at rest. Re-play this tour any time from Settings → Onboarding.",
    cta: "Start using Smeagy",
    nav: "/dashboard",
  },
];

export default function OnboardingTour({ open, onClose }) {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();

  // Reset to step 0 whenever the dialog is (re-)opened
  useEffect(() => { if (open) setStep(0); }, [open]);

  if (!open) return null;

  const S = STEPS[step];
  const Icon = S.icon;
  const isLast = step === STEPS.length - 1;

  const complete = () => {
    try { localStorage.setItem(STORAGE_KEY, "1"); } catch (_e) {}
    onClose?.();
  };

  const advance = () => {
    if (S.nav) navigate(S.nav);
    if (isLast) complete();
    else setStep(step + 1);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      data-testid="onboarding-tour"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--border)] shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border)]">
          <span className="overline" data-testid="onboarding-step-indicator">
            Step {step + 1} of {STEPS.length}
          </span>
          <button
            onClick={complete}
            aria-label="Skip tour"
            className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            data-testid="onboarding-skip"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6">
          <div className="w-11 h-11 flex items-center justify-center border border-[var(--border)] mb-4">
            <Icon size={22} weight="duotone" className="text-[var(--primary)]" />
          </div>
          <h2 id="onboarding-title" className="font-display font-bold text-2xl tracking-tight leading-tight">
            {S.title}
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed mt-3" data-testid="onboarding-body">
            {S.body}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-[var(--border)]">
          <div className="flex gap-1" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-1 w-6 ${i === step ? "bg-[var(--primary)]" : "bg-[var(--border)]"}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step > 0 && !isLast && (
              <button
                onClick={() => setStep(step - 1)}
                className="px-3 h-9 text-xs font-medium border border-[var(--border)] hover:bg-[var(--surface-hover)]"
                data-testid="onboarding-prev"
              >
                Back
              </button>
            )}
            <button
              onClick={advance}
              className="px-4 h-9 text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white inline-flex items-center gap-2"
              data-testid="onboarding-next"
            >
              {S.cta} <ArrowRight size={14} weight="bold" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Hook the Layout uses to decide auto-show + expose a manual replay handle
export function useOnboardingTour() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) {
        // Small delay so the Dashboard has time to render behind the modal
        const t = setTimeout(() => setOpen(true), 400);
        return () => clearTimeout(t);
      }
    } catch (_e) { /* localStorage disabled — skip auto-tour */ }
  }, []);

  // Global replay: any component can dispatch `smeagy:start-tour`
  useEffect(() => {
    const handler = () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch (_e) {}
      setOpen(true);
    };
    window.addEventListener("smeagy:start-tour", handler);
    return () => window.removeEventListener("smeagy:start-tour", handler);
  }, []);

  return {
    open,
    start: () => setOpen(true),
    close: () => setOpen(false),
    reset: () => { try { localStorage.removeItem(STORAGE_KEY); } catch (_e) {} },
  };
}

// Helper: fire from anywhere in the app (e.g. Settings replay button)
export function startOnboardingTour() {
  window.dispatchEvent(new Event("smeagy:start-tour"));
}
