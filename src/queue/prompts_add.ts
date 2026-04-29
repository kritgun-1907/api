// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  AI PROMPT TEMPLATES                                                     ║
// ║  Max Music School · CallFlow                                             ║
// ║                                                                          ║
// ║  HOW TO EDIT:                                                            ║
// ║  - Edit the prompt TEXT freely inside the template literals.             ║
// ║  - Do NOT change function names or signatures — ai.service_add.ts        ║
// ║    imports these directly.                                               ║
// ║  - Do NOT change the described JSON output shapes — the parser in        ║
// ║    ai.service_add.ts expects those exact field names.                    ║
// ║  - After editing, restart the API server for changes to take effect.     ║
// ║                                                                          ║
// ║  DEV A INTEGRATION NOTE:                                                 ║
// ║  Rename this file to prompts.ts and place in apps/api/src/queue/         ║
// ╚══════════════════════════════════════════════════════════════════════════╝

export type Turn = { speaker: "Agent" | "Caller"; text: string };

// ─────────────────────────────────────────────────────────────────────────────
// PROMPT 1: SPEAKER DIARIZATION
//
// PURPOSE:
//   Takes a raw, unseparated transcript string from Whisper and splits it into
//   labeled speaker turns. GPT identifies who is the Agent (school staff) and
//   who is the Caller (student, parent, or prospect) based on content patterns.
//
// INPUT:  transcriptRaw — plain text string from Whisper (no speaker labels)
// OUTPUT: JSON array of { speaker: "Agent" | "Caller", text: string }
//
// TUNING TIPS:
//   - If GPT is mis-identifying speakers, add more domain-specific examples
//     under "The Agent typically" / "The Caller typically" sections.
//   - If you get merged turns, change "Do not merge consecutive lines" to a
//     more explicit example showing the expected split.
//   - For language: calls are Hindi/Hinglish. GPT handles this well by default.
//     If accuracy drops, add: "The call is in Hindi or Hinglish (Hindi+English
//     code-switching). Transcribe phonetically if needed."
// ─────────────────────────────────────────────────────────────────────────────
export function buildDiarizationPrompt(transcriptRaw: string): string {
  return `You are a call transcript analyzer for Max Music School, a music academy in India.
A raw call transcript is provided below — it contains no speaker labels.
Your task is to identify two speakers and label every turn correctly.

SPEAKER DEFINITIONS
───────────────────
Agent (school employee):
  - Answers the call, usually greets with "Max Music School" or "हेलो, मैक्स म्यूजिक"
  - Discusses: class timings, batch schedules, instrument courses, enrollment procedures,
    fee structures, trial classes, teacher availability, exam schedules
  - Tone: professional, informative, helpful
  - May switch between Hindi and English (Hinglish)
  - Often says: "aapka naam kya hai", "kaunsa instrument", "batch mein jagah hai",
    "fees yeh hain", "demo class le sakte hain", "form bharna hoga"

Caller (student, parent, or prospective student):
  - The person who called or was called
  - Asks questions, makes requests, expresses concerns
  - May be hesitant, confused, or in a hurry
  - Asks about: admission, fees, timing fit, class levels, teacher qualification,
    progress, cancellations, refunds, exam dates
  - May express: satisfaction ("theek hai", "okay", "sure"), frustration,
    or indecision ("sochke bataunga", "call karta hoon")

RULES
─────
1. Every line of dialogue must be assigned to exactly one speaker.
2. Do NOT merge consecutive turns by the same speaker — preserve natural breaks.
3. If a speaker continues after a short acknowledgement from the other side,
   that acknowledgement is its own separate turn.
4. Ignore filler sounds (mm-hmm, haan, okay) that are < 5 words — omit them
   rather than attributing them incorrectly.
5. If you genuinely cannot tell who said a line, assign it to "Agent".
6. The first turn is almost always the Agent (they answered the call).

TRANSCRIPT
──────────
"""
${transcriptRaw}
"""

Return ONLY a valid JSON object with a "turns" key. No explanation, no markdown, no extra text.
Required format:
{
  "turns": [
    { "speaker": "Agent", "text": "Max Music School, how can I help you?" },
    { "speaker": "Caller", "text": "Hi, I wanted to ask about guitar classes." }
  ]
}`;
}


