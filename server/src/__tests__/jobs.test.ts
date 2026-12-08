import { describe, expect, it } from "vitest";
import type { KosItem } from "@kost-finder/shared";
import {
  JobCapacityError,
  JobManager,
  SseLimitError,
  type SequencedSseEvent,
} from "../lib/jobs.js";

function makeItem(overrides: Partial<KosItem> & { id: string; name: string }): KosItem {
  return {
    url: `https://www.google.com/maps/place/${overrides.id}`,
    lat: -6.227,
    lng: 106.832,
    distance: 400,
    category: "Kos-kosan",
    phone: null,
    whatsapp: null,
    whatsappLink: null,
    website: null,
    address: null,
    rating: null,
    reviewCount: null,
    priceRange: null,
    plusCode: null,
    hours: null,
    photoCount: null,
    reviews: null,
    enriched: false,
    waChecked: false,
    ...overrides,
  };
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("JobManager", () => {
  it("streams incremental item found and updated events then completes", async () => {
    const gate = deferred<void>();
    const manager = new JobManager({
      runner: async (_job, ctx) => {
        ctx.setStatus("searching", { phase: "search", message: "Mencari…" });
        await gate.promise;
        ctx.upsertItem(makeItem({ id: "k1", name: "Kos Alpha", distance: 600 }), "found");
        ctx.upsertItem(makeItem({ id: "k2", name: "Kos Beta", distance: 200 }), "found");
        ctx.setStatus("enriching", {
          phase: "enrich",
          message: "Mengambil detail…",
          done: 0,
          total: 2,
        });
        ctx.upsertItem(
          makeItem({
            id: "k2",
            name: "Kos Beta",
            distance: 200,
            phone: "081234567890",
            whatsappLink: "https://wa.me/6281234567890",
            enriched: true,
            waChecked: true,
          }),
          "updated",
        );
      },
    });

    const created = manager.createJob({
      origin: { label: "XL Tower", lat: -6.2271, lng: 106.8327 },
      maxDistance: 3000,
      queries: ["kos"],
    });

    const received: SequencedSseEvent[] = [];
    const sub = manager.subscribe(created.id, (ev) => received.push(ev));
    expect(sub).toBeDefined();
    expect(sub!.initialEvents[0].event.event).toBe("snapshot");

    gate.resolve();
    await new Promise((r) => setTimeout(r, 20));
    sub!.unsubscribe();

    const eventNames = received.map((e) => e.event.event);
    expect(eventNames).toContain("item");
    expect(eventNames).toContain("status");
    expect(eventNames).toContain("done");

    // Sequence numbers strictly increase
    for (let i = 1; i < received.length; i += 1) {
      expect(received[i].seq).toBeGreaterThan(received[i - 1].seq);
    }

    const finalJob = manager.getJob(created.id);
    expect(finalJob?.status).toBe("done");
    expect(finalJob?.items.map((i) => i.id)).toEqual(["k2", "k1"]);
    expect(finalJob?.items[0].phone).toBe("081234567890");
    expect(manager.getStats().totalSseClients).toBe(0);
  });

  it("enforces maxConcurrentJobs and maxQueuedJobs limits and drains queue FIFO", async () => {
    const gates = [deferred<void>(), deferred<void>()];
    let runCount = 0;

    const manager = new JobManager({
      limits: { maxConcurrentJobs: 1, maxQueuedJobs: 1 },
      runner: async (_job, ctx) => {
        const index = runCount++;
        ctx.setStatus("searching", { phase: "search", message: `Run #${index + 1}` });
        await gates[index]?.promise;
      },
    });

    const input = {
      origin: { label: "XL Tower", lat: -6.2271, lng: 106.8327 },
      maxDistance: 3000,
      queries: ["kos"],
    };

    const job1 = manager.createJob(input);
    const job2 = manager.createJob(input);

    expect(manager.getStats().activeJobs).toBe(1);
    expect(manager.getStats().queuedJobs).toBe(1);
    expect(manager.getJob(job2.id)?.status).toBe("queued");

    expect(() => manager.createJob(input)).toThrow(JobCapacityError);

    gates[0].resolve();
    await new Promise((r) => setTimeout(r, 20));

    expect(manager.getJob(job1.id)?.status).toBe("done");
    expect(manager.getJob(job2.id)?.status).toBe("searching");
    expect(manager.getStats().activeJobs).toBe(1);
    expect(manager.getStats().queuedJobs).toBe(0);

    gates[1].resolve();
    await new Promise((r) => setTimeout(r, 20));
    expect(manager.getJob(job2.id)?.status).toBe("done");
    expect(manager.getStats().activeJobs).toBe(0);
  });

  it("cancels running job via AbortSignal, ignores late updates, and pumps next queued job", async () => {
    let firstAborted = false;
    const secondStarted = deferred<void>();
    const secondFinish = deferred<void>();
    let runIndex = 0;

    const manager = new JobManager({
      limits: { maxConcurrentJobs: 1, maxQueuedJobs: 2 },
      runner: async (_job, ctx) => {
        const current = runIndex++;
        if (current === 0) {
          ctx.setStatus("searching", { phase: "search", message: "Running 1" });
          await new Promise<void>((resolve) => {
            ctx.signal.addEventListener("abort", () => {
              firstAborted = true;
              resolve();
            });
          });
          // Attempt a late mutation after cancellation — must be ignored
          ctx.upsertItem(makeItem({ id: "late", name: "Should be ignored" }), "found");
          return;
        }
        ctx.setStatus("searching", { phase: "search", message: "Running 2" });
        secondStarted.resolve();
        await secondFinish.promise;
      },
    });

    const input = {
      origin: { label: "Tebet", lat: -6.229, lng: 106.855 },
      maxDistance: 2000,
      queries: ["kos"],
    };

    const job1 = manager.createJob(input);
    const job2 = manager.createJob(input);

    const events: SequencedSseEvent[] = [];
    const sub = manager.subscribe(job1.id, (ev) => events.push(ev));

    const cancelled = manager.cancelJob(job1.id);
    expect(cancelled?.status).toBe("cancelled");
    expect(firstAborted).toBe(true);
    expect(events.some((e) => e.event.event === "cancelled")).toBe(true);

    await secondStarted.promise;
    expect(manager.getJob(job2.id)?.status).toBe("searching");
    expect(manager.getJob(job1.id)?.items).toHaveLength(0);

    sub?.unsubscribe();
    secondFinish.resolve();
    await new Promise((r) => setTimeout(r, 20));
    expect(manager.getJob(job2.id)?.status).toBe("done");
  });

  it("replays only missed events when lastEventId is provided and enforces maxSseClientsPerJob", async () => {
    const gate = deferred<void>();
    const manager = new JobManager({
      limits: { maxSseClientsPerJob: 2 },
      runner: async (_job, ctx) => {
        ctx.setStatus("searching", { phase: "search", message: "Step 1" });
        ctx.upsertItem(makeItem({ id: "k1", name: "Kos 1", distance: 100 }), "found");
        await gate.promise;
        ctx.upsertItem(makeItem({ id: "k2", name: "Kos 2", distance: 200 }), "found");
      },
    });

    const job = manager.createJob({
      origin: { label: "Tebet", lat: -6.229, lng: 106.855 },
      maxDistance: 2000,
      queries: ["kos"],
    });

    await new Promise((r) => setTimeout(r, 10));

    const sub1 = manager.subscribe(job.id, () => {});
    const sub2 = manager.subscribe(job.id, () => {});
    expect(manager.getStats().totalSseClients).toBe(2);
    expect(() => manager.subscribe(job.id, () => {})).toThrow(SseLimitError);

    const snapshotSeq = sub1!.initialEvents[0].seq;
    expect(snapshotSeq).toBeGreaterThan(0);

    sub1!.unsubscribe();
    sub1!.unsubscribe(); // idempotent
    expect(manager.getStats().totalSseClients).toBe(1);

    // Trigger more events after snapshotSeq
    gate.resolve();
    await new Promise((r) => setTimeout(r, 20));

    // Reconnect using Last-Event-ID = snapshotSeq -> should only replay new events (k2 + done)
    const replaySub = manager.subscribe(job.id, () => {}, snapshotSeq);
    expect(replaySub).toBeDefined();
    expect(replaySub!.isTerminal).toBe(true);
    expect(replaySub!.initialEvents.some((e) => e.event.event === "snapshot")).toBe(false);
    expect(
      replaySub!.initialEvents.some(
        (e) => e.event.event === "item" && e.event.data.item.id === "k2",
      ),
    ).toBe(true);
    expect(replaySub!.initialEvents.at(-1)?.event.event).toBe("done");

    sub2!.unsubscribe();
    expect(manager.getStats().totalSseClients).toBe(0);
  });
});
