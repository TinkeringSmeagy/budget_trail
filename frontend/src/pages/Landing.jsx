import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Vault, Receipt, ChartLineUp, Camera, Lightbulb, LockKey, ArrowRight, GoogleLogo,
} from "@phosphor-icons/react";

function Feature({ icon: Icon, title, body, testid }) {
  return (
    <div className="p-6 border border-[var(--border)]" data-testid={testid}>
      <Icon size={24} weight="duotone" className="text-[var(--primary)] mb-3" />
      <h3 className="font-display font-bold text-lg tracking-tight">{title}</h3>
      <p className="text-sm text-[var(--text-secondary)] leading-relaxed mt-2">{body}</p>
    </div>
  );
}

export default function Landing() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [busy, setBusy] = useState(false);

  const tryDemo = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/auth/demo");
      localStorage.setItem("smeagy_token", data.token);
      // Reset the tour so the demo visitor sees the walk-through
      try { localStorage.removeItem("smeagy_tour_seen_v1"); } catch (_e) { /* noop */ }
      setUser(data.user);
      toast.success("Welcome to the Smeagy sandbox");
      navigate("/dashboard");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Demo unavailable — please sign up");
    } finally {
      setBusy(false);
    }
  };

  const goGoogle = () => {
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen bg-[var(--bg)]" data-testid="landing-page">
      {/* Top nav */}
      <header className="border-b border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <Vault size={22} weight="duotone" className="text-[var(--primary)]" />
            <span className="font-display font-bold text-lg">Smeagy Ledger</span>
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/login" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]" data-testid="landing-signin">
              Sign in
            </Link>
            <Link
              to="/register"
              className="px-3 py-1.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-sm font-medium"
              data-testid="landing-signup"
            >
              Create account
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-16 pb-20">
        <div className="max-w-3xl">
          <div className="overline mb-3">Household P&amp;L · Reconciliation · Encrypted</div>
          <h1 className="font-display font-extrabold text-5xl sm:text-6xl leading-[0.98] tracking-tight">
            Treat your home like a business.
          </h1>
          <p className="text-lg text-[var(--text-secondary)] leading-relaxed mt-6 max-w-2xl">
            Import your bank CSVs, reconcile every line with a comment or receipt, and read a
            GAAP-aligned Household P&amp;L like an operator. Your data is encrypted end-to-end.
          </p>
          <div className="flex flex-wrap gap-3 mt-8">
            <Button
              onClick={tryDemo}
              disabled={busy}
              className="rounded-none h-12 px-6 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-sm font-semibold inline-flex items-center gap-2"
              data-testid="try-demo-button"
            >
              {busy ? "Loading demo…" : (<>Try the sandbox <ArrowRight size={16} weight="bold" /></>)}
            </Button>
            <Link
              to="/register"
              className="rounded-none h-12 px-6 border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center text-sm font-semibold"
              data-testid="landing-primary-signup"
            >
              Create free account
            </Link>
            <Button
              variant="outline"
              onClick={goGoogle}
              className="rounded-none h-12 px-4 border-[var(--border)]"
              data-testid="landing-google"
            >
              <GoogleLogo size={16} weight="bold" className="mr-2" /> Continue with Google
            </Button>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-4">
            The sandbox is a shared read-only demo account with sample transactions — no signup required.
          </p>
        </div>
      </section>

      {/* Features grid */}
      <section className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <div className="overline mb-2">Built for household CFOs</div>
          <h2 className="font-display font-bold text-3xl sm:text-4xl tracking-tight max-w-2xl">
            Every dollar reconciled, categorised, and explained.
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-10">
            <Feature icon={Receipt} testid="feat-ledger" title="Reconciliation ledger"
              body="Every transaction gets an auto-suggested GAAP category. One click to edit, comment, or attach a receipt image."
            />
            <Feature icon={Camera} testid="feat-scanner" title="Mobile receipt scanner"
              body="Snap a paper receipt and OCR extracts merchant, date, amount, and a suggested label. One tap to save."
            />
            <Feature icon={ChartLineUp} testid="feat-pl" title="Household P&L dashboard"
              body="Income, essentials, lifestyle, debt service, taxes and business — the same shape a business would report."
            />
            <Feature icon={Lightbulb} testid="feat-insights" title="Gamified insights"
              body="Weekly deltas, anomaly detection, budget velocity, curated financial-literacy tips, streaks and badges."
            />
            <Feature icon={LockKey} testid="feat-security" title="Encrypted end-to-end"
              body="AES-256-GCM on descriptions, amounts, and comments. Bcrypt on passwords. TLS everywhere. No third-party trackers."
            />
            <Feature icon={Vault} testid="feat-privacy" title="You own your data"
              body="Export your ledger or P&L anytime. Delete your account with one email. We never sell your data — it isn't the product."
            />
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-6xl mx-auto px-6 py-20">
        <div className="border border-[var(--border)] p-10 flex flex-col md:flex-row items-start md:items-center gap-6 justify-between">
          <div>
            <h3 className="font-display font-bold text-2xl tracking-tight">Ready to see your numbers?</h3>
            <p className="text-sm text-[var(--text-secondary)] mt-2">
              Two clicks and you&apos;re inside the sandbox. Zero commitment, zero card.
            </p>
          </div>
          <div className="flex gap-3 flex-wrap">
            <Button
              onClick={tryDemo}
              disabled={busy}
              className="rounded-none h-11 px-6 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-sm font-semibold"
              data-testid="try-demo-button-footer"
            >
              {busy ? "Loading…" : "Try the sandbox"}
            </Button>
            <Link
              to="/register"
              className="rounded-none h-11 px-6 border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center text-sm font-semibold"
            >
              Create account
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text-secondary)]">
          <span>&copy; Smeagy Ledger · Alpha · Made for real households</span>
          <div className="flex gap-5">
            <Link to="/terms" className="hover:text-[var(--text-primary)]" data-testid="footer-terms">Terms</Link>
            <Link to="/privacy" className="hover:text-[var(--text-primary)]" data-testid="footer-privacy">Privacy</Link>
            <Link to="/login" className="hover:text-[var(--text-primary)]">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
