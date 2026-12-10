"use client";

import { memo } from "react";
import type { KosItem } from "@kost-finder/shared";
import { formatDistance } from "@/lib/kos/format";
import Stars from "./Stars";

interface KosCardProps {
  item: KosItem;
  active: boolean;
  onSelect: (id: string) => void;
  streaming?: boolean;
}

function KosCardBase({ item, active, onSelect, streaming = false }: KosCardProps) {
  const awaitingDetails = streaming && !item.enriched;

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(item.id)}
        className={`w-full rounded-2xl border bg-white p-4 text-left transition
          hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2
          focus-visible:ring-[var(--color-custom-blue)] ${
            active
              ? "border-[var(--color-custom-blue)] shadow-md ring-1 ring-[var(--color-custom-blue)]/40"
              : "border-black/5 shadow-sm"
          }`}
        aria-current={active}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-bold text-[var(--color-custom-dark-blue)]">
              {item.name}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars rating={item.rating} reviewCount={item.reviewCount} />
              {item.category && (
                <span className="rounded-full bg-[var(--color-custom-blue)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--color-custom-blue)]">
                  {item.category}
                </span>
              )}
            </div>
          </div>

          <span className="shrink-0 rounded-full bg-[var(--color-custom-dark-blue)] px-2.5 py-1 text-[11px] font-bold text-white">
            {formatDistance(item.distance)}
          </span>
        </div>

        {item.address && (
          <p className="mt-2 line-clamp-1 text-xs text-[var(--color-custom-dark-blue)]/70">
            {item.address}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          {item.phone ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-custom-blue)]/10 px-2 py-1 text-[var(--color-custom-dark-blue)]">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M6.6 10.8c1.2 2.4 3.2 4.4 5.6 5.6l2-2c.3-.3.7-.4 1.1-.2 1.2.4 2.4.6 3.7.6.6 0 1 .4 1 1V19c0 .6-.4 1-1 1C9.6 20 4 14.4 4 6c0-.6.4-1 1-1h3.2c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.7.1.4 0 .8-.2 1.1l-2 2z" />
              </svg>
              {item.phone}
            </span>
          ) : awaitingDetails ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-amber-700">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
              Mengambil detail…
            </span>
          ) : (
            <span className="rounded-lg bg-black/5 px-2 py-1 text-[var(--color-custom-dark-blue)]/50">
              Tanpa telepon
            </span>
          )}

          {item.whatsappLink && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#25d366]/15 px-2 py-1 text-[#127a3b]">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .1-1.7-.1-.4-.1-1-.3-1.7-.6-2.9-1.3-4.8-4.3-5-4.5-.1-.2-.9-1.2-.9-2.3 0-1.1.6-1.6.8-1.8.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5.2.5.7 1.8.8 1.9.1.2.1.3 0 .5-.1.2-.2.3-.4.5-.2.2-.4.4-.5.5-.2.2-.3.3-.1.6.2.4.9 1.5 1.9 2.4 1.3 1.2 2.2 1.5 2.5 1.6.2.1.4.1.6-.1.2-.2.7-.8.9-1.1.2-.3.4-.2.6-.1.2.1 1.5.7 1.7.8.2.1.4.2.4.3.1.2.1.6-.1 1.1z" />
              </svg>
              WhatsApp
            </span>
          )}

          {item.website && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-black/5 px-2 py-1 text-[var(--color-custom-dark-blue)]/70">
              Website
            </span>
          )}
        </div>
      </button>
    </li>
  );
}

const KosCard = memo(KosCardBase);
export default KosCard;
