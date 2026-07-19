import { useState } from "react";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Vault, EnvelopeSimple } from "@phosphor-icons/react";
import { formatApiErrorDetail } from "@/lib/format-error";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/password-reset/request", { email });
      setSent(true);
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Request failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-[var(--surface)]">
      <div className="w-full max-w-sm modern-card p-8" data-testid="forgot-page">
        <div className="flex items-center gap-2 mb-6">
          <Vault size={22} weight="duotone" className="text-[var(--primary)]" />
          <span className="font-display font-bold text-lg">Smeagy Ledger</span>
        </div>

        {sent ? (
          <div data-testid="forgot-sent">
            <EnvelopeSimple size={32} weight="duotone" className="text-[var(--primary)] mb-3" />
            <h2 className="font-display font-bold text-2xl tracking-tight mb-2">Check your email</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              If an account exists for <span className="font-medium">{email}</span>, we&apos;ve sent a link
              to reset your password. It expires in 60 minutes.
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-6">
              Didn&apos;t get it? Check spam, or {" "}
              <button
                type="button"
                onClick={() => setSent(false)}
                className="text-[var(--primary)] font-medium"
                data-testid="forgot-try-again"
              >
                try again
              </button>.
            </p>
          </div>
        ) : (
          <>
            <div className="overline mb-1">Forgot password</div>
            <h2 className="font-display font-bold text-3xl tracking-tight mb-2">Reset your access</h2>
            <p className="text-sm text-[var(--text-secondary)] mb-6">
              Enter the email tied to your account and we&apos;ll send a one-time reset link.
            </p>
            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label className="overline">Email</Label>
                <Input
                  type="email" required
                  className="rounded-none mt-1"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  data-testid="forgot-email"
                />
              </div>
              <Button
                type="submit"
                disabled={busy}
                className="w-full rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]"
                data-testid="forgot-submit"
              >
                {busy ? "Sending…" : "Send reset link"}
              </Button>
            </form>
          </>
        )}

        <p className="text-sm text-[var(--text-secondary)] mt-6">
          Remembered it?{" "}
          <Link to="/login" className="text-[var(--primary)] font-medium" data-testid="goto-login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
