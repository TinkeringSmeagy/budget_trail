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
    body: "This is a quick 60-second walk-through of the four things you'll use most. You can skip anytime with the X in the corner.",
    cta: "Show me around",
    nav: null,
  },
  {
    icon: UploadSimple,
    title: "Step 1 — Add your bank statement",
    body: "Download the transactions file from your bank's website (most banks call it \"Export\" or \"Download CSV\") and drop it here. If your columns are named differently, we'll ask you what's what — no computer skills needed.",
    cta: "Show me where",
    nav: "/upload",
  },
  {
    icon: Receipt,
    title: "Step 2 — Look through your spending",
    body: "Every purchase shows up as a row. Tap any row to change what it's for (\"groceries\", \"gas\", \"kid's school\"), leave yourself a note, or attach a photo of the receipt.",
    cta: "Take me to the list",
    nav: "/ledger",
  },
  {
    icon: Camera,
    title: "Step 3 — Snap a receipt",
    body: "See the camera icon in the transactions page? Take a picture of any paper receipt and Smeagy fills in the store, date and total for you. Great for cash purchases.",
    cta: "Next",
    nav: null,
  },
  {
    icon: Lightbulb,
    title: "Step 4 — Your weekly check-in",
    body: "Once a week we point out where you spent more or less than usual, the bills you pay over and over, and share one quick money tip. Optional email if you'd like it delivered.",
    cta: "Show me an example",
    nav: "/insights",
  },
  {
    icon: Vault,
    title: "You're all set",
    body: "Your info is locked up so only you can see it. If you want to see this again later, click Settings → Replay walkthrough.",
    cta: "Get started",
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
            <Icon size={22} weight="duotone" className="text-[hsl(var(--primary))]" />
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
                className={`h-1 w-6 ${i === step ? "bg-[hsl(var(--primary))]" : "bg-[var(--border)]"}`}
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
              className="px-4 h-9 text-xs font-medium bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)] text-white inline-flex items-center gap-2"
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
