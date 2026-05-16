import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Plus, Trash, EnvelopeSimple } from "@phosphor-icons/react";

export default function Contacts() {
  const [list, setList] = useState([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/contacts");
      setList(data);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      const { data } = await api.post("/contacts", { email: email.trim(), name: name.trim() || null });
      setList((prev) => prev.find((c) => c.email === data.email) ? prev : [...prev, data]);
      setEmail(""); setName("");
      toast.success("Contact saved");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save contact");
    }
  };

  const remove = async (id) => {
    await api.delete(`/contacts/${id}`);
    setList((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <div className="p-8 max-w-3xl" data-testid="contacts-page">
      <div className="overline">Address book</div>
      <h1 className="font-display font-bold text-4xl tracking-tight leading-none mt-2 mb-2">Contacts</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-8">
        Saved recipients for quick CC selection when emailing P&amp;L reports — e.g. your accountant or spouse.
      </p>

      <form onSubmit={add} className="border border-[var(--border)] p-5 mb-6">
        <div className="overline mb-3">New contact</div>
        <div className="grid grid-cols-1 md:grid-cols-[2fr,2fr,auto] gap-3 items-end">
          <div>
            <label className="overline mb-1 block">Email</label>
            <Input type="email" className="rounded-none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="accountant@firm.com" data-testid="contact-email-input" />
          </div>
          <div>
            <label className="overline mb-1 block">Display name (optional)</label>
            <Input className="rounded-none" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sarah at Smith CPA" data-testid="contact-name-input" />
          </div>
          <Button type="submit" className="rounded-none bg-[var(--primary)] hover:bg-[var(--primary-hover)]" data-testid="contact-add-button">
            <Plus size={14} className="mr-1" /> Add
          </Button>
        </div>
      </form>

      <div className="overline mb-2">Saved · {list.length}</div>
      <div className="border border-[var(--border)]">
        <table className="w-full ledger-table">
          <thead>
            <tr>
              <th className="text-left">Email</th>
              <th className="text-left">Name</th>
              <th className="w-12"></th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={3} className="text-center py-8 text-[var(--text-secondary)]">Loading…</td></tr>}
            {!loading && list.length === 0 && (
              <tr><td colSpan={3} className="text-center py-10 text-[var(--text-secondary)]">
                <EnvelopeSimple size={20} className="inline-block mr-1 align-text-bottom" />
                No saved contacts yet.
              </td></tr>
            )}
            {list.map((c) => (
              <tr key={c.id} data-testid={`contact-row-${c.id}`}>
                <td className="font-mono-num">{c.email}</td>
                <td>{c.name || <span className="text-[var(--text-secondary)]">—</span>}</td>
                <td>
                  <button onClick={() => remove(c.id)} className="text-[var(--text-secondary)] hover:text-[var(--danger)]" data-testid={`delete-contact-${c.id}`}>
                    <Trash size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
