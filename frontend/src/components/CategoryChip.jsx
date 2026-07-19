import { BUCKET_LABEL } from "@/lib/buckets";

export function CategoryChip({ cat, className = "" }) {
  const label = BUCKET_LABEL[cat] || cat;
  return <span className={`chip chip-${cat} ${className}`}>{label}</span>;
}
