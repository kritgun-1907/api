// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  AI SERVICE — Job Processor                                              ║
// ║  Max Music School · CallFlow                                             ║
// ║                                                                          ║
// ║  PIPELINE (per call):                                                    ║
// ║   1. Mark call ai_status = 'processing'                                  ║
// ║   2. Download audio from R2 → /tmp                                       ║
// ║   3. Transcribe with Whisper (language: hi)                              ║
// ║   4. Diarize with GPT-4o-mini (Agent vs Caller turns)                   ║
// ║   5. Summarise + sentiment with GPT-4o-mini                              ║
// ║   6. Write results → DB, mark ai_status = 'done'                        ║
// ║   On any error: mark ai_status = 'failed' (final attempt only)          ║
// ║                                                                          ║
// ║  DEV A INTEGRATION NOTE:                                                 ║
// ║  1. Rename to ai.service.ts                                              ║
// ║  2. Replace DB calls (marked DB_CALL) with your actual ORM/query        ║
// ║  3. Ensure these env vars exist in apps/api/.env:                        ║
// ║       OPENAI_API_KEY = <from OpenAI dashboard>                           ║
// ║  4. Install if not present: npm install openai                           ║
// ╚══════════════════════════════════════════════════════════════════════════╝

import fs from "fs";
import path from "path";
import OpenAI from "openai";
import type { Job } from "bull";
import { storage } from "./storage.service_add";
import {
  buildDiarizationPrompt,
  buildSummaryPrompt,
  Turn,
} from "../queue/prompts_add";

// ── OpenAI client ─────────────────────────────────────────────────────────────

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AIJobData {
  callId: string;
  r2Key:  string;
}

interface SummaryResult {
  summary:   string;
  sentiment: "positive" | "negative" | "neutral";
}

// ── DB stubs — replace with your actual ORM/query layer ──────────────────────
// Each function is typed to show exactly which columns are written.

async function dbSetProcessing(callId: string): Promise<void> {
  // DB_CALL: UPDATE calls SET ai_status = 'processing' WHERE id = callId
  void callId;
  throw new Error("DB_CALL: implement dbSetProcessing");
}

async function dbWriteResults(
  callId: string,
  results: {
    transcript_raw:  string;
    transcript_json: Turn[];   // stored as JSONB — column name matches schema
    summary:         string;
    sentiment:       "positive" | "negative" | "neutral";
    ai_status:       "done";
    // updated_at is set via NOW() in the UPDATE query — no need to pass it
  }
): Promise<void> {
  // DB_CALL:
  // UPDATE calls SET
  //   ai_status = 'done', transcript_raw = $1, transcript_json = $2,
  //   summary = $3, sentiment = $4, updated_at = NOW()
  // WHERE id = $5
  void callId; void results;
  throw new Error("DB_CALL: implement dbWriteResults");
}

async function dbSetFailed(callId: string): Promise<void> {
  // DB_CALL: UPDATE calls SET ai_status = 'failed' WHERE id = callId
  void callId;
  throw new Error("DB_CALL: implement dbSetFailed");
}

// ── Step helpers ──────────────────────────────────────────────────────────────

async function transcribe(localPath: string): Promise<string> {
  const fileStream = fs.createReadStream(localPath);
  const response = await openai.audio.transcriptions.create({
    model:    "whisper-1",
    file:     fileStream,
    language: "hi",        // Hindi — Whisper still handles Hinglish fine
    response_format: "text",
  });
  return response.trim();
}

async function diarize(transcriptRaw: string): Promise<Turn[]> {
  const prompt = buildDiarizationPrompt(transcriptRaw);
  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    response_format: { type: "json_object" },
    temperature: 0.1,
  });

  const raw = response.choices[0]?.message?.content ?? "{}";

  // Prompt asks for { "turns": [...] } — unwrap here.
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Diarization: invalid JSON — ${raw.slice(0, 200)}`);
  }

  // Accept either a root array (if model complies) or a { turns: [...] } wrapper
  const turns: unknown = Array.isArray(parsed)
    ? parsed
    : (parsed as Record<string, unknown>).turns;

  if (!Array.isArray(turns)) {
    throw new Error(`Diarization: expected array, got ${JSON.stringify(parsed).slice(0, 200)}`);
  }

  return (turns as { speaker: string; text: string }[]).map((t) => ({
    speaker: t.speaker === "Caller" ? "Caller" : "Agent",
    text:    String(t.text ?? ""),
  }));
}

async function summarise(turns: Turn[]): Promise<SummaryResult> {
  const prompt = buildSummaryPrompt(turns);
  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    response_format: { type: "json_object" },
    temperature: 0,
  });

  const raw = response.choices[0]?.message?.content ?? "{}";
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error(`Summary: invalid JSON — ${raw.slice(0, 200)}`);
  }

  const summary   = String(parsed.summary   ?? "").trim();
  const sentiment = parsed.sentiment;

  if (sentiment !== "positive" && sentiment !== "negative" && sentiment !== "neutral") {
    throw new Error(`Summary: unexpected sentiment value "${sentiment}"`);
  }

  return { summary, sentiment };
}

// ── Main job processor ────────────────────────────────────────────────────────

export async function processAIJob(job: Job<AIJobData>): Promise<void> {
  const { callId, r2Key } = job.data;

  // Attempt-scoped temp path prevents collision if Bull retries in parallel
  const tmpPath = path.join("/tmp", `ai_${callId}_${job.attemptsMade}.wav`);

  await dbSetProcessing(callId);

  try {
    // ── 1. Verify audio exists before doing any work ──────────────────────
    const exists = await storage.exists(r2Key);
    if (!exists) {
      throw new Error(`Audio not found in R2: ${r2Key}`);
    }

    // ── 2. Download ───────────────────────────────────────────────────────
    await storage.download(r2Key, tmpPath);

    // ── 3. Transcribe ─────────────────────────────────────────────────────
    const transcriptRaw = await transcribe(tmpPath);

    // ── 4. Diarize ────────────────────────────────────────────────────────
    const turns = await diarize(transcriptRaw);

    // ── 5. Summarise + sentiment ──────────────────────────────────────────
    const { summary, sentiment } = await summarise(turns);

    // ── 6. Write to DB ────────────────────────────────────────────────────
    await dbWriteResults(callId, {
      transcript_raw:  transcriptRaw,
      transcript_json: turns,
      summary,
      sentiment,
      ai_status:       "done",
    });

  } catch (err) {
    const isFinalAttempt = job.attemptsMade >= (job.opts.attempts ?? 1) - 1;
    if (isFinalAttempt) {
      console.error(`[AI] call ${callId} failed permanently after ${job.attemptsMade + 1} attempt(s):`, err);
      await dbSetFailed(callId).catch(() => {});
    } else {
      console.warn(`[AI] call ${callId} attempt ${job.attemptsMade + 1} failed, will retry:`, err);
    }
    throw err; // re-throw so Bull applies retry/backoff

  } finally {
    // Always clean up temp file — on success, retry, or permanent failure
    fs.unlink(tmpPath, () => {});
  }
}
