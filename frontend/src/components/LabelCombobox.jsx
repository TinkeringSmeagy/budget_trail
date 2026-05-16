import { useState, useEffect, useMemo } from "react";
import api from "@/lib/api";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CaretDown, X, Check } from "@phosphor-icons/react";

const BUCKET_LABEL = {
  revenue: "Revenue",
  fixed_cost: "Fixed",
  discretionary: "Discretionary",
  asset: "Asset",
  uncategorized: "Uncategorized",
};

let _cache = null;
let _cacheTime = 0;

export async function fetchLabels(force = false) {
  if (!force && _cache && Date.now() - _cacheTime < 30000) return _cache;
  const { data } = await api.get("/labels");
  _cache = data;
  _cacheTime = Date.now();
  return data;
}

export function invalidateLabelsCache() {
  _cache = null;
  _cacheTime = 0;
}

/**
 * LabelCombobox - autocomplete picker for fine-grained labels.
 * Props:
 *  - value: current label name (string|null)
 *  - bucket: current bucket (for fallback chip color when label is null)
 *  - onChange(name|null): called when user picks/clears
 *  - size: "sm" (default) | "xs"
 *  - testId
 */
export default function LabelCombobox({ value, bucket, onChange, size = "sm", testId }) {
  const [open, setOpen] = useState(false);
  const [labels, setLabels] = useState([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    fetchLabels().then((d) => { if (alive) setLabels(d); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const grouped = useMemo(() => {
    const buckets = ["revenue", "fixed_cost", "discretionary", "asset"];
    return buckets.map((b) => ({
      bucket: b,
      items: labels
        .filter((l) => l.bucket === b)
        .sort((a, c) => a.name.localeCompare(c.name)),
    }));
  }, [labels]);

  const pick = (name) => {
    onChange(name);
    setOpen(false);
    setQuery("");
  };

  const clear = (e) => {
    e.stopPropagation();
    onChange(null);
  };

  const trigger = size === "xs" ? "h-7" : "h-8";
  const displayBucket = value ? labels.find((l) => l.name === value)?.bucket || bucket : bucket;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`flex items-center gap-1 px-2.5 ${trigger} border border-[hsl(var(--border))] bg-[var(--surface)] rounded-md text-xs hover:border-[hsl(var(--primary))] hover:bg-[hsl(var(--accent))] transition-colors min-w-[140px] justify-between`}
          data-testid={testId}
        >
          <span className="flex items-center gap-1.5 truncate">
            {value ? (
              <>
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full chip-${displayBucket}`}
                  style={{ background: "currentColor" }}
                />
                <span className="truncate">{value}</span>
              </>
            ) : (
              <span className="text-[var(--text-secondary)] italic">
                {BUCKET_LABEL[bucket] || "Uncategorized"}
              </span>
            )}
          </span>
          <span className="flex items-center gap-0.5 shrink-0">
            {value && (
              <span
                onClick={clear}
                className="text-[var(--text-secondary)] hover:text-[var(--danger)] p-0.5"
                aria-label="Clear label"
                role="button"
                tabIndex={-1}
              >
                <X size={11} />
              </span>
            )}
            <CaretDown size={11} className="text-[var(--text-secondary)]" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0 rounded-none" align="start">
        <Command>
          <CommandInput
            placeholder="Search labels…"
            value={query}
            onValueChange={setQuery}
            data-testid={testId ? `${testId}-search` : undefined}
          />
          <CommandList className="max-h-72">
            <CommandEmpty>
              No label found.{" "}
              <a href="/labels" className="text-[var(--primary)] underline">Create one →</a>
            </CommandEmpty>
            {grouped.map((g) => (
              g.items.length > 0 && (
                <CommandGroup key={g.bucket} heading={BUCKET_LABEL[g.bucket]}>
                  {g.items.map((l) => (
                    <CommandItem
                      key={l.id}
                      value={l.name}
                      onSelect={() => pick(l.name)}
                      data-testid={testId ? `${testId}-item-${l.name}` : undefined}
                    >
                      <span className={`chip chip-${l.bucket} mr-2`} style={{ padding: "0 6px", fontSize: 9 }}>
                        {BUCKET_LABEL[l.bucket]}
                      </span>
                      <span className="flex-1">{l.name}</span>
                      {value === l.name && <Check size={12} className="text-[var(--primary)]" />}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
