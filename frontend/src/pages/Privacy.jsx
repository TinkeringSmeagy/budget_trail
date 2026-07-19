import { LegalShell, LegalSection } from "@/components/LegalShell";

const UPDATED = "February 19, 2026";

export default function Privacy() {
  return (
    <LegalShell title="Privacy Policy" updated={UPDATED} testid="privacy-page">
      <p>
        We take the privacy of your household&apos;s financial data seriously. This policy explains what we
        collect, how we protect it, and the choices you have.
      </p>
      <p className="text-xs text-[var(--text-secondary)] italic">
        Smeagy Ledger is in <strong>private alpha</strong>. This document is a plain-language draft; the
        underlying implementation is described in our public repository. This is not legal advice.
      </p>

      <LegalSection heading="1. What we collect">
        <ul className="list-disc pl-6 space-y-1">
          <li><strong>Account data</strong>: email, display name, hashed password (bcrypt), and — if you
            sign in with Google — the profile picture URL Google returns.</li>
          <li><strong>Financial data you upload</strong>: transaction date, description, amount, category,
            label, comment, and receipt image files.</li>
          <li><strong>Product data</strong>: preferences (theme, digest frequency, accessibility),
            budgets, custom rules, and recurring-transaction records.</li>
          <li><strong>Operational logs</strong>: request timestamps, IP address, user-agent, and
            client-side error reports (see &quot;Telemetry&quot; below).</li>
          <li><strong>Billing</strong>: if you subscribe, Stripe processes your card details on their own
            infrastructure and we only store a customer ID and subscription status.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="2. How we protect it">
        <ul className="list-disc pl-6 space-y-1">
          <li>All traffic is served over TLS.</li>
          <li>Transaction descriptions, amounts, and comments are encrypted at rest with
            <strong> AES-256-GCM</strong> using a per-field envelope pattern.</li>
          <li>Receipt files live in encrypted object storage; URLs are non-guessable and signed on
            download.</li>
          <li>Passwords are hashed with <strong>bcrypt</strong> (cost factor ≥ 12). We never store plain
            passwords and cannot recover them if lost — use the reset flow.</li>
          <li>Auth cookies are marked <code>HttpOnly</code>, <code>Secure</code>, and <code>SameSite</code>.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="3. Telemetry">
        <p>
          When the app hits an unhandled JavaScript error we POST a small crash record (error message,
          stack trace, current URL) to our own backend so we can fix bugs. These records are retained for
          30 days and are visible only to the Smeagy Ledger operators. We do <strong>not</strong> use a
          third-party analytics or session-replay vendor.
        </p>
      </LegalSection>

      <LegalSection heading="4. Third-party processors">
        <ul className="list-disc pl-6 space-y-1">
          <li><strong>Google</strong> (via Emergent OAuth) — sign-in identity only.</li>
          <li><strong>Resend</strong> — delivers transactional emails (password reset, budget alerts,
            insights digest). Resend sees the recipient email and message contents.</li>
          <li><strong>OpenAI</strong> (via Emergent LLM key) — processes receipt images you upload to the
            receipt scanner. Images are transmitted only when you choose to scan.</li>
          <li><strong>Stripe</strong> — processes payments if you subscribe. Handled entirely on their
            servers; we don&apos;t see full card numbers.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="5. Cookies">
        <p>
          We use one authentication cookie (<code>session_token</code>) if you sign in with Google, and a
          bearer token stored in <code>localStorage</code> for the email/password flow. We do not use
          advertising, tracking, or fingerprinting cookies.
        </p>
      </LegalSection>

      <LegalSection heading="6. Your rights">
        <p>You may at any time:</p>
        <ul className="list-disc pl-6 space-y-1">
          <li>Access and edit your data through the app (Ledger, Labels, Rules, Settings).</li>
          <li>Export your P&amp;L and transactions via the Reports page.</li>
          <li>Delete your account by contacting us at the address below. We&apos;ll remove your data
            within 30 days, subject to any legally-required backups.</li>
        </ul>
        <p>
          If you are in the EEA / UK, you additionally have the rights of access, rectification, erasure,
          restriction, portability, and objection under GDPR / UK-GDPR. Email us to exercise them.
        </p>
      </LegalSection>

      <LegalSection heading="7. Data location">
        <p>
          The Service is hosted in the United States. By using the Service you consent to your data being
          processed there.
        </p>
      </LegalSection>

      <LegalSection heading="8. Children">
        <p>
          The Service is not directed to children under 16 and we do not knowingly collect their data. If
          you believe a child has provided us data, contact us and we&apos;ll delete it.
        </p>
      </LegalSection>

      <LegalSection heading="9. Changes">
        <p>
          Material changes to this policy will be notified by email or in-app banner at least 7 days
          before taking effect.
        </p>
      </LegalSection>

      <LegalSection heading="10. Contact">
        <p>
          Questions or requests? Email <a href="mailto:privacy@smeagyledger.example" className="text-[hsl(var(--primary))] font-medium">privacy@smeagyledger.example</a>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
