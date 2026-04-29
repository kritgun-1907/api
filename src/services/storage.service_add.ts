// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  STORAGE SERVICE — Cloudflare R2 (S3-compatible)                        ║
// ║  Max Music School · CallFlow                                             ║
// ║                                                                          ║
// ║  DEV A INTEGRATION NOTE:                                                 ║
// ║  1. Rename to storage.service.ts                                         ║
// ║  2. Ensure these env vars exist in apps/api/.env:                        ║
// ║       R2_ENDPOINT      = https://<account_id>.r2.cloudflarestorage.com  ║
// ║       R2_ACCESS_KEY_ID = <from R2 API tokens>                           ║
// ║       R2_SECRET_ACCESS_KEY = <from R2 API tokens>                       ║
// ║       R2_BUCKET        = callflow-recordings                             ║
// ║  3. Install if not present: npm install @aws-sdk/client-s3               ║
// ║                             @aws-sdk/s3-request-presigner                ║
// ╚══════════════════════════════════════════════════════════════════════════╝

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import fs from "fs";
import { pipeline } from "stream/promises";
import { Readable } from "stream";

// ── R2 Client ────────────────────────────────────────────────────────────────

const s3 = new S3Client({
  endpoint: process.env.R2_ENDPOINT!,
  region: "auto",
  credentials: {
    accessKeyId:     process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

const BUCKET = process.env.R2_BUCKET!;

// ── R2 key conventions ───────────────────────────────────────────────────────
//   KoreCall (FTP):  recordings/korecall/{YYYY-MM}/{callId}.wav
//   Android:         recordings/android/{YYYY-MM}/{callId}.wav
//
// The r2Key is constructed at ingestion time (FTP poller / mobile controller)
// and stored in calls.audio_storage_key. The storage service operates on that key.

export const storage = {

  // ── Upload a local file to R2 ─────────────────────────────────────────────
  // Called by: FTP poller after downloading from FTP server
  //            Mobile controller after receiving multipart upload
  async upload(localPath: string, r2Key: string, contentType = "audio/wav"): Promise<void> {
    const fileBuffer = fs.readFileSync(localPath);
    await s3.send(
      new PutObjectCommand({
        Bucket:      BUCKET,
        Key:         r2Key,
        Body:        fileBuffer,
        ContentType: contentType,
      })
    );
  },

  // ── Download a file from R2 to a local path ───────────────────────────────
  // Called by: AI service to download audio before transcription
  async download(r2Key: string, localPath: string): Promise<void> {
    const response = await s3.send(
      new GetObjectCommand({ Bucket: BUCKET, Key: r2Key })
    );
    if (!response.Body) {
      throw new Error(`R2 download: empty body for key ${r2Key}`);
    }
    const writeStream = fs.createWriteStream(localPath);
    await pipeline(response.Body as Readable, writeStream);
  },

  // ── Generate a presigned URL for frontend audio playback ─────────────────
  // Called by: GET /calls/:id — returned as audio_presigned_url
  // Expiry:    15 minutes (900 seconds) — enough for in-session playback
  //            The frontend AudioPlayer fetches the URL fresh from GET /calls/:id
  //            each time the panel opens, so 15 min is always enough.
  async getPresignedUrl(r2Key: string, expiresInSeconds = 900): Promise<string> {
    return getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: BUCKET, Key: r2Key }),
      { expiresIn: expiresInSeconds }
    );
  },

  // ── Check if a key exists in R2 ───────────────────────────────────────────
  // Used before AI processing to guard against missing audio (failed upload)
  async exists(r2Key: string): Promise<boolean> {
    try {
      await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: r2Key }));
      return true;
    } catch {
      return false;
    }
  },

  // ── Delete a file from R2 ─────────────────────────────────────────────────
  // Called by: DELETE /calls/:id (owner only) or data-retention cleanup job
  async delete(r2Key: string): Promise<void> {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: r2Key }));
  },

  // ── Build the R2 key for a new recording ─────────────────────────────────
  // Deterministic key from callId + source type. Use this at ingestion time.
  buildKey(
    callId: string,
    source: "korecall" | "android",
    extension = "wav"
  ): string {
    const now  = new Date();
    const yyyy = now.getFullYear();
    const mm   = String(now.getMonth() + 1).padStart(2, "0");
    return `recordings/${source}/${yyyy}-${mm}/${callId}.${extension}`;
  },
};