// ─────────────────────────────────────────────────────────────────────────────
// PROMPT 2: SUMMARY + SENTIMENT ANALYSIS
//
// PURPOSE:
//   Given the diarized (speaker-labeled) transcript, produces:
//   1. A concise 2–3 sentence call summary
//   2. A sentiment classification: "positive" | "negative" | "neutral"
//
// INPUT:  turns — array of { speaker, text } from the diarization step
// OUTPUT: JSON object { summary: string, sentiment: "positive"|"negative"|"neutral" }
//
// TUNING TIPS:
//   SENTIMENT CALIBRATION:
//   - If too many calls land on "neutral" when they should be "positive", make
//     the positive criteria broader (e.g., add "caller got information they
//     clearly needed without friction").
//   - If "negative" is too sensitive (firing on minor complaints), add:
//     "A single small complaint that was immediately resolved is neutral, not negative."
//   - If you want sentiment to reflect OUTCOME rather than EMOTION, change:
//     "The caller's emotional state" → "Whether the caller's need was met"
//
//   SUMMARY QUALITY:
//   - If summaries are too generic, add: "Always mention the specific instrument
//     or course discussed. Never write 'the caller asked about classes' —
//     write 'the caller asked about beginner guitar classes on weekends'."
//   - To add a recommended follow-up action to the summary, add a third output
//     field: "action": "string" and update the parser in ai.service_add.ts.
// ─────────────────────────────────────────────────────────────────────────────
export function buildSummaryPrompt(turns: Turn[]): string {
  const conversationText = turns
    .map((t) => `${t.speaker}: ${t.text}`)
    .join("\n");

  return `You are analyzing a customer service call from Max Music School, a music academy in India.
Students and parents call to inquire about music courses (guitar, keyboard, vocals, tabla, violin, etc.),
class schedules, fees, enrollment, cancellations, and other administrative matters.

CALL TRANSCRIPT
───────────────
${conversationText}

─────────────────────────────────────────────────────────────────────
TASK 1 — CALL SUMMARY
─────────────────────────────────────────────────────────────────────
Write 2–3 sentences summarizing what happened in this call.

Rules for a good summary:
  • Be specific — name the instrument/course discussed if mentioned (e.g., "guitar",
    "keyboard beginners batch", "vocal Level 2")
  • Name the outcome — did the caller enroll? Get information? Get a callback?
    Express dissatisfaction? Hang up unresolved?
  • Include any action item — "Agent promised to callback", "Trial class booked for Saturday"
  • Do NOT write vague sentences like "The caller asked about classes." Be precise.
  • Write in English even if the conversation was in Hindi/Hinglish.

─────────────────────────────────────────────────────────────────────
TASK 2 — SENTIMENT CLASSIFICATION
─────────────────────────────────────────────────────────────────────
Classify the overall sentiment of this call as EXACTLY one of:
"positive", "negative", or "neutral"

Detailed rubric — read carefully:

POSITIVE — Use when the call ends with a clear good outcome:
  ✓ Caller successfully enrolled or confirmed enrollment in a batch
  ✓ Caller's question or concern was fully resolved and they seemed satisfied
  ✓ Trial/demo class was booked successfully
  ✓ Payment issue or fee confusion was clarified without frustration
  ✓ Rescheduling or cancellation was handled smoothly with no friction
  ✓ Caller explicitly thanked the agent or expressed satisfaction
    ("shukriya", "thank you", "bahut achha", "perfect", "theek hai, book karo")
  ✓ A prospective student showed clear interest and took a next step
  → When in doubt between positive and neutral: if the caller got what they
    called for, lean positive.

NEGATIVE — Use when the call ends with unresolved tension or dissatisfaction:
  ✗ Caller expressed frustration, anger, or disappointment at any point
    AND it was not resolved by the end of the call
  ✗ Complaint about a specific teacher, class quality, timing, or facility
    that the agent could not address
  ✗ Caller threatened to cancel enrollment, demanded a refund, or said
    they will not continue ("band karna hai", "refund chahiye", "join nahi karna")
  ✗ The same issue was raised again ("pehle bhi bola tha", "phir se yahi problem")
    suggesting it was already unresolved from a previous call
  ✗ Agent admitted they could not help and offered no alternative
  ✗ Call ended abruptly or caller hung up without resolution
  → A single minor complaint that was IMMEDIATELY resolved is NOT negative — use neutral.

NEUTRAL — Use for all informational or inconclusive calls:
  ○ General inquiry about fees, timings, batch availability, instruments offered —
    caller got answers but took no action
  ○ Caller said "sochke bataunga" / "will think about it" / "will call back" —
    no enrollment or commitment
  ○ Administrative update: address change, number update, exam date confirmation
    — no emotional content either way
  ○ Call where both sides were professional and informational but nothing was
    resolved or committed to
  ○ Short calls where the caller asked 1–2 questions and disconnected normally
  → Default to neutral when you cannot clearly identify positive or negative signals.

─────────────────────────────────────────────────────────────────────

Return ONLY valid JSON. No explanation, no markdown, no extra text:
{ "summary": "2–3 sentence summary here.", "sentiment": "positive" }`;
}


// ─────────────────────────────────────────────────────────────────────────────
// PROMPT 3: MISC CALL CLASSIFICATION (future use)
//
// PURPOSE:
//   If you want AI to auto-classify WHY a short/misc call was misc, use this.
//   Currently misc reason is set by the FTP/Android ingestion based on duration
//   alone. This prompt can classify among: disconnected, no_response, spam,
//   test, other — useful for the Misc Calls stats page breakdown.
//
// STATUS: Not wired in ai.service_add.ts yet. Add when needed.
// ─────────────────────────────────────────────────────────────────────────────
export function buildMiscClassificationPrompt(transcriptRaw: string): string {
  return `A very short phone call transcript is shown below. It was flagged as a
"miscellaneous call" because it was under 10 seconds or had no substantive content.

Classify this call as exactly one of:
  "disconnected" — call connected but dropped immediately, no dialogue
  "no_response"  — agent answered but caller said nothing / only silence
  "spam"         — robocall, telemarketer, automated message, sales pitch
  "test"         — internal test call, agent testing the line
  "other"        — doesn't fit the above categories

TRANSCRIPT:
"""
${transcriptRaw || "(empty — no audio transcribed)"}
"""

Return ONLY valid JSON:
{ "misc_reason": "disconnected" }`;
}
