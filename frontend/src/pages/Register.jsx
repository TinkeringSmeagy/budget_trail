import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Vault } from "@phosphor-icons/react";

export default function Register() {
  const { registerWithPassword } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "", name: "" });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (form.password.length < 6) return toast.error("Password must be at least 6 chars");
    setBusy(true);
    try {
      await registerWithPassword(form.email, form.password, form.name);
      toast.success("Account created");
      navigate("/dashboard");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-[var(--surface)]">
      <div className="w-full max-w-sm bg-white border border-[var(--border)] p-8">
        <div className="flex items-center gap-2 mb-6">
          <Vault size={22} weight="duotone" className="text-[var(--primary)]" />
          <span className="font-display font-bold text-lg">Smeagy Ledger</span>
        </div>
        <div className="overline mb-1">Create account</div>
        <h2 className="font-display font-bold text-3xl tracking-tight mb-6">Start your ledger</h2>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label className="overline">Name</Label>
            <Input className="rounded-none mt-1" value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} data-testid="name-input" />
          </div>
          <div>
            <Label className="overline">Email</Label>
            <Input type="email" required className="rounded-none mt-1" value={form.email} onChange={(e) => setForm({...form, email: e.target.value})} data-testid="email-input" />
          </div>
          <div>
            <Label className="overline">Password</Label>
            <Input type="password" required className="rounded-none mt-1" value={form.password} onChange={(e) => setForm({...form, password: e.target.value})} data-testid="password-input" />
          </div>
          <Button type="submit" disabled={busy} className="w-full rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]" data-testid="register-submit">
            {busy ? "Creating…" : "Create account"}
          </Button>
        </form>

        <p className="text-sm text-[var(--text-secondary)] mt-6">
          Already have an account?{" "}
          <Link to="/login" className="text-[var(--primary)] font-medium" data-testid="goto-login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
