"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto my-12 max-w-lg rounded-3xl border border-black/5 bg-white p-6 text-center shadow-sm">
      <p className="text-xs font-bold uppercase tracking-widest text-red-500">
        Terjadi kesalahan
      </p>
      <h2 className="mt-2 text-lg font-bold text-[var(--color-custom-dark-blue)]">
        Halaman gagal dimuat
      </h2>
      <p className="mt-2 text-xs leading-relaxed text-[var(--color-custom-dark-blue)]/70">
        {error.message || "Terjadi error tak terduga saat menampilkan data."}
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 rounded-xl bg-[var(--color-custom-blue)] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--color-custom-dark-blue)]"
      >
        Coba muat ulang
      </button>
    </div>
  );
}
