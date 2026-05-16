import { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Crown, CheckCircle, XCircle, ArrowRight, Lock } from "@phosphor-icons/react";

export default function Billing() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pollMsg, setPollMsg] = useState(null);

  const loadStatus = useCallback(async () => {
    try {
      const { data } = await api.get("/subscription/status");
      setStatus(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  // If returning from Stripe with session_id, poll status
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
          toast.success("Welcome to Pro! Tax-Ready Export unlocked.");
          setPollMsg(null);
          setSearchParams({}, { replace: true });
          await loadStatus();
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
  }, [searchParams, setSearchParams, loadStatus]);

  const upgrade = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/subscription/checkout", {
        origin_url: window.location.origin,
      });
      window.location.href = data.url;
    } catch (err) {
      toast.error(err.response?.data?.detail || "Could not start checkout");
      setBusy(false);
    }
  };

  if (loading) return <div className="p-8 overline">Loading…</div>;

  const isPro = status?.active;

  return (
    <div className="p-8 max-w-4xl" data-testid="billing-page">
      <div className="overline">Billing</div>
      <h1 className="font-display font-bold text-4xl tracking-tight leading-none mt-2 mb-2">
        Subscription
      </h1>
      <p className="text-sm text-[var(--text-secondary)] mb-8">
        Unlock Tax-Ready Export — formatted PDF P&amp;L statements + complete transaction CSVs ready for your accountant.
      </p>

      {pollMsg && (
        <div className="border border-[var(--border)] bg-[var(--surface)] p-4 mb-6 text-sm">
          {pollMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Free plan */}
        <div className="border border-[var(--border)] p-6">
          <div className="overline">Free</div>
          <div className="font-display font-bold text-3xl mt-2">$0<span className="text-sm font-normal text-[var(--text-secondary)]"> /month</span></div>
          <ul className="mt-6 space-y-2 text-sm">
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> CSV import &amp; column mapping</li>
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> Ledger with comments &amp; receipts</li>
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> Household P&amp;L dashboard</li>
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> Custom categorization rules</li>
            <li className="flex items-center gap-2 text-[var(--text-secondary)]"><XCircle size={16} /> Tax-Ready Export (PDF + CSV)</li>
          </ul>
          {!isPro && (
            <div className="mt-6 overline text-[var(--text-secondary)]">Current plan</div>
          )}
        </div>

        {/* Pro plan */}
        <div className={`border-2 ${isPro ? "border-[var(--success)]" : "border-[var(--primary)]"} p-6 relative bg-[var(--surface)]`}>
          <div className="absolute -top-3 left-6 bg-[var(--primary)] text-white text-xs px-2 py-0.5 tracking-wider uppercase">Pro</div>
          <div className="flex items-center gap-2 mt-2">
            <Crown size={18} weight="duotone" className="text-[var(--primary)]" />
            <div className="overline">Pro · Tax-Ready</div>
          </div>
          <div className="font-display font-bold text-3xl mt-2">$9<span className="text-sm font-normal text-[var(--text-secondary)]"> /month</span></div>
          <ul className="mt-6 space-y-2 text-sm">
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> Everything in Free</li>
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> <strong>PDF P&amp;L statement</strong> (accountant-ready)</li>
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> <strong>Full transaction CSV export</strong></li>
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> Date-range filtering for exports</li>
            <li className="flex items-center gap-2"><CheckCircle size={16} className="text-[var(--success)]" /> Priority support</li>
          </ul>

          {isPro ? (
            <div className="mt-6">
              <div className="flex items-center gap-2 text-[var(--success)] text-sm font-medium">
                <CheckCircle size={16} weight="fill" /> Active subscription
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">
                Renews / expires: {new Date(status.expires_at).toLocaleDateString()}
              </div>
              <Button
                onClick={upgrade}
                disabled={busy}
                variant="outline"
                className="mt-4 rounded-none"
                data-testid="extend-pro-button"
              >
                {busy ? "Loading…" : "Extend +30 days"}
              </Button>
            </div>
          ) : (
            <Button
              onClick={upgrade}
              disabled={busy}
              className="mt-6 w-full rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]"
              data-testid="upgrade-pro-button"
            >
              {busy ? "Loading…" : <>Upgrade to Pro <ArrowRight size={14} className="ml-2" /></>}
            </Button>
          )}
          <p className="text-xs text-[var(--text-secondary)] mt-3 flex items-center gap-1">
            <Lock size={10} /> Secure checkout via Stripe · cancel anytime
          </p>
        </div>
      </div>
    </div>
  );
}
