// CallFlow mock API — dev only, no real DB
// Run: node mock-server.js
// Credentials: admin@maxmusic.com / admin123  |  staff@maxmusic.com / staff123

const http    = require("http");
const crypto  = require("crypto");

const PORT    = 4000;
const SECRET  = "dev-secret-do-not-use-in-prod";

// ─── JWT helpers ────────────────────────────────────────────────────────────

function b64url(str) {
  return Buffer.from(str).toString("base64url");
}

function sign(header, payload) {
  const data = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig  = crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}

function makeToken(user) {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    { alg: "HS256", typ: "JWT" },
    {
      sub:         user.id,
      name:        user.name,
      email:       user.email,
      role:        user.role,
      color_index: user.color_index,
      iat:         now,
      exp:         now + 8 * 60 * 60,
    }
  );
}

// ─── Seed data ───────────────────────────────────────────────────────────────

const USERS = [
  { id: "u-owner-1", name: "Max Owner",  email: "admin@maxmusic.com",  password: "admin123", role: "owner",    color_index: 0, phone: "+91 98765 00001", status: "active" },
  { id: "u-emp-1",   name: "Priya Shah", email: "priya@maxmusic.com",  password: "staff123", role: "employee", color_index: 1, phone: "+91 98765 00002", status: "active" },
  { id: "u-emp-2",   name: "Ravi Kumar", email: "ravi@maxmusic.com",   password: "staff456", role: "employee", color_index: 2, phone: "+91 98765 00003", status: "active" },
];

const STUDENTS = [
  { id: "s-1", name: "Ananya Mehta",  phone: "+919876500101", notes: "Guitar — Monday 4 PM", created_at: new Date(Date.now() - 30 * 86400000).toISOString() },
  { id: "s-2", name: "Rohan Gupta",   phone: "+919876500102", notes: "Keyboard — Wed 6 PM",  created_at: new Date(Date.now() - 20 * 86400000).toISOString() },
  { id: "s-3", name: "Simran Kaur",   phone: "+919876500103", notes: null,                    created_at: new Date(Date.now() - 10 * 86400000).toISOString() },
];

const LINES = [
  { id: "l-1", line_number: "Line 1", employee_id: "u-emp-1", employee_name: "Priya Shah", employee_color_index: 1, purpose: "Front desk",  assigned_at: new Date(Date.now() - 5 * 86400000).toISOString(), call_count_today: 12 },
  { id: "l-2", line_number: "Line 2", employee_id: "u-emp-2", employee_name: "Ravi Kumar", employee_color_index: 2, purpose: "Studio 1",    assigned_at: new Date(Date.now() - 3 * 86400000).toISOString(), call_count_today:  7 },
  { id: "l-3", line_number: "Line 3", employee_id: null,       employee_name: null,          employee_color_index: null, purpose: null,      assigned_at: null,                                              call_count_today:  0 },
];

const INTERCOMS = [
  { id: "i-1", intercom_code: "IC-01", phone_number: "+919876500201", assigned_at: new Date(Date.now() - 7 * 86400000).toISOString(), call_count_total: 34 },
  { id: "i-2", intercom_code: "IC-02", phone_number: "+919876500202", assigned_at: new Date(Date.now() - 4 * 86400000).toISOString(), call_count_total: 18 },
  { id: "i-3", intercom_code: "IC-03", phone_number: null,            assigned_at: null,                                              call_count_total:  0 },
];

