import { Link } from "react-router-dom";
import { Vault } from "@phosphor-icons/react";

export function LegalShell({ title, updated, children, testid }) {
  return (
    <div className="min-h-screen bg-[var(--surface)]" data-testid={testid}>
      <header className="border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="max-w-3xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <Vault size={22} weight="duotone" className="text-[hsl(var(--primary))]" />
            <span className="font-display font-bold text-lg">Smeagy Ledger</span>
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/terms" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Terms</Link>
            <Link to="/privacy" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Privacy</Link>
            <Link to="/login" className="text-[hsl(var(--primary))] font-medium">Sign in</Link>
          </div>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-6 py-12">
        <div className="overline mb-2">Legal</div>
        <h1 className="font-display font-bold text-4xl tracking-tight leading-tight">{title}</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-3 font-mono-num">Last updated: {updated}</p>
        <div className="prose-legal mt-8 space-y-6 text-sm leading-relaxed text-[var(--text-primary)]">
          {children}
        </div>
      </main>
      <footer className="border-t border-[var(--border)] mt-12">
        <div className="max-w-3xl mx-auto px-6 py-6 text-xs text-[var(--text-secondary)] flex flex-wrap gap-4 justify-between">
          <span>&copy; Smeagy Ledger · Alpha</span>
          <span>Questions? <a href="mailto:hello@smeagyledger.example" className="text-[hsl(var(--primary))]">hello@smeagyledger.example</a></span>
        </div>
      </footer>
    </div>
  );
}

export function LegalSection({ heading, children }) {
  return (
    <section>
      <h2 className="font-display font-bold text-lg tracking-tight mt-8 mb-3 text-[var(--text-primary)]">{heading}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
