export default function Stars({
  rating,
  reviewCount,
  size = "sm",
}: {
  rating: number | null;
  reviewCount?: number | null;
  size?: "sm" | "md";
}) {
  if (!rating) {
    return (
      <span className="text-xs text-[var(--color-custom-dark-blue)]/50">
        Belum ada rating
      </span>
    );
  }

  const rounded = Math.round(rating);
  const stars = "★★★★★".slice(0, rounded) + "☆☆☆☆☆".slice(0, 5 - rounded);

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`tracking-tight text-[#f0a500] ${size === "md" ? "text-base" : "text-sm"}`}
        aria-hidden
      >
        {stars}
      </span>
      <span
        className={`font-semibold text-[var(--color-custom-dark-blue)] ${
          size === "md" ? "text-sm" : "text-xs"
        }`}
      >
        {rating.toFixed(1).replace(".", ",")}
      </span>
      {typeof reviewCount === "number" && reviewCount > 0 && (
        <span className="text-xs text-[var(--color-custom-dark-blue)]/60">
          ({reviewCount} ulasan)
        </span>
      )}
    </span>
  );
}
