import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { usePreferences } from "@/context/PreferencesContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";
import { User, Sun, Moon, MonitorPlay, EyeSlash, Eye } from "@phosphor-icons/react";
import { startOnboardingTour } from "@/components/OnboardingTour";

export default function Settings() {
  const { user, setUser } = useAuth();
  const { prefs, profile, save } = usePreferences();
  const navigate = useNavigate();
  const [name, setName] = useState(profile?.name || user?.name || "");
  const [savingProfile, setSavingProfile] = useState(false);

  const update = async (key, value) => {
    try {
      await save({ [key]: value });
      toast.success("Saved");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save");
    }
  };

  const saveName = async () => {
    setSavingProfile(true);
    try {
      const data = await save({ name });
      if (user) setUser({ ...user, name: data.profile.name });
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed");
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-3xl" data-testid="settings-page">
      <div className="overline">Account</div>
      <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight leading-none mt-2 mb-2">Profile &amp; Settings</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-8">
        Manage your profile, theme, and accessibility preferences. Changes sync across devices.
      </p>

      {/* Profile */}
      <section className="modern-card p-5 mb-6" aria-labelledby="profile-h">
        <h2 id="profile-h" className="overline mb-3 flex items-center gap-2"><User size={14} /> Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="overline mb-1 block">Email</Label>
            <Input value={profile?.email || user?.email || ""} disabled className="rounded-none" />
          </div>
          <div>
            <Label className="overline mb-1 block">Display name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="rounded-none" data-testid="profile-name" />
          </div>
        </div>
        <Button onClick={saveName} disabled={savingProfile} className="rounded-none bg-[hsl(var(--primary))] hover:bg-[var(--primary-hover)] mt-3" data-testid="save-profile">
          {savingProfile ? "Saving…" : "Save profile"}
        </Button>
      </section>

      {/* Onboarding tour replay */}
      <section className="modern-card p-5 mb-6" aria-labelledby="onboarding-h">
        <h2 id="onboarding-h" className="overline mb-3">Walkthrough</h2>
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium">See the intro walkthrough again</div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              A quick 60-second tour showing how to add a bank statement, review purchases, snap receipts, and read your weekly check-in.
            </div>
          </div>
          <Button
            variant="outline"
            className="rounded-none border-[var(--border)]"
            onClick={startOnboardingTour}
            data-testid="replay-tour-button"
          >
            Show me again
          </Button>
        </div>
      </section>

      {/* Appearance */}
      <section className="modern-card p-5 mb-6" aria-labelledby="appearance-h">
        <h2 id="appearance-h" className="overline mb-3">Appearance</h2>

        <div className="space-y-4">
          <div>
            <Label className="overline mb-1 block">Theme</Label>
            <div className="flex gap-2 flex-wrap">
              {[
                { v: "light", label: "Light", icon: Sun },
                { v: "dark", label: "Dark", icon: Moon },
                { v: "system", label: "System", icon: MonitorPlay },
              ].map(({ v, label, icon: Icon }) => (
                <button
                  key={v}
                  onClick={() => update("theme", v)}
                  data-testid={`theme-${v}`}
                  className={`px-3 h-9 flex items-center gap-2 border text-xs font-medium ${prefs.theme === v ? "border-[hsl(var(--primary))] bg-[var(--surface)] text-[hsl(var(--primary))]" : "border-[var(--border)]"}`}
                >
                  <Icon size={14} weight="duotone" /> {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="overline mb-1 block">Text size</Label>
            <Select value={prefs.text_size} onValueChange={(v) => update("text_size", v)}>
              <SelectTrigger className="w-48 rounded-none" data-testid="text-size"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="small">Small</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="large">Large</SelectItem>
                <SelectItem value="xlarge">Extra large</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="overline mb-1 block">Ledger row density</Label>
            <div className="flex gap-2 flex-wrap">
              {[
                { v: "compact", label: "Compact" },
                { v: "comfortable", label: "Comfortable" },
                { v: "relaxed", label: "Relaxed" },
              ].map(({ v, label }) => (
                <button
                  key={v}
                  onClick={() => update("ledger_density", v)}
                  data-testid={`density-${v}`}
                  className={`px-3 h-9 flex items-center gap-2 border text-xs font-medium rounded-md transition-colors ${prefs.ledger_density === v ? "border-[hsl(var(--primary))] bg-[var(--surface-tint)] text-[hsl(var(--primary))]" : "border-[hsl(var(--border))] hover:bg-[hsl(var(--accent))]"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Controls padding on the desktop Ledger table.
            </p>
          </div>
        </div>
      </section>

      {/* Notifications */}
      <section className="modern-card p-5 mb-6" aria-labelledby="notif-h">
        <h2 id="notif-h" className="overline mb-3">Notifications</h2>
        <ToggleRow
          label="Budget alert emails"
          description="Email me when any budget crosses its alert threshold, or goes over budget. Sent at most once per month per budget."
          checked={prefs.budget_alert_emails !== false}
          onChange={(v) => update("budget_alert_emails", v)}
          testid="toggle-budget-alerts"
        />
        <div className="mt-4">
          <Label className="overline mb-1 block">Insights digest emails</Label>
          <Select
            value={prefs.digest_frequency || "weekly"}
            onValueChange={(v) => update("digest_frequency", v)}
          >
            <SelectTrigger className="w-56 rounded-md" data-testid="digest-frequency"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="off">Off</SelectItem>
              <SelectItem value="weekly">Weekly · every Monday</SelectItem>
              <SelectItem value="monthly">Monthly · 1st of month</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            A friendly digest covering top spending, anomalies, and a financial-literacy tip.
          </p>
        </div>
      </section>

      {/* Accessibility */}
      <section className="modern-card p-5 mb-6" aria-labelledby="a11y-h">
        <h2 id="a11y-h" className="overline mb-3 flex items-center gap-2"><Eye size={14} /> Accessibility</h2>
        <p className="text-xs text-[var(--text-secondary)] mb-4">
          Designed to align with WCAG 2.1 AA. We honor your OS&apos;s reduced-motion preference automatically.
        </p>

        <div className="space-y-4">
          <ToggleRow
            label="Dyslexic-friendly font"
            description="Switch to OpenDyslexic, designed to reduce letter swapping for readers with dyslexia."
            checked={prefs.font === "dyslexic"}
            onChange={(v) => update("font", v ? "dyslexic" : "default")}
            testid="toggle-dyslexic"
          />
          <ToggleRow
            label="High contrast"
            description="Stronger borders and increased text contrast for low-vision readers."
            checked={prefs.high_contrast}
            onChange={(v) => update("high_contrast", v)}
            testid="toggle-contrast"
          />
          <ToggleRow
            label="Color-blind safe palette"
            description="Replaces category colors with a deuteranopia/protanopia-safe palette (covers ~8% of men)."
            checked={prefs.palette === "colorblind"}
            onChange={(v) => update("palette", v ? "colorblind" : "default")}
            testid="toggle-colorblind"
          />
          <ToggleRow
            label="Reduce motion"
            description="Disable hover transitions and entrance animations."
            checked={prefs.reduced_motion}
            onChange={(v) => update("reduced_motion", v)}
            testid="toggle-motion"
          />
          <ToggleRow
            label="Underline all links"
            description="Always underline text links instead of only on hover."
            checked={prefs.underline_links}
            onChange={(v) => update("underline_links", v)}
            testid="toggle-underline"
          />
        </div>
      </section>
    </div>
  );
}

function ToggleRow({ label, description, checked, onChange, testid }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-[var(--text-secondary)] mt-0.5">{description}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} data-testid={testid} />
    </div>
  );
}
