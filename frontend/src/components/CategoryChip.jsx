const LABELS = {
  revenue: "Revenue",
  fixed_cost: "Fixed Cost",
  discretionary: "Discretionary",
  asset: "Asset",
  uncategorized: "Uncategorized",
};

export function CategoryChip({ cat }) {
  return <span className={`chip chip-${cat}`}>{LABELS[cat] || cat}</span>;
}
