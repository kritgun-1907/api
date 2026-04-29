// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  AI QUEUE — Bull / Redis                                                 ║
// ║  Max Music School · CallFlow                                             ║
// ║                                                                          ║
// ║  USAGE (from FTP poller or mobile controller):                           ║
// ║    import { enqueueAIJob } from "./queue/aiQueue";                       ║
// ║    if (durationSecs > 10) await enqueueAIJob(callId, r2Key);            ║
// ║                                                                          ║
// ║  CONCURRENCY = 1                                                         ║
// ║    One call processed at a time. Prevents OpenAI rate-limit spikes       ║
// ║    during burst ingestion. Raise to 2–3 only after load testing.         ║
// ║                                                                          ║
// ║  RETRY POLICY: 3 attempts, exponential backoff starting at 10s           ║
// ║    Attempt 1 fails → retry after 10s                                     ║
// ║    Attempt 2 fails → retry after 20s                                     ║
// ║    Attempt 3 fails → mark ai_status = 'failed', stop                    ║
// ║                                                                          ║
// ║  JOB ID = callId (prevents duplicate jobs for the same call)             ║
// ║                                                                          ║
// ║  DEV A INTEGRATION NOTE:                                                 ║
// ║  1. Rename to aiQueue.ts                                                 ║
// ║  2. Ensure these env vars exist in apps/api/.env:                        ║
// ║       REDIS_URL = redis://localhost:6379  (or your Redis Cloud URL)      ║
// ║  3. Call startAIWorker() once at server startup (e.g. in index.ts)      ║
// ║  4. Install if not present: npm install bull                              ║
// ║                             npm install -D @types/bull                   ║
// ╚══════════════════════════════════════════════════════════════════════════╝

import Bull from "bull";
import { processAIJob, AIJobData } from "../services/ai.service_add";

// ── Queue instance ─────────────────────────────────────────────────────────────

const aiQueue = new Bull<AIJobData>("ai-processing", {
  redis: process.env.REDIS_URL ?? "redis://localhost:6379",
  defaultJobOptions: {
    attempts:  3,
    backoff: {
      type:  "exponential",
      delay: 10_000,   // 10s base → 10s, 20s, 40s (Bull doubles each retry)
    },
    removeOnComplete: 100,  // keep last 100 completed jobs for inspection
    removeOnFail:     200,  // keep last 200 failed jobs for debugging
  },
  settings: {
    stallInterval:    30_000,   // re-queue stalled jobs every 30s (crash recovery)
    maxStalledCount:  2,        // mark failed after 2 stall recoveries
  },
});

// ── Worker registration ───────────────────────────────────────────────────────
// Call startAIWorker() once at server startup.
// Idempotent — safe to call multiple times (Bull ignores duplicate process() calls).

export function startAIWorker(): void {
  aiQueue.process(
    1,           // concurrency = 1
    processAIJob
  );

  aiQueue.on("completed", (job) => {
    console.log(`[AI queue] ✓ callId=${job.data.callId} completed (attempt ${job.attemptsMade + 1})`);
  });

  aiQueue.on("failed", (job, err) => {
    const final = job.attemptsMade >= (job.opts.attempts ?? 1);
    console.error(
      `[AI queue] ✗ callId=${job.data.callId} failed (attempt ${job.attemptsMade + 1}/${job.opts.attempts})${final ? " — PERMANENT" : ""}: ${err.message}`
    );
  });

  aiQueue.on("stalled", (job) => {
    console.warn(`[AI queue] ⚠ callId=${job.data.callId} stalled — requeuing`);
  });

  aiQueue.on("error", (err) => {
    console.error("[AI queue] Queue error:", err);
  });

  console.log("[AI queue] Worker started (concurrency=1)");
}

// ── Enqueue a call for AI processing ─────────────────────────────────────────
// Trigger this from FTP poller / mobile controller after audio is in R2.
// Only call for calls with duration_secs > 10.

export async function enqueueAIJob(callId: string, r2Key: string): Promise<void> {
  await aiQueue.add(
    { callId, r2Key },
    {
      jobId: callId,   // deduplication: ignores re-add if job already queued/active
    }
  );
  console.log(`[AI queue] Enqueued callId=${callId}`);
}

// ── Queue depth helper ────────────────────────────────────────────────────────
// Exposed via GET /system/status so the dashboard can show queue health.

export async function getQueueDepth(): Promise<{
  waiting:    number;
  active:     number;
  completed:  number;
  failed:     number;
  delayed:    number;
}> {
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    aiQueue.getWaitingCount(),
    aiQueue.getActiveCount(),
    aiQueue.getCompletedCount(),
    aiQueue.getFailedCount(),
    aiQueue.getDelayedCount(),
  ]);
  return { waiting, active, completed, failed, delayed };
}

export { aiQueue };
