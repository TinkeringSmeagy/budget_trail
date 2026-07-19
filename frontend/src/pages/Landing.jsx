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
      <Icon size={24} weight="duotone" className="text-[hsl(var(--primary))] mb-3" />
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
      toast.success("Welcome — this is the sample account");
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
            <Vault size={22} weight="duotone" className="text-[hsl(var(--primary))]" />
            <span className="font-display font-bold text-lg">Smeagy Ledger</span>
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/login" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]" data-testid="landing-signin">
              Sign in
            </Link>
            <Link
              to="/register"
              className="px-3 py-1.5 bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)] text-white text-sm font-medium"
              data-testid="landing-signup"
            >
              Sign up
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-16 pb-20">
        <div className="max-w-3xl">
          <div className="overline mb-3">See where your money goes · Simple · Private</div>
          <h1 className="font-display font-extrabold text-5xl sm:text-6xl leading-[0.98] tracking-tight">
            Finally know where your money goes.
          </h1>
          <p className="text-lg text-[hsl(var(--foreground))]/70 leading-relaxed mt-6 max-w-2xl">
            Upload your bank statements and Smeagy shows you exactly what came in, what went out,
            and where you might save. No spreadsheets. No accountant needed. Your info stays
            locked up and only you can see it.
          </p>
          <div className="flex flex-wrap gap-3 mt-8">
            <Button
              onClick={tryDemo}
              disabled={busy}
              className="rounded-none h-12 px-6 bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)] text-white text-sm font-semibold inline-flex items-center gap-2"
              data-testid="try-demo-button"
            >
              {busy ? "Loading demo…" : (<>See a live example <ArrowRight size={16} weight="bold" /></>)}
            </Button>
            <Link
              to="/register"
              className="rounded-none h-12 px-6 border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center text-sm font-semibold"
              data-testid="landing-primary-signup"
            >
              Sign up — it&apos;s free
            </Link>
            <Button
              variant="outline"
              onClick={goGoogle}
              className="rounded-none h-12 px-4 border-[var(--border)]"
              data-testid="landing-google"
            >
              <GoogleLogo size={16} weight="bold" className="mr-2" /> Sign in with Google
            </Button>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-4">
            The live example uses a sample account with fake numbers — no signup, no card, look around as long as you like.
          </p>
        </div>
      </section>

      {/* Features grid */}
      <section className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <div className="overline mb-2">Made for families, not accountants</div>
          <h2 className="font-display font-bold text-3xl sm:text-4xl tracking-tight max-w-2xl">
            Everything you spend, in one clear picture.
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-10">
            <Feature icon={Receipt} testid="feat-ledger" title="See every transaction"
              body="Upload your bank statement and every purchase shows up in a simple list. Add a note or a photo of the receipt so you remember what it was for."
            />
            <Feature icon={Camera} testid="feat-scanner" title="Snap receipts with your phone"
              body="Take a picture of a paper receipt and Smeagy reads the store name, date and amount for you. One tap to save it."
            />
            <Feature icon={ChartLineUp} testid="feat-pl" title="Simple money summary"
              body="See your money in one clear picture: paychecks in, bills paid, savings, and what's left for extras — updated as you go."
            />
            <Feature icon={Lightbulb} testid="feat-insights" title="Friendly weekly check-in"
              body="Every week we point out where you spent more (or less), spot the bills you pay over and over, and share one quick money tip you can use right away."
            />
            <Feature icon={LockKey} testid="feat-security" title="Your data stays yours"
              body="Everything you upload is locked up so only you can see it. No ads, no selling your info, no snooping — that's a promise."
            />
            <Feature icon={Vault} testid="feat-privacy" title="Cancel any time"
              body="Download all your info whenever you want. Delete your account with one email and it's gone. No hoops."
            />
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-6xl mx-auto px-6 py-20">
        <div className="border border-[var(--border)] p-10 flex flex-col md:flex-row items-start md:items-center gap-6 justify-between">
          <div>
            <h3 className="font-display font-bold text-2xl tracking-tight">Ready to see your money in one place?</h3>
            <p className="text-sm text-[hsl(var(--foreground))]/70 mt-2">
              Two clicks and you&apos;re looking around the sample account. No signup, no card.
            </p>
          </div>
          <div className="flex gap-3 flex-wrap">
            <Button
              onClick={tryDemo}
              disabled={busy}
              className="rounded-none h-11 px-6 bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)] text-white text-sm font-semibold"
              data-testid="try-demo-button-footer"
            >
              {busy ? "Loading…" : "See a live example"}
            </Button>
            <Link
              to="/register"
              className="rounded-none h-11 px-6 border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center text-sm font-semibold"
            >
              Sign up — it&apos;s free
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
