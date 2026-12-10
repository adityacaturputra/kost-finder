/** Shared data types for the Kost Finder client and server. */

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

/** Single Source of Truth for all kos search job lifecycle statuses. */
export const KOS_JOB_STATUS = {
  QUEUED: "queued",
  SEARCHING: "searching",
  ENRICHING: "enriching",
  DONE: "done",
  ERROR: "error",
  CANCELLED: "cancelled",
} as const;

export type KosJobStatus = (typeof KOS_JOB_STATUS)[keyof typeof KOS_JOB_STATUS];

/** Export formats supported by both client and server. */
export const EXPORT_FORMAT = {
  MD: "md",
  JSON: "json",
} as const;

export type ExportFormat = (typeof EXPORT_FORMAT)[keyof typeof EXPORT_FORMAT];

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

/** Returns true if the job has reached a terminal (non-running) status. */
export function isTerminalJobStatus(status: KosJobStatus): boolean {
  return (
    status === KOS_JOB_STATUS.DONE ||
    status === KOS_JOB_STATUS.ERROR ||
    status === KOS_JOB_STATUS.CANCELLED
  );
}
