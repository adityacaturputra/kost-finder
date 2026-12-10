import { clampStarCount, formatRating } from "@/lib/kos/format";

export const STAR_SIZE = {
  SM: "sm",
  MD: "md",
} as const;

export type StarSize = (typeof STAR_SIZE)[keyof typeof STAR_SIZE];

const SIZE_STYLES: Record<StarSize, { stars: string; label: string }> = {
  [STAR_SIZE.SM]: { stars: "text-sm", label: "text-xs" },
  [STAR_SIZE.MD]: { stars: "text-base", label: "text-sm" },
};

export default function Stars({
  rating,
  reviewCount,
  size = STAR_SIZE.SM,
}: {
  rating: number | null;
  reviewCount?: number | null;
  size?: StarSize;
}) {
  if (!rating) {
    return (
      <span className="text-xs text-[var(--color-custom-dark-blue)]/50">
        Belum ada rating
      </span>
    );
  }

  const rounded = clampStarCount(rating);
  const stars = "★★★★★".slice(0, rounded) + "☆☆☆☆☆".slice(0, 5 - rounded);
  const style = SIZE_STYLES[size];

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`tracking-tight text-[#f0a500] ${style.stars}`} aria-hidden>
        {stars}
      </span>
      <span className={`font-semibold text-[var(--color-custom-dark-blue)] ${style.label}`}>
        {formatRating(rating)}
      </span>
      {typeof reviewCount === "number" && reviewCount > 0 && (
        <span className="text-xs text-[var(--color-custom-dark-blue)]/60">
          ({reviewCount} ulasan)
        </span>
      )}
    </span>
  );
}
