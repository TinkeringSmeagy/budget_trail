import { useState, useMemo } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Vault } from "@phosphor-icons/react";
import { formatApiErrorDetail } from "@/lib/format-error";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = useMemo(() => params.get("token") || "", [params]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();
  const { checkAuth } = useAuth();

  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 6) return toast.error("Password must be at least 6 characters");
    if (password !== confirm) return toast.error("Passwords do not match");
    setBusy(true);
    try {
      await api.post("/auth/password-reset/confirm", { token, new_password: password });
      setDone(true);
      toast.success("Password updated");
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-[var(--surface)]">
      <div className="w-full max-w-sm modern-card p-8" data-testid="reset-page">
        <div className="flex items-center gap-2 mb-6">
          <Vault size={22} weight="duotone" className="text-[hsl(var(--primary))]" />
          <span className="font-display font-bold text-lg">Smeagy Ledger</span>
        </div>

        {!token ? (
          <div>
            <h2 className="font-display font-bold text-2xl tracking-tight mb-2">Missing token</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              This link is invalid. Please request a new reset from{" "}
              <Link to="/forgot-password" className="text-[hsl(var(--primary))] font-medium">Forgot password</Link>.
            </p>
          </div>
        ) : done ? (
          <div data-testid="reset-done">
            <h2 className="font-display font-bold text-2xl tracking-tight mb-2">You&apos;re all set</h2>
            <p className="text-sm text-[var(--text-secondary)] mb-6">
              Your password has been updated. You can sign in with the new one now.
            </p>
            <Button
              onClick={() => navigate("/login")}
              className="w-full rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
              data-testid="reset-goto-login"
            >
              Continue to sign in
            </Button>
          </div>
        ) : (
          <>
            <div className="overline mb-1">Choose a new password</div>
            <h2 className="font-display font-bold text-3xl tracking-tight mb-6">Reset password</h2>
            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label className="overline">New password</Label>
                <Input
                  type="password" required minLength={6}
                  className="rounded-none mt-1"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  data-testid="reset-password"
                />
              </div>
              <div>
                <Label className="overline">Confirm password</Label>
                <Input
                  type="password" required minLength={6}
                  className="rounded-none mt-1"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  data-testid="reset-confirm"
                />
              </div>
              <Button
                type="submit"
                disabled={busy}
                className="w-full rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)]"
                data-testid="reset-submit"
              >
                {busy ? "Updating…" : "Update password"}
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