function makeCalls() {
  const sources = ["korecall", "android_app"];
  const directions = ["inbound", "outbound"];
  const sentiments = ["positive", "neutral", "negative"];
  const employees = [
    { id: "u-emp-1", name: "Priya Shah", color_index: 1 },
    { id: "u-emp-2", name: "Ravi Kumar", color_index: 2 },
  ];
  const callers = [
    { phone: "+919876500101", student: "Ananya Mehta" },
    { phone: "+919876500102", student: "Rohan Gupta" },
    { phone: "+919876500999", student: null },   // New number
    { phone: "Unknown",       student: null },   // Private/blocked
  ];

  const calls = [];
  for (let i = 0; i < 60; i++) {
    const emp    = employees[i % employees.length];
    const caller = callers[i % callers.length];
    const src    = sources[i % 2];
    const isMisc = i % 8 === 0;

    calls.push({
      id:                  `call-${i + 1}`,
      source:              src,
      device_id:           src === "android_app" ? `dev-${emp.id}` : null,
      source_label:        src === "android_app" ? `${emp.name.split(" ")[0]}'s Phone` : `Line ${(i % 3) + 1}`,
      line_number:         src === "korecall" ? `Line ${(i % 3) + 1}` : null,
      intercom_code:       src === "korecall" ? `IC-0${(i % 3) + 1}` : null,
      call_direction:      directions[i % 2],
      caller_phone:        caller.phone,
      student_name:        caller.student,
      called_at:           new Date(Date.now() - i * 3600000 * 2).toISOString(),
      duration_secs:       60 + (i * 37 % 240),
      employee_id:         emp.id,
      employee_name:       emp.name,
      employee_color_index: emp.color_index,
      is_misc:             isMisc,
      misc_reason:         isMisc ? ["disconnected", "no_response", "spam"][i % 3] : null,
      resolution_status:   i % 5 === 0 ? "resolved" : i % 7 === 0 ? "escalated" : null,
      audio_presigned_url: i % 4 === 0 ? null : "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
      ai_status:           i < 10 ? "pending" : "done",
      summary:             i >= 10 ? `Student inquired about ${["guitar", "keyboard", "vocal"][i % 3]} lessons. Issue ${["resolved", "escalated", "noted"][i % 3]}.` : null,
      transcript_raw:      null,
      transcript_json:     i >= 10 ? [
        { speaker: "Agent",  text: "Hello, Max Music School. How can I help you?" },
        { speaker: "Caller", text: `Hi, I'd like to ask about ${["guitar", "keyboard", "vocal"][i % 3]} lessons.` },
        { speaker: "Agent",  text: "Of course! Let me check our schedule for you." },
      ] : null,
      sentiment:           i >= 10 ? sentiments[i % 3] : null,
      created_at:          new Date(Date.now() - i * 3600000 * 2).toISOString(),
      updated_at:          new Date(Date.now() - i * 3600000 * 2).toISOString(),
    });
  }
  return calls;
}

const ALL_CALLS = makeCalls();

// ─── HTTP server ─────────────────────────────────────────────────────────────

function json(res, data, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try { resolve(JSON.parse(body)); } catch { resolve({}); }
    });
  });
}

