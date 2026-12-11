import type { MoveLabel } from "@/lib/classify";

interface LabelMeta {
  name: string;
  symbol: string;
  background: string;
  text: string;
  /** Finishes "10. Nxb5 ..." */
  phrase: string;
}

export const LABEL_META: Record<MoveLabel, LabelMeta> = {
  brilliant: { name: "Brilliant", symbol: "!!", background: "#06b6d4", text: "#fff", phrase: "is brilliant" },
  great: { name: "Great", symbol: "!", background: "#3b82f6", text: "#fff", phrase: "is a great move" },
  best: { name: "Best", symbol: "★", background: "#22c55e", text: "#fff", phrase: "is the best move" },
  excellent: { name: "Excellent", symbol: "✓", background: "#65a30d", text: "#fff", phrase: "is excellent" },
  good: { name: "Good", symbol: "✓", background: "#5f7f68", text: "#fff", phrase: "is good" },
  book: { name: "Book", symbol: "≡", background: "#9a7b4f", text: "#fff", phrase: "is a book move" },
  inaccuracy: { name: "Inaccuracy", symbol: "?!", background: "#eab308", text: "#18181b", phrase: "is an inaccuracy" },
  mistake: { name: "Mistake", symbol: "?", background: "#f97316", text: "#fff", phrase: "is a mistake" },
  blunder: { name: "Blunder", symbol: "??", background: "#ef4444", text: "#fff", phrase: "is a blunder" },
};

export function LabelBadge({ label, size = "sm" }: { label: MoveLabel; size?: "sm" | "lg" }) {
  const meta = LABEL_META[label];
  const dims = size === "lg" ? "h-6 min-w-6 text-xs" : "h-4 min-w-4 text-[9px]";
  return (
    <span
      title={meta.name}
      aria-label={meta.name}
      className={`inline-flex shrink-0 items-center justify-center rounded-full px-1 font-bold leading-none shadow ${dims}`}
      style={{ background: meta.background, color: meta.text }}
    >
      {meta.symbol}
    </span>
  );
}
