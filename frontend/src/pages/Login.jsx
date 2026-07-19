import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { GoogleLogo, Vault } from "@phosphor-icons/react";
import { formatApiErrorDetail } from "@/lib/format-error";

export default function Login() {
  const { loginWithPassword, setUser } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const handleGoogle = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  const tryDemo = async () => {
    setDemoBusy(true);
    try {
      const { data } = await api.post("/auth/demo");
      localStorage.setItem("smeagy_token", data.token);
      try { localStorage.removeItem("smeagy_tour_seen_v1"); } catch (_e) { /* noop */ }
      setUser(data.user);
      toast.success("Welcome to the Smeagy sandbox");
      navigate("/dashboard");
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Demo unavailable");
    } finally {
      setDemoBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await loginWithPassword(email, password);
      toast.success("Welcome back");
      navigate("/dashboard");
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left brand panel */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-[hsl(var(--primary))] text-white relative overflow-hidden">
        <div className="flex items-center gap-2 z-10">
          <Vault size={28} weight="duotone" />
          <span className="font-display font-bold text-2xl">Smeagy Ledger</span>
        </div>
        <div className="z-10 max-w-md">
          <div className="overline text-white/60">Household P&amp;L · Reconciliation · Encrypted</div>
          <h1 className="font-display text-5xl font-extrabold leading-none mt-4">
            Treat your home<br />like a business.
          </h1>
          <p className="mt-6 text-white/80 leading-relaxed">
            Import bank CSVs, reconcile every line with comments and receipts,
            and read your household&apos;s P&amp;L like an operator.
          </p>
        </div>
        <div className="z-10 text-xs text-white/60 font-mono-num">
          AES-256-GCM · TLS · Zero-third-party tracking
        </div>
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 80%, #ffffff20 0%, transparent 40%), radial-gradient(circle at 80% 20%, #ffffff20 0%, transparent 40%)",
          }}
        />
      </div>

      {/* Right form */}
      <div className="flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <div className="overline mb-2">Sign in</div>
          <h2 className="font-display font-bold text-3xl tracking-tight mb-8">Access your ledger</h2>

          <Button
            type="button"
            variant="outline"
            className="w-full rounded-none border-[var(--border)] mb-4"
            onClick={handleGoogle}
            data-testid="google-login-button"
          >
            <GoogleLogo size={18} weight="bold" className="mr-2" /> Continue with Google
          </Button>

          <Button
            type="button"
            variant="outline"
            className="w-full rounded-none border-[var(--border)] mb-4"
            onClick={tryDemo}
            disabled={demoBusy}
            data-testid="try-demo-login-button"
          >
            {demoBusy ? "Loading demo…" : "Try the sandbox — no signup"}
          </Button>

          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-[var(--border)]" />
            <span className="overline">or with email</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label className="overline">Email</Label>
              <Input
                type="email"
                required
                className="rounded-none mt-1"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="email-input"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label className="overline">Password</Label>
                <Link
                  to="/forgot-password"
                  className="text-xs text-[var(--text-secondary)] hover:text-[var(--primary)]"
                  data-testid="goto-forgot"
                >
                  Forgot?
                </Link>
              </div>
              <Input
                type="password"
                required
                className="rounded-none mt-1"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="password-input"
              />
            </div>
            <Button
              type="submit"
              disabled={busy}
              className="w-full rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]"
              data-testid="login-submit"
            >
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <p className="text-sm text-[var(--text-secondary)] mt-6">
            No account?{" "}
            <Link to="/register" className="text-[var(--primary)] font-medium" data-testid="goto-register">
              Create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
