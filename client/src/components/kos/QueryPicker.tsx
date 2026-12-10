"use client";

export default function QueryPicker({
  presetQueries,
  selectedQueries,
  toggleQuery,
}: {
  presetQueries: readonly string[];
  selectedQueries: readonly string[];
  toggleQuery: (query: string) => void;
}) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/60">
        Kata kunci pencarian
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {presetQueries.map((query) => {
          const active = selectedQueries.includes(query);
          return (
            <button
              key={query}
              type="button"
              onClick={() => toggleQuery(query)}
              aria-pressed={active}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                active
                  ? "border-[var(--color-custom-blue)] bg-[var(--color-custom-blue)] text-white"
                  : "border-black/10 text-[var(--color-custom-dark-blue)]/70 hover:border-[var(--color-custom-blue)]/40 hover:bg-[var(--color-custom-blue)]/10"
              }`}
            >
              {query}
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-[var(--color-custom-dark-blue)]/50">
        Semakin banyak kata kunci, semakin luas cakupan — tapi prosesnya lebih lama
        (Google Maps membatasi ±120 hasil per kata kunci).
      </p>
    </div>
  );
}
