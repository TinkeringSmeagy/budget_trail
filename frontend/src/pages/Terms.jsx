import { LegalShell, LegalSection } from "@/components/LegalShell";

const UPDATED = "February 19, 2026";

export default function Terms() {
  return (
    <LegalShell title="Terms of Service" updated={UPDATED} testid="terms-page">
      <p>
        These Terms of Service (&quot;<strong>Terms</strong>&quot;) govern your access to and use of the
        Smeagy Ledger web application (the &quot;<strong>Service</strong>&quot;). By creating an account,
        signing in, or otherwise using the Service you agree to these Terms.
      </p>
      <p className="text-xs text-[var(--text-secondary)] italic">
        Smeagy Ledger is currently in <strong>private alpha</strong>. Features, availability and pricing
        may change without notice. This document is a plain-language draft and is not legal advice — you
        should review it with counsel before relying on it in a production context.
      </p>

      <LegalSection heading="1. Eligibility & accounts">
        <p>
          You must be at least 18 years old and able to form a binding contract to use the Service. You are
          responsible for keeping your credentials secure and for all activity that happens under your
          account. Tell us immediately at the contact address below if you suspect unauthorised access.
        </p>
      </LegalSection>

      <LegalSection heading="2. Your data">
        <p>
          You retain ownership of the financial data you upload (CSV transactions, receipts, comments,
          labels). You grant Smeagy Ledger a limited licence to process that data solely to operate,
          maintain, and improve the Service for you.
        </p>
        <p>
          Sensitive fields (transaction descriptions, amounts, comments) are encrypted at rest with
          AES-256-GCM. Receipt images are stored in encrypted object storage. See our{" "}
          <a href="/privacy" className="text-[hsl(var(--primary))] font-medium">Privacy Policy</a> for the full detail.
        </p>
      </LegalSection>

      <LegalSection heading="3. Acceptable use">
        <p>You agree not to:</p>
        <ul className="list-disc pl-6 space-y-1">
          <li>Upload data that does not belong to you or that you don&apos;t have permission to process.</li>
          <li>Reverse-engineer, scrape, or attempt to bypass the Service&apos;s security or rate limits.</li>
          <li>Use the Service to store or transmit unlawful, defamatory, or infringing material.</li>
          <li>Resell, sublicense, or provide the Service to a third party without our written consent.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="4. Not financial advice">
        <p>
          Smeagy Ledger is a bookkeeping and visualisation tool. The categorisations, insights, budgets,
          and educational tips it surfaces are informational only and do <strong>not</strong> constitute
          financial, tax, investment, or legal advice. Consult a qualified professional before acting on
          anything the Service shows you.
        </p>
      </LegalSection>

      <LegalSection heading="5. Third-party services">
        <p>
          The Service integrates with third parties (currently: Google via Emergent OAuth for sign-in;
          Resend for email; Stripe for billing; OpenAI GPT-4o Vision for receipt OCR; Emergent object
          storage). Their handling of your data is governed by their respective privacy policies.
        </p>
      </LegalSection>

      <LegalSection heading="6. Alpha service — availability & warranty">
        <p>
          The Service is provided <strong>&quot;as-is&quot;</strong> during the alpha period. We make no
          warranty that it will be uninterrupted, error-free, or secure against every attack vector. To
          the maximum extent permitted by law we disclaim all implied warranties, including merchantability
          and fitness for a particular purpose.
        </p>
      </LegalSection>

      <LegalSection heading="7. Limitation of liability">
        <p>
          To the maximum extent permitted by law, Smeagy Ledger&apos;s aggregate liability arising from or
          related to your use of the Service is limited to the greater of (a) the amount you paid us in
          the 12 months preceding the claim and (b) US$50.
        </p>
      </LegalSection>

      <LegalSection heading="8. Termination">
        <p>
          You may close your account at any time by contacting us. We may suspend or terminate access if
          you materially breach these Terms or if we are required to do so by law. On termination we will
          delete your data within 30 days, subject to any backup retention required by law.
        </p>
      </LegalSection>

      <LegalSection heading="9. Changes to these Terms">
        <p>
          We may update these Terms from time to time. If a change is material we will give notice by
          email or in-app banner at least 7 days before it takes effect. Continued use after the effective
          date constitutes acceptance.
        </p>
      </LegalSection>

      <LegalSection heading="10. Contact">
        <p>
          Questions about these Terms? Email <a href="mailto:hello@smeagyledger.example" className="text-[hsl(var(--primary))] font-medium">hello@smeagyledger.example</a>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