http.createServer(async (req, res) => {
  // Always set CORS headers first — before any routing or async work
  res.setHeader("Access-Control-Allow-Origin",  "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");

  const url    = new URL(req.url, `http://localhost:${PORT}`);
  const path   = url.pathname.replace("/api/v1", "");
  const method = req.method;

  // CORS preflight
  if (method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  console.log(`${method} ${path}`);

  // ── Auth ──────────────────────────────────────────────────────────────────

  if (path === "/auth/login" && method === "POST") {
    const body = await parseBody(req);
    const user = USERS.find((u) => u.email === body.email && u.password === body.password);
    if (!user) return json(res, { message: "Invalid email or password." }, 401);
    const { password: _, ...safeUser } = user;
    return json(res, { token: makeToken(safeUser), user: safeUser });
  }

  // ── System status ─────────────────────────────────────────────────────────

  if (path === "/system/status" && method === "GET") {
    return json(res, {
      ftp_last_sync_at:     new Date(Date.now() - 8 * 60000).toISOString(),
      android_last_sync_at: new Date(Date.now() - 25 * 60000).toISOString(),
      ai_queue_pending:     3,
    });
  }

  // ── Employees ─────────────────────────────────────────────────────────────

  if (path === "/employees" && method === "GET") {
    return json(res, USERS.map(({ password: _, ...u }) => u));
  }

  if (path.match(/^\/employees\/[^/]+$/) && method === "GET") {
    const id   = path.split("/")[2];
    const user = USERS.find((u) => u.id === id);
    if (!user) return json(res, { message: "Not found" }, 404);
    const { password: _, ...safe } = user;
    return json(res, safe);
  }

  if (path.match(/^\/employees\/[^/]+\/analytics$/) && method === "GET") {
    const empId = path.split("/")[2];
    // Different stats per employee for realistic bar graphs
    const empProfiles = {
      "u-owner": { total: 0,  inbound: 0,  outbound: 0,  avg: 0,   pattern: [0,0,0,0,0,0,0] },
      "u-emp-1": { total: 47, inbound: 28, outbound: 19, avg: 187, pattern: [[4,2],[6,3],[3,4],[7,2],[5,3],[1,1],[2,4]] },
      "u-emp-2": { total: 31, inbound: 12, outbound: 19, avg: 214, pattern: [[2,4],[3,5],[1,3],[4,4],[2,5],[0,2],[0,1]] },
      "u-emp-3": { total: 22, inbound: 14, outbound: 8,  avg: 156, pattern: [[3,1],[2,2],[4,1],[3,2],[2,1],[0,1],[0,0]] },
    };
    const prof = empProfiles[empId] || empProfiles["u-emp-1"];
    const daily = Array.isArray(prof.pattern[0])
      ? ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((day, i) => ({
          day, inbound: prof.pattern[i][0], outbound: prof.pattern[i][1]
        }))
      : ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(day => ({ day, inbound: 0, outbound: 0 }));
    return json(res, {
      total_calls: prof.total,
      inbound: prof.inbound,
      outbound: prof.outbound,
      avg_duration_secs: prof.avg,
      daily_breakdown: daily,
      csat_score: 75 + (empId.charCodeAt(empId.length - 1) % 20),
    });
  }

  if (path.match(/^\/employees\/[^/]+$/) && method === "PATCH") {
    const id   = path.split("/")[2];
    const body = await parseBody(req);
    const idx  = USERS.findIndex((u) => u.id === id);
    if (idx === -1) return json(res, { message: "Not found" }, 404);
    Object.assign(USERS[idx], body);
    const { password: _, ...safe } = USERS[idx];
    return json(res, safe);
  }

  if (path === "/employees" && method === "POST") {
    const body = await parseBody(req);
    const newUser = {
      id:          `u-${Date.now()}`,
      name:        body.name,
      email:       body.email,
      password:    body.password ?? "changeme",
      phone:       body.phone ?? null,
      role:        body.role ?? "employee",
      color_index: body.color_index ?? 0,
      status:      "active",
    };
    USERS.push(newUser);
    const { password: _, ...safe } = newUser;
    return json(res, safe);
  }

  // ── Calls ─────────────────────────────────────────────────────────────────

  if (path === "/calls" && method === "GET") {
    const isMisc   = url.searchParams.get("is_misc");
    const empId    = url.searchParams.get("employee_id");
    const dir      = url.searchParams.get("direction");
    const search   = url.searchParams.get("search")?.toLowerCase() ?? "";
    const lineNum  = url.searchParams.get("line_number");
    const icCode   = url.searchParams.get("intercom_code");
    const dateFrom = url.searchParams.get("date_from");
    const dateTo   = url.searchParams.get("date_to");
    const limit    = parseInt(url.searchParams.get("limit") ?? "25");
    const offset   = parseInt(url.searchParams.get("offset") ?? "0");

    let filtered = ALL_CALLS;
    if (isMisc === "true")  filtered = filtered.filter((c) => c.is_misc);
    if (isMisc === "false") filtered = filtered.filter((c) => !c.is_misc);
    if (empId)   filtered = filtered.filter((c) => c.employee_id === empId);
    if (dir)     filtered = filtered.filter((c) => c.call_direction === dir);
    if (lineNum) filtered = filtered.filter((c) => c.line_number === lineNum);
    if (icCode)  filtered = filtered.filter((c) => c.intercom_code === icCode);
    if (dateFrom) {
      const from = new Date(dateFrom).setHours(0, 0, 0, 0);
      filtered = filtered.filter((c) => new Date(c.called_at).getTime() >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo).setHours(23, 59, 59, 999);
      filtered = filtered.filter((c) => new Date(c.called_at).getTime() <= to);
    }
    if (search) filtered = filtered.filter((c) =>
      (c.student_name ?? "").toLowerCase().includes(search) ||
      c.caller_phone.includes(search)
    );

    const page = filtered.slice(offset, offset + limit);
    return json(res, { data: page, total: filtered.length, limit, offset });
  }

  if (path === "/calls/misc/stats" && method === "GET") {
    const misc = ALL_CALLS.filter((c) => c.is_misc);
    return json(res, {
      total:              misc.length,
      avg_duration_secs:  Math.round(misc.reduce((s, c) => s + c.duration_secs, 0) / Math.max(misc.length, 1)),
      disconnected_count: misc.filter((c) => c.misc_reason === "disconnected").length,
      no_response_count:  misc.filter((c) => c.misc_reason === "no_response").length,
    });
  }

  if (path.match(/^\/calls\/[^/]+$/) && method === "GET") {
    const id   = path.split("/")[2];
    const call = ALL_CALLS.find((c) => c.id === id);
    if (!call) return json(res, { message: "Not found" }, 404);
    return json(res, call);
  }

  // ── Lines ─────────────────────────────────────────────────────────────────

  if (path === "/lines" && method === "GET") {
    return json(res, LINES);
  }

  if (path.match(/^\/lines\/[^/]+$/) && method === "PATCH") {
    const id   = path.split("/")[2];
    const body = await parseBody(req);
    const idx  = LINES.findIndex((l) => l.id === id);
    if (idx === -1) return json(res, { message: "Not found" }, 404);
    if ("employee_id" in body) {
      LINES[idx].employee_id = body.employee_id;
      const emp = USERS.find((u) => u.id === body.employee_id);
      LINES[idx].employee_name = emp?.name ?? null;
      LINES[idx].employee_color_index = emp?.color_index ?? null;
    }
    if ("purpose" in body) LINES[idx].purpose = body.purpose;
    return json(res, LINES[idx]);
  }

  // ── Intercoms ─────────────────────────────────────────────────────────────

  if (path === "/intercoms" && method === "GET") {
    return json(res, INTERCOMS);
  }

  if (path.match(/^\/intercoms\/[^/]+$/) && method === "PATCH") {
    const id   = path.split("/")[2];
    const body = await parseBody(req);
    const idx  = INTERCOMS.findIndex((i) => i.id === id);
    if (idx === -1) return json(res, { message: "Not found" }, 404);
    if ("phone_number" in body) {
      INTERCOMS[idx].phone_number = body.phone_number;
      INTERCOMS[idx].assigned_at  = body.phone_number ? new Date().toISOString() : null;
    }
    return json(res, INTERCOMS[idx]);
  }

  // ── Students ──────────────────────────────────────────────────────────────

  if (path === "/students" && method === "GET") {
    return json(res, STUDENTS);
  }

  if (path === "/students/sync-trigger" && method === "POST") {
    return json(res, { ok: true });
  }

  // ── Analytics ─────────────────────────────────────────────────────────────

  if (path === "/analytics/overview" && method === "GET") {
    return json(res, {
      total_calls: 47,
      inbound: 28,
      outbound: 19,
      avg_duration_secs: 203,
      mom_delta: { total_pct: 12.4, inbound_pct: 8.1, outbound_pct: 18.2, avg_duration_secs: 203 },
      direction_split: { inbound_pct: 59.6, outbound_pct: 40.4 },
      team_split: [
        { employee_id: "u-emp-1", name: "Priya Shah", count: 27, pct: 57.4, color_index: 1 },
        { employee_id: "u-emp-2", name: "Ravi Kumar", count: 20, pct: 42.6, color_index: 2 },
      ],
      weekly_activity: [
        { day_label: "Mon", inbound: 5,  outbound: 3 },
        { day_label: "Tue", inbound: 8,  outbound: 4 },
        { day_label: "Wed", inbound: 6,  outbound: 5 },
        { day_label: "Thu", inbound: 4,  outbound: 2 },
        { day_label: "Fri", inbound: 5,  outbound: 5 },
        { day_label: "Sat", inbound: 0,  outbound: 0 },
        { day_label: "Sun", inbound: 0,  outbound: 0 },
      ],
      csat_score: 78.5,
      resolved_count: 11,
      escalated_count: 3,
      top_line: { line_number: "Line 1", call_count: 19 },
      line_status: [
        { line: "Line 01", employee_name: "Priya Shah", call_count_today: 12 },
        { line: "Line 02", employee_name: "Ravi Kumar", call_count_today:  7 },
        { line: "Line 03", employee_name: "Priya Shah", call_count_today:  5 },
        { line: "Line 04", employee_name: "Ravi Kumar", call_count_today:  5 },
        { line: "Line 05", employee_name: null,          call_count_today:  0 },
        { line: "Line 06", employee_name: null,          call_count_today:  0 },
        { line: "Line 07", employee_name: "Ravi Kumar", call_count_today:  0 },
        { line: "Line 08", employee_name: null,          call_count_today:  0 },
        { line: "Line 09", employee_name: null,          call_count_today:  0 },
        { line: "Line 10", employee_name: null,          call_count_today:  0 },
      ],
      recent_calls: ALL_CALLS.slice(0, 8),
    });
  }

  // 404
  json(res, { message: `No mock route: ${method} ${path}` }, 404);

}).listen(PORT, () => {
  console.log(`\n  CallFlow mock API running at http://localhost:${PORT}/api/v1\n`);
  console.log("  Credentials:");
  console.log("    Owner    → admin@maxmusic.com  / admin123");
  console.log("    Employee → priya@maxmusic.com  / staff123");
  console.log("    Employee → ravi@maxmusic.com   / staff456\n");
});
