/** Tipe data bersama untuk client & server Kost Finder. */

export interface KosReview {
  author: string | null;
  rating: number | null;
  date: string | null;
  meta: string | null;
  text: string | null;
}

export interface KosItem {
  id: string;
  name: string;
  url: string;
  lat: number;
  lng: number;
  distance: number;
  category: string | null;
  phone: string | null;
  whatsapp: string | null;
  whatsappLink: string | null;
  website: string | null;
  address: string | null;
  rating: number | null;
  reviewCount: number | null;
  priceRange: string | null;
  plusCode: string | null;
  hours: string | null;
  photoCount: string | null;
  reviews: KosReview[] | null;
  enriched: boolean;
  waChecked: boolean;
}

export interface KosOrigin {
  label: string;
  lat: number;
  lng: number;
  address?: string | null;
}

export interface KosProgress {
  phase: string;
  message: string;
  done?: number;
  total?: number;
  found?: number;
  queryIndex?: number;
  queryTotal?: number;
  seen?: number;
}

export type KosJobStatus =
  | "queued"
  | "searching"
  | "enriching"
  | "done"
  | "error"
  | "cancelled";

export interface KosJob {
  id: string;
  createdAt: number;
  status: KosJobStatus;
  origin: KosOrigin;
  maxDistance: number;
  queries: string[];
  progress: KosProgress;
  items: KosItem[];
  log: string[];
  error?: string | null;
  finishedAt?: number | null;
}

export interface KosJobSummary {
  id: string;
  status: KosJobStatus;
  createdAt: number;
  origin: KosOrigin;
  maxDistance: number;
  total: number;
}

export function isTerminalJobStatus(status: KosJobStatus): boolean {
  return status === "done" || status === "error" || status === "cancelled";
}
