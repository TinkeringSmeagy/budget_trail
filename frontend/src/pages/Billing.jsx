import { useEffect, useState, useCallback } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Crown, CheckCircle, XCircle, ArrowRight, Lock } from "@phosphor-icons/react";

export default function Billing() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [status, setStatus] = useState(null);
  const [selected, setSelected] = useState("monthly");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pollMsg, setPollMsg] = useState(null);

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([
        api.get("/subscription/plans"),
        api.get("/subscription/status"),
      ]);
      setPlans(p.data.plans);
      setStatus(s.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const sid = searchParams.get("session_id");
    const cancelled = searchParams.get("cancelled");
    if (cancelled) {
      toast.info("Checkout cancelled");
      setSearchParams({}, { replace: true });
      return;
    }
    if (!sid) return;

    let attempts = 0;
    const maxAttempts = 8;
    setPollMsg("Confirming payment…");
    const poll = async () => {
      try {
        const { data } = await api.get(`/subscription/checkout/status/${sid}`);
        if (data.payment_status === "paid") {
          toast.success("Welcome to Pro!");
          setPollMsg(null);
          setSearchParams({}, { replace: true });
          await load();
          return;
        }
        if (data.status === "expired") {
          toast.error("Checkout expired");
          setPollMsg(null);
          setSearchParams({}, { replace: true });
          return;
        }
        if (++attempts < maxAttempts) {
          setTimeout(poll, 2000);
        } else {
          setPollMsg("Still processing. Refresh in a minute.");
        }
      } catch {
        setPollMsg("Could not verify payment status.");
      }
    };
    poll();
  }, [searchParams, setSearchParams, load]);

  const upgrade = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/subscription/checkout", {
        origin_url: window.location.origin,
        plan_id: selected,
      });
      window.location.href = data.url;
    } catch (err) {
      toast.error(err.response?.data?.detail || "Could not start checkout");
      setBusy(false);
    }
  };

  if (loading) return <div className="p-8 overline">Loading…</div>;

  const isPro = status?.active;
  const proPlanLabel = plans.find((p) => p.id === status?.plan)?.label || "Pro";

  return (
    <div className="p-4 sm:p-8 max-w-5xl" data-testid="billing-page">
      <div className="overline">Billing</div>
      <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2 mb-2">
        Subscription
      </h1>
      <p className="text-sm text-[var(--text-secondary)] mb-8">
        Unlock Tax-Ready Export &amp; Scheduled Reports. Cancel anytime.
      </p>

      {pollMsg && (
        <div className="border border-[var(--border)] bg-[var(--surface)] p-4 mb-6 text-sm">
          {pollMsg}
        </div>
      )}

      {isPro && (
        <div className="border-2 border-[var(--success)] bg-green-50 p-4 mb-6 flex items-center gap-3">
          <CheckCircle size={20} weight="fill" className="text-[var(--success)]" />
          <div className="flex-1">
            <div className="font-medium text-sm">Pro · {proPlanLabel} active</div>
            <div className="text-xs text-[var(--text-secondary)]">Renews / expires: {new Date(status.expires_at).toLocaleDateString()}</div>
          </div>
        </div>
      )}

      {/* Plan picker */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        {plans.map((p) => {
          const isSelected = selected === p.id;
          return (
            <button
              key={p.id}
              onClick={() => setSelected(p.id)}
              data-testid={`plan-${p.id}`}
              className={`text-left border-2 p-6 transition-all ${
                isSelected
                  ? "border-[var(--primary)] bg-[var(--surface)] shadow-[4px_4px_0_0_#111827]"
                  : "border-[var(--border)] hover:border-[var(--primary)]"
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="overline">{p.label}</div>
                {p.savings_pct > 0 && (
                  <span className="text-xs font-medium bg-[var(--success)] text-white px-2 py-0.5">
                    Save {p.savings_pct}%
                  </span>
                )}
              </div>
              <div className="font-display font-bold text-3xl font-mono-num">
                ${p.price}
                <span className="text-sm font-normal text-[var(--text-secondary)]">
                  {" "}/ {p.label.toLowerCase()}
                </span>
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-2 font-mono-num">
                ${p.monthly_equivalent.toFixed(2)}/month equivalent · {p.days} days
              </div>
              {isSelected && (
                <div className="text-xs text-[var(--primary)] mt-3 font-medium flex items-center gap-1">
                  <CheckCircle size={12} weight="fill" /> Selected
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Feature comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="border border-[var(--border)] p-6">
          <div className="overline">Free</div>
          <div className="font-display font-bold text-2xl mt-2">$0</div>
          <ul className="mt-4 space-y-1.5 text-sm">
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> CSV import &amp; categorization rules</li>
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> Ledger with comments &amp; receipts</li>
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> Household P&amp;L dashboard</li>
            <li className="flex items-center gap-2 text-[var(--text-secondary)]"><XCircle size={14} /> Tax-Ready Export (PDF + CSV)</li>
            <li className="flex items-center gap-2 text-[var(--text-secondary)]"><XCircle size={14} /> Email reports + scheduled sends</li>
          </ul>
        </div>
        <div className="border-2 border-[var(--primary)] bg-[var(--surface)] p-6 relative">
          <div className="absolute -top-3 left-6 bg-[var(--primary)] text-white text-xs px-2 py-0.5 tracking-wider uppercase">Pro</div>
          <div className="flex items-center gap-2 mt-2">
            <Crown size={18} weight="duotone" className="text-[var(--primary)]" />
            <div className="overline">Pro · Tax-Ready</div>
          </div>
          <ul className="mt-4 space-y-1.5 text-sm">
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> Everything in Free</li>
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> <b>PDF P&amp;L statement</b> + transaction CSV</li>
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> <b>Email reports</b> with CC contacts</li>
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> <b>Scheduled monthly reports</b></li>
            <li className="flex items-center gap-2"><CheckCircle size={14} className="text-[var(--success)]" /> Date-range filtering for exports</li>
          </ul>
          <Button
            onClick={upgrade}
            disabled={busy}
            className="mt-5 w-full rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]"
            data-testid="upgrade-pro-button"
          >
            {busy ? "Loading…" : <>
              {isPro ? "Extend" : "Upgrade"} — ${plans.find((p) => p.id === selected)?.price} {plans.find((p) => p.id === selected)?.label}
              <ArrowRight size={14} className="ml-2" />
            </>}
          </Button>
          <p className="text-xs text-[var(--text-secondary)] mt-3 flex items-center gap-1">
            <Lock size={10} /> Secure checkout via Stripe
          </p>
        </div>
      </div>
    </div>
  );
}
