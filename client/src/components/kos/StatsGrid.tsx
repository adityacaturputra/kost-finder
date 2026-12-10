import { formatRating } from "@/lib/kos/format";
import type { KosStats } from "@/lib/kos/use-kos-filters";

export default function StatsGrid({
  total,
  stats,
}: {
  total: number;
  stats: KosStats;
}) {
  const cards = [
    { label: "Kosan ditemukan", value: total },
    { label: "Ada telepon", value: stats.withPhone },
    { label: "Ada WhatsApp", value: stats.withWa },
    {
      label: "Rata-rata rating",
      value: stats.avgRating !== null ? formatRating(stats.avgRating) : "—",
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm"
        >
          <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/50">
            {card.label}
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--color-custom-dark-blue)]">
            {card.value}
          </p>
        </div>
      ))}
    </div>
  );
}
