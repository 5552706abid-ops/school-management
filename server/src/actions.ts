/* =====================================================================
   STANDALONE ADAPTER HEADER — the only server SDK replacement.
   Everything below this header is the original School Management
   System action logic, unchanged except the two marked login-gate
   patches (load / loginDirectory). The Muse Space SDK provided
   defineAction + ctx.db (SQLite) + ctx.viewer (verified owner);
   here defineAction is a plain typed wrapper, ctx.db is Neon
   Postgres via Drizzle (server/src/db.ts, same records/settings
   model), and ctx.viewer.isOwner means "valid login session cookie"
   (server/src/session.ts, issued by api/actions.ts on login).
   ===================================================================== */
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db, type ServerEnv } from "./db.js";

export type { ServerEnv };
let currentEnv: ServerEnv = {};
import * as schema from "./schema.js";

export type Ctx = {
  viewer: { authenticated: boolean; isOwner: boolean } | null;
  db: <T>() => Db;
  invalidateQueries: () => void;
};

export type ActionDef<Req extends z.ZodTypeAny, Res extends z.ZodTypeAny> = {
  description: string;
  request: Req;
  response: Res;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
};

export type ActionsModule = Record<string, ActionDef<z.ZodTypeAny, z.ZodTypeAny>>;

function defineAction<Req extends z.ZodTypeAny, Res extends z.ZodTypeAny>(
  def: ActionDef<Req, Res>,
): ActionDef<Req, Res> {
  return def;
}

export function makeCtx(authenticated: boolean, env: ServerEnv = {}): Ctx {
  currentEnv = env;
  const databaseUrl = env.DATABASE_URL;
  return {
    viewer: authenticated ? { authenticated: true, isOwner: true } : null,
    db: <T,>() => getDb(databaseUrl),
    invalidateQueries: () => { /* client refetches/polls itself */ },
  };
}
/* ================= end of standalone adapter header ================= */


// STANDALONE ADAPTER: first-login passwords can be set through Vercel
// env vars (INITIAL_ADMIN_PASSWORD, INITIAL_PRINCIPAL_PASSWORD, ...)
// before the first login seeds the office users; the original
// defaults below are only the fallback. Change every password in
// Settings/Users immediately after first login.
const initialPassword = (envName: string, fallback: string) =>
  currentEnv[envName] || (typeof process !== "undefined" ? process.env[envName] : undefined) || fallback;
const defaultUsers = (): Record<string, string> => ({
  Admin: initialPassword("INITIAL_ADMIN_PASSWORD", "admin123"),
  Principal: initialPassword("INITIAL_PRINCIPAL_PASSWORD", "principal123"),
  Teacher: initialPassword("INITIAL_TEACHER_PASSWORD", "teacher123"),
  Accountant: initialPassword("INITIAL_ACCOUNTANT_PASSWORD", "accounts123"),
  Reception: initialPassword("INITIAL_RECEPTION_PASSWORD", "reception123"),
  Coordinator: initialPassword("INITIAL_COORDINATOR_PASSWORD", "coordinator123"),
  "Vice Principal": initialPassword("INITIAL_VICE_PRINCIPAL_PASSWORD", "viceprincipal123"),
});
const DEFAULT_USERS = new Proxy({} as Record<string, string>, {
  get: (_t, prop) => defaultUsers()[prop as string],
  ownKeys: () => Reflect.ownKeys(defaultUsers()),
  getOwnPropertyDescriptor: (_t, prop) => ({ enumerable: true, configurable: true, value: defaultUsers()[prop as string] }),
});
// School records are sensitive: only the verified Space owner may read or
// change them. The Admin/Principal/Teacher/Accountant/Reception login then
// controls which modules are shown in the interface.
function canRead(ctx: Ctx): boolean {
  const v = ctx.viewer;
  return Boolean(v && v.authenticated && v.isOwner);
}
function requireWrite(ctx: Ctx) {
  if (!canRead(ctx)) throw new Error("You do not have permission to change school data.");
}
async function storedUsers(ctx: Ctx): Promise<Record<string, string>> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, "users"));
  try {
    const stored = JSON.parse(rows[0]?.value ?? "{}") as Record<string, string>;
    const merged = { ...DEFAULT_USERS, ...stored };
    // Legacy branch-Coordinator password carries into the single
    // Coordinator login if no Coordinator password was saved yet.
    if (!stored.Coordinator) {
      const legacy = stored["Coordinator Matric Branch"] || stored["Coordinator Junior Branch"] || stored["Coordinator Female Branch"];
      if (legacy) merged.Coordinator = legacy;
    }
    return merged;
  }
  catch { return { ...DEFAULT_USERS }; }
}

/* ---------- Individual teacher accounts ----------
   Every teacher can have their own username + password, set by the
   Principal/Admin in the Add/Edit Teacher form together with their
   in-charge classes. Passwords are stored ONLY as salted, iterated
   SHA-256 hashes in the internal "__teacherCredentials" setting, which
   is never returned to the client (load filters "__" keys), never shown
   in lists/exports and never included in the source ZIP. The teacher
   record itself carries only username, inChargeClasses, loginActive and
   hasLogin. The old shared Teacher role login is disabled unless the
   Admin turns it on in Settings (sharedTeacherLogin). */
const TEACHER_CREDENTIALS_KEY = "__teacherCredentials";
type TeacherCredential = { username: string; salt: string; hash: string; updatedAt: string };

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hashPassword(password: string, salt: string): Promise<string> {
  let value = `${salt}:${password}`;
  const encoder = new TextEncoder();
  for (let i = 0; i < 6000; i++) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(value));
    value = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return value;
}
async function teacherCredentials(ctx: Ctx): Promise<Record<string, TeacherCredential>> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, TEACHER_CREDENTIALS_KEY));
  try {
    const parsed = JSON.parse(rows[0]?.value ?? "{}") as Record<string, TeacherCredential>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch { return {}; }
}
async function saveTeacherCredentials(ctx: Ctx, map: Record<string, TeacherCredential>) {
  const db = ctx.db<typeof schema>();
  const value = JSON.stringify(map);
  const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, TEACHER_CREDENTIALS_KEY));
  if (existing.length) {
    await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, TEACHER_CREDENTIALS_KEY));
  } else {
    await db.insert(schema.settings).values({ key: TEACHER_CREDENTIALS_KEY, value });
  }
}
/* ---------- Office users (Admin / Principal / Accountant / Reception) ----------
   Admin can add office users (name, username, password, role, portion,
   active on/off) from Users in the sidebar; every active office user
   appears as a tile on the login screen and signs in with that role's
   permissions. The four default office users (admin, principal,
   accountant, reception) always exist and are listed there too — they
   can be renamed, deactivated (except the last active Admin) and have
   their password reset, but not deleted. Passwords are stored ONLY as
   salted hashes in the internal "__officeUsers" setting, which is
   never returned to the client (load filters "__" keys); the public
   shape below never carries salt/hash. On first use the defaults are
   seeded from the existing role passwords so current logins keep
   working unchanged. */
const OFFICE_USERS_KEY = "__officeUsers";
/* Roles: Admin (creates/assigns every role), Principal, Vice
   Principal, one Coordinator (both portions, or one portion assigned
   in Users), Accountant and Reception. Each role has a default login
   tile; Admin adds named users with role + portion +
   username/password from Users. Legacy branch-Coordinator users map
   to Coordinator and legacy Head Teacher users are deactivated in
   loadOfficeUsers — no record is deleted. */
const OFFICE_ROLES = [
  "Admin", "Principal", "Vice Principal", "Coordinator",
  "Accountant", "Reception",
];
const LEGACY_COORDINATOR_ROLES = [
  "Coordinator Matric Branch", "Coordinator Junior Branch",
  "Coordinator Female Branch",
];
const OFFICE_ROLE_DEFS: Record<string, { username: string; portion: string }> = {
  Admin: { username: "admin", portion: "" },
  Principal: { username: "principal", portion: "" },
  "Vice Principal": { username: "viceprincipal", portion: "" },
  Coordinator: { username: "coordinator", portion: "" },
  Accountant: { username: "accountant", portion: "" },
  Reception: { username: "reception", portion: "" },
};
type OfficeUser = {
  id: string; name: string; username: string; role: string;
  portion: string;
  active: boolean; isDefault: boolean;
  salt: string; hash: string; updatedAt: string;
};
function publicOfficeUser(u: OfficeUser) {
  return {
    id: u.id, name: u.name, username: u.username, role: u.role,
    portion: u.portion ?? "", active: u.active, isDefault: u.isDefault,
  };
}
async function saveOfficeUsers(ctx: Ctx, users: OfficeUser[]) {
  const db = ctx.db<typeof schema>();
  const value = JSON.stringify(users);
  const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, OFFICE_USERS_KEY));
  if (existing.length) {
    await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, OFFICE_USERS_KEY));
  } else {
    await db.insert(schema.settings).values({ key: OFFICE_USERS_KEY, value });
  }
}
async function loadOfficeUsers(ctx: Ctx): Promise<OfficeUser[]> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, OFFICE_USERS_KEY));
  let users: OfficeUser[] = [];
  try {
    const parsed = JSON.parse(rows[0]?.value ?? "[]") as unknown;
    if (Array.isArray(parsed)) {
      users = parsed.filter((u): u is OfficeUser => Boolean(u)
        && typeof (u as OfficeUser).id === "string"
        && typeof (u as OfficeUser).username === "string"
        && (OFFICE_ROLES.includes((u as OfficeUser).role)
          || LEGACY_COORDINATOR_ROLES.includes((u as OfficeUser).role)
          || (u as OfficeUser).role === "Head Teacher")
        && typeof (u as OfficeUser).hash === "string");
    }
  } catch { users = []; }
  // Seed / restore any missing default office user from the existing
  // role password, so admin/principal/accountant/reception keep
  // working exactly as before.
  // Older stored users have no branch/portion yet — fill the role default.
  // Islamic portion removed: a user assigned to it falls back to the
  // role default (Admin can reassign Boys/Girls in Users).
  // Legacy role migration (no data deleted): branch Coordinators
  // become the single Coordinator — the first default Coordinator
  // keeps the one default tile as @coordinator, extra default
  // branch-Coordinator logins are deactivated; named Coordinator
  // users stay active with their portion. Head Teacher users are
  // deactivated (kept as inactive Admin records) so they cannot
  // sign in and no tile shows.
  let defaultCoordinatorSeen = users.some((u) => u.role === "Coordinator" && u.isDefault);
  users = users.map((u) => {
    if (LEGACY_COORDINATOR_ROLES.includes(u.role)) {
      const portion = u.role === "Coordinator Female Branch" && !u.portion ? "girls" : u.portion;
      if (u.isDefault && !defaultCoordinatorSeen) {
        defaultCoordinatorSeen = true;
        return { ...u, role: "Coordinator", name: u.name === u.role ? "Coordinator" : u.name, username: "coordinator", portion: "", active: u.active };
      }
      if (u.isDefault) return { ...u, role: "Coordinator", portion, active: false, isDefault: false };
      return { ...u, role: "Coordinator", portion };
    }
    if (u.role === "Head Teacher") {
      return { ...u, role: "Admin", active: false, isDefault: false };
    }
    return u;
  });
  users = users.map((u) => ({
    ...u, portion: typeof u.portion === "string"
      && ["boys", "girls", "shared"].includes(u.portion) ? u.portion
      : (OFFICE_ROLE_DEFS[u.role]?.portion ?? ""),
  }));
  const rolePasswords = await storedUsers(ctx);
  let changed = !rows.length
    || JSON.stringify(users) !== JSON.stringify((() => { try { return JSON.parse(rows[0]?.value ?? "[]"); } catch { return []; } })());
  for (const role of OFFICE_ROLES) {
    const def = OFFICE_ROLE_DEFS[role] ?? { username: role.toLowerCase(), portion: "" };
    const username = def.username;
    if (!users.some((u) => u.isDefault && u.username.toLowerCase() === username)) {
      const salt = randomHex(16);
      users.push({
        id: `default-${username}`, name: role, username, role,
        portion: def.portion,
        active: true, isDefault: true, salt,
        hash: await hashPassword(rolePasswords[role] ?? "", salt),
        updatedAt: new Date().toISOString(),
      });
      changed = true;
    }
  }
  if (changed) await saveOfficeUsers(ctx, users);
  const roleOrder = (r: string) => OFFICE_ROLES.indexOf(r);
  return users.sort((a, b) =>
    Number(b.isDefault) - Number(a.isDefault)
    || roleOrder(a.role) - roleOrder(b.role)
    || a.name.localeCompare(b.name));
}
/* Keep the legacy role-password store in sync when a DEFAULT office
   user's password is reset, so every login path agrees. */
async function syncDefaultRolePassword(ctx: Ctx, role: string, password: string) {
  const db = ctx.db<typeof schema>();
  const merged = await storedUsers(ctx);
  merged[role] = password;
  const value = JSON.stringify(merged);
  const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "users"));
  if (existing.length) {
    await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, "users"));
  } else {
    await db.insert(schema.settings).values({ key: "users", value });
  }
}

const USERNAME_RE = /^[A-Za-z0-9._-]{3,40}$/;
function sanitizeInCharge(raw: string | undefined, fallbackPortion: string, legacyClass: string): string[] {
  let entries: string[] = [];
  try {
    const parsed = JSON.parse(raw ?? "[]") as unknown;
    if (Array.isArray(parsed)) entries = parsed.map((x) => String(x));
  } catch { entries = []; }
  const clean = Array.from(new Set(entries.map((e) => {
    const [portion = "", className = "", section = ""] = e.split("|");
    const p = portion.trim().toLowerCase();
    if (!["boys", "girls"].includes(p) || !className.trim()) return "";
    return `${p}|${className.trim()}|${section.trim()}`;
  }).filter(Boolean))).slice(0, 60);
  if (!clean.length && legacyClass.trim()
    && ["boys", "girls"].includes(fallbackPortion.trim().toLowerCase())) {
    return [`${fallbackPortion.trim().toLowerCase()}|${legacyClass.trim()}|`];
  }
  return clean;
}
/* Teaching assignments: JSON entries "portion|Class 5|A|Mathematics"
   (blank section = all sections). Distinct from in-charge classes:
   fees follow in-charge, results follow teaching. */
function sanitizeTeaching(raw: string | undefined): string[] {
  let entries: string[] = [];
  try {
    const parsed = JSON.parse(raw ?? "[]") as unknown;
    if (Array.isArray(parsed)) entries = parsed.map((x) => String(x));
  } catch { entries = []; }
  return Array.from(new Set(entries.map((e) => {
    const [portion = "", className = "", section = "", subject = ""] = e.split("|");
    const p = portion.trim().toLowerCase();
    if (!["boys", "girls"].includes(p) || !className.trim() || !subject.trim()) return "";
    return `${p}|${className.trim()}|${section.trim()}|${subject.trim()}`;
  }).filter(Boolean))).slice(0, 80);
}
function stripSensitive(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    delete parsed.loginPassword;
    delete parsed.password;
    delete parsed.passwordHash;
    delete parsed.salt;
    if (typeof parsed.originalData === "string") parsed.originalData = stripSensitive(parsed.originalData);
    return JSON.stringify(parsed);
  } catch { return raw; }
}

/* ---------- Auto Employee ID ----------
   Every teacher/staff record gets a sequential ID (EMP-001, EMP-002, …)
   generated here on the server — the user never types it. A persisted
   counter guarantees an ID is never reused, even after the employee is
   deleted or all data is wiped. Prefix and starting number come from
   Settings (employeePrefix / employeeStart). */
const COUNTER_KEY = "__employeeCounter";

function parseData(raw: string): Record<string, string> {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) out[k] = v == null ? "" : String(v);
    return out;
  } catch { return {}; }
}
function formatEmployeeId(prefix: string, n: number): string {
  return `${prefix}${String(n).padStart(3, "0")}`;
}
function trailingNumber(id: string): number {
  const m = /(\d+)\s*$/.exec(id);
  return m ? Number(m[1]) || 0 : 0;
}
function employeeConfig(settings: Map<string, string>): { prefix: string; start: number } {
  const prefix = (settings.get("employeePrefix") ?? "").trim().slice(0, 12) || "EMP-";
  const rawStart = Number(settings.get("employeeStart") ?? "1");
  const start = Number.isFinite(rawStart) ? Math.min(999999, Math.max(1, Math.floor(rawStart))) : 1;
  return { prefix, start };
}
async function persistCounter(ctx: Ctx, value: number) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, COUNTER_KEY));
  if (existing.length) {
    await db.update(schema.settings).set({ value: String(value) }).where(eq(schema.settings.key, COUNTER_KEY));
  } else {
    await db.insert(schema.settings).values({ key: COUNTER_KEY, value: String(value) });
  }
}

/**
 * Backfills Employee IDs for teachers that have none (or a duplicate),
 * fills employeeId on payroll rows by matching the staff name, advances
 * the never-reuse counter past every existing ID, and returns an
 * allocator for minting further IDs in the same request.
 */
async function ensureEmployeeIds(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.records).orderBy(asc(schema.records.id));
  const settingRows = await db.select().from(schema.settings);
  const settings = new Map(settingRows.map((s) => [s.key, s.value]));
  const { prefix, start } = employeeConfig(settings);
  const storedCounter = Number(settings.get(COUNTER_KEY) ?? "0") || 0;

  const teachers = rows.filter((r) => r.module === "teachers");
  const used = new Set<string>();
  let maxExisting = 0;
  for (const t of teachers) {
    const id = (parseData(t.data).employeeId ?? "").trim();
    if (id) { used.add(id); maxExisting = Math.max(maxExisting, trailingNumber(id)); }
  }
  let lastUsed = Math.max(storedCounter, maxExisting);
  let nextNum = Math.max(lastUsed + 1, start);
  const allocateId = (): string => {
    let candidate = formatEmployeeId(prefix, nextNum);
    while (used.has(candidate)) { nextNum += 1; candidate = formatEmployeeId(prefix, nextNum); }
    used.add(candidate);
    lastUsed = Math.max(lastUsed, nextNum);
    nextNum += 1;
    return candidate;
  };
  const claimId = (id: string): boolean => {
    if (used.has(id)) return false;
    used.add(id);
    const n = trailingNumber(id);
    lastUsed = Math.max(lastUsed, n);
    nextNum = Math.max(nextNum, n + 1);
    return true;
  };
  const peekNextId = (): string => {
    let n = nextNum;
    let candidate = formatEmployeeId(prefix, n);
    while (used.has(candidate)) { n += 1; candidate = formatEmployeeId(prefix, n); }
    return candidate;
  };

  // Backfill missing / duplicate teacher IDs, in record order.
  const seen = new Set<string>();
  const nameToId = new Map<string, string>();
  for (const t of teachers) {
    const d = parseData(t.data);
    let id = (d.employeeId ?? "").trim();
    if (!id || seen.has(id)) {
      id = allocateId();
      d.employeeId = id;
      t.data = JSON.stringify(d);
      await db.update(schema.records).set({ data: t.data }).where(eq(schema.records.id, t.id));
    }
    seen.add(id);
    const name = (d.name ?? "").trim();
    if (name && !nameToId.has(name)) nameToId.set(name, id);
  }

  // Payroll rows inherit the ID of the matching teacher/staff member
  // (falling back to an earlier payroll row for the same person).
  const payroll = rows.filter((r) => r.module === "payroll");
  for (const p of payroll) {
    const d = parseData(p.data);
    const name = (d.teacherName ?? "").trim();
    if (name && (d.employeeId ?? "").trim() && !nameToId.has(name)) {
      nameToId.set(name, (d.employeeId ?? "").trim());
    }
  }
  for (const p of payroll) {
    const d = parseData(p.data);
    const name = (d.teacherName ?? "").trim();
    const match = name ? nameToId.get(name) : undefined;
    if (match && (d.employeeId ?? "").trim() !== match) {
      d.employeeId = match;
      p.data = JSON.stringify(d);
      await db.update(schema.records).set({ data: p.data }).where(eq(schema.records.id, p.id));
    }
  }

  if (lastUsed > storedCounter) await persistCounter(ctx, lastUsed);
  return {
    rows, settingRows, nameToId, allocateId, claimId,
    peekNextId, lastUsed: () => lastUsed, storedCounter,
  };
}
async function flushCounter(ctx: Ctx, state: Awaited<ReturnType<typeof ensureEmployeeIds>>) {
  if (state.lastUsed() > state.storedCounter) await persistCounter(ctx, state.lastUsed());
}


/* ---------- Activity / audit log + recycle bin ----------
   Audit entries live as records in the hidden "_audit" module and deleted
   records are moved to "_trash" (with their original module + data wrapped)
   so any delete can be undone/restored. Neither shows up as a school module. */
async function logAudit(ctx: Ctx, action: string, module: string, detail: string) {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, "auditLogEnabled"));
    if (rows[0]?.value === "off") return;
    await db.insert(schema.records).values({
      module: "_audit",
      data: JSON.stringify({ action, module, detail: detail.slice(0, 300), at: new Date().toISOString() }),
    });
    // Keep the log bounded: prune oldest beyond 500 entries.
    const all = await db.select().from(schema.records).where(eq(schema.records.module, "_audit")).orderBy(asc(schema.records.id));
    for (const old of all.slice(0, Math.max(0, all.length - 500))) {
      await db.delete(schema.records).where(eq(schema.records.id, old.id));
    }
  } catch { /* audit must never break the real operation */ }
}
function recordLabel(data: string): string {
  const d = parseData(data);
  return d.name || d.studentName || d.teacherName || d.title || d.bookTitle || d.routeName || d.subject || d.parentName || "";
}

/* ---------- Teacher <-> Admin/Principal link (notifications) ----------
   Every teacher account is linked with Admin & Principal inside the
   system. When Admin/Principal saves a timetable period, changes a
   teacher's classes/account, or sends a message, a notification record
   is created for that teacher; when a teacher sends a message/request
   or acknowledges an instruction, the office (Admin/Principal) gets
   one. Notifications are in-app only — nothing is sent outside. */
type NotificationInput = {
  audience: "teacher" | "office"; teacherId: string; teacherName: string;
  employeeId: string; portion: string; kind: string; title: string;
  body: string; relatedId: string; threadId: string;
};
async function insertNotifications(ctx: Ctx, items: NotificationInput[]) {
  if (!items.length) return;
  const db = ctx.db<typeof schema>();
  const now = new Date().toISOString();
  const rows = items.map((n) => ({
    module: "notifications",
    data: JSON.stringify({ ...n, status: "Unread", createdAt: now, readAt: "" }),
  }));
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    if (chunk.length) await db.insert(schema.records).values(chunk);
  }
}
function portionLabelServer(v: string | undefined): string {
  const p = (v ?? "").trim().toLowerCase();
  // Old Islamic-portion records read as Unassigned, never deleted.
  return p === "boys" ? "Boys Portion" : p === "girls" ? "Girls Portion"
    : p === "shared" ? "Shared (All Portions)" : "Unassigned";
}
function periodSummaryServer(d: Record<string, string>): string {
  const cls = `${d.className ?? ""}${d.section ? `-${d.section}` : ""}`.trim();
  return [
    d.day ? `${d.day} Period ${d.period || "?"}` : "",
    cls, d.subject ?? "",
    d.startTime ? `${d.startTime}${d.endTime ? `-${d.endTime}` : ""}` : "",
    d.room ? `Room ${d.room}` : "",
    portionLabelServer(d.portion),
  ].filter(Boolean).join(" • ");
}
type TeacherRow = { id: number; data: string };
function findTeacher(rows: TeacherRow[], id: string, name: string, username = ""): TeacherRow | undefined {
  if (id) {
    const byId = rows.find((r) => String(r.id) === id.trim());
    if (byId) return byId;
  }
  if (username) {
    const byUser = rows.find((r) => (parseData(r.data).username ?? "").trim().toLowerCase() === username.trim().toLowerCase());
    if (byUser) return byUser;
  }
  if (name) {
    return rows.find((r) => (parseData(r.data).name ?? "").trim() === name.trim());
  }
  return undefined;
}
function teacherNotification(
  teacher: TeacherRow | undefined, fallbackName: string, fallbackPortion: string,
  kind: string, title: string, body: string, relatedId = "", threadId = "",
): NotificationInput {
  const d = teacher ? parseData(teacher.data) : {};
  return {
    audience: "teacher",
    teacherId: teacher ? String(teacher.id) : "",
    teacherName: d.name || fallbackName,
    employeeId: d.employeeId ?? "",
    portion: d.portion || fallbackPortion,
    kind, title, body, relatedId, threadId,
  };
}
function officeNotification(
  teacherName: string, employeeId: string, portion: string,
  kind: string, title: string, body: string, relatedId = "", threadId = "",
): NotificationInput {
  return {
    audience: "office", teacherId: "", teacherName, employeeId, portion,
    kind, title, body, relatedId, threadId,
  };
}
async function teacherRows(ctx: Ctx): Promise<TeacherRow[]> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.records).where(eq(schema.records.module, "teachers"));
  return rows.map((r) => ({ id: r.id, data: r.data }));
}
/* Notify the affected teacher(s) about a timetable create/update/delete.
   Reassigning a period notifies BOTH the old and the new teacher. */
async function notifyTimetableChange(
  ctx: Ctx, before: Record<string, string> | null,
  after: Record<string, string> | null, recordId: number,
) {
  const rows = await teacherRows(ctx);
  const notes: NotificationInput[] = [];
  const oldTeacher = before ? findTeacher(rows, before.teacherId ?? "", before.teacher ?? "") : undefined;
  const newTeacher = after ? findTeacher(rows, after.teacherId ?? "", after.teacher ?? "") : undefined;
  const sameTeacher = before && after
    && ((before.teacherId && before.teacherId === after.teacherId)
      || (before.teacher ?? "").trim() === (after.teacher ?? "").trim());
  if (before && after && sameTeacher) {
    const keys = ["portion", "className", "section", "day", "period", "subject", "startTime", "endTime", "room"];
    if (keys.some((k) => (before[k] ?? "") !== (after[k] ?? ""))) {
      notes.push(teacherNotification(newTeacher, after.teacher ?? "", after.portion ?? "",
        "timetable", "Timetable updated",
        `Admin/Principal updated your period: ${periodSummaryServer(after)} (was: ${periodSummaryServer(before)}).`,
        String(recordId)));
    }
  } else {
    if (before && (before.teacher ?? "").trim()) {
      notes.push(teacherNotification(oldTeacher, before.teacher ?? "", before.portion ?? "",
        "timetable", "Timetable period removed",
        `Admin/Principal removed this period from your timetable: ${periodSummaryServer(before)}.`,
        String(recordId)));
    }
    if (after && (after.teacher ?? "").trim()) {
      notes.push(teacherNotification(newTeacher, after.teacher ?? "", after.portion ?? "",
        "timetable", "New timetable period assigned",
        `Admin/Principal assigned you a new period: ${periodSummaryServer(after)}. It is now in Today's Periods and My Timetable.`,
        String(recordId)));
    }
  }
  await insertNotifications(ctx, notes);
}
function assignmentLabelServer(entry: string, teaching: boolean): string {
  const [portion = "", className = "", section = "", subject = ""] = entry.split("|");
  return `${className}${section ? `-${section}` : ""}${teaching && subject ? ` ${subject}` : ""} (${portionLabelServer(portion)})`;
}
/* Notify a teacher when Admin/Principal creates/changes their account:
   in-charge classes, teaching classes, username, password reset or
   login on/off. The password value itself is never included. */
async function notifyTeacherAccountChange(
  ctx: Ctx, teacherId: number, before: Record<string, string> | null,
  after: Record<string, string>, passwordChanged: boolean,
) {
  const rows = await teacherRows(ctx);
  const teacher = rows.find((r) => r.id === teacherId);
  if (!before) {
    await insertNotifications(ctx, [teacherNotification(teacher, after.name ?? "", after.portion ?? "",
      "account", "Your teacher account is linked with Admin & Principal",
      "Admin/Principal created your account. Your in-charge classes, teaching classes, timetable periods and messages from Admin/Principal will appear here automatically.",
      String(teacherId))]);
    return;
  }
  const changes: string[] = [];
  if ((before.inChargeClasses ?? "") !== (after.inChargeClasses ?? "")) {
    let entries: string[] = [];
    try { entries = JSON.parse(after.inChargeClasses ?? "[]") as string[]; } catch { entries = []; }
    changes.push(entries.length
      ? `In-charge class(es): ${entries.map((e) => assignmentLabelServer(e, false)).join(", ")}`
      : "In-charge classes removed");
  }
  if ((before.teachingAssignments ?? "") !== (after.teachingAssignments ?? "")) {
    let entries: string[] = [];
    try { entries = JSON.parse(after.teachingAssignments ?? "[]") as string[]; } catch { entries = []; }
    changes.push(entries.length
      ? `Teaching class(es): ${entries.map((e) => assignmentLabelServer(e, true)).join(", ")}`
      : "Teaching classes removed");
  }
  if ((before.username ?? "") !== (after.username ?? "")) {
    changes.push(`Login username: ${after.username || "(removed)"}`);
  }
  if (passwordChanged) changes.push("Login password was reset by Admin/Principal");
  if ((before.loginActive ?? "") !== (after.loginActive ?? "")) {
    changes.push(after.loginActive === "Yes" ? "Login activated" : "Login disabled");
  }
  if ((before.portion ?? "") !== (after.portion ?? "")) {
    changes.push(`Portion: ${portionLabelServer(after.portion)}`);
  }
  if ((before.name ?? "") !== (after.name ?? "")) changes.push(`Name updated to ${after.name ?? ""}`);
  if (!changes.length) return;
  await insertNotifications(ctx, [teacherNotification(teacher, after.name ?? "", after.portion ?? "",
    "account", "Your account was updated by Admin/Principal",
    changes.join(" • "), String(teacherId))]);
}
/* Notify the recipient of a new message/request/reply. */
async function notifyMessage(ctx: Ctx, d: Record<string, string>, recordId: number) {
  const rows = await teacherRows(ctx);
  const teacher = findTeacher(rows, d.teacherId ?? "", d.teacherName ?? "", d.username ?? "");
  const category = d.category || "Message";
  if (d.direction === "teacher-to-office") {
    await insertNotifications(ctx, [officeNotification(
      d.teacherName ?? "", d.employeeId ?? "", d.portion ?? "", "message",
      `${category} from ${d.teacherName || "a teacher"}`,
      d.title || d.body || "", String(recordId), d.threadId ?? "")]);
  } else {
    await insertNotifications(ctx, [teacherNotification(teacher, d.teacherName ?? "", d.portion ?? "",
      "message", `${category} from ${d.fromRole || "Admin/Principal"}`,
      d.title || d.body || "", String(recordId), d.threadId ?? "")]);
  }
}
function auditDetail(module: string, data: string): string {
  const d = parseData(data);
  const actor = (d.updatedBy ?? "").trim();
  let base = recordLabel(data);
  if (module === "timetable") base = `${d.teacher ?? ""} — ${periodSummaryServer(d)}`;
  if (module === "staffAttendance") {
    base = `${d.teacherName ?? ""} ${d.date ?? ""} ${d.status ?? ""}${d.checkIn ? ` in ${d.checkIn}` : ""}${d.checkOut ? ` out ${d.checkOut}` : ""}${d.source ? ` (${d.source})` : ""}`;
  }
  if (module === "messages") {
    base = d.direction === "teacher-to-office"
      ? `${d.teacherName ?? ""} to Admin/Principal: ${d.title ?? ""}`
      : `${d.fromRole || "Admin/Principal"} to ${d.teacherName ?? ""}: ${d.title ?? ""}`;
  }
  return actor ? `${base} (by ${actor})` : base;
}

const recordOut = z.object({ id: z.number(), module: z.string(), data: z.string() });

/* ---------- One unified login for everyone ----------
   There is a single Username + Password login (like Admin's) for the
   whole school. Office usernames open that role's dashboard; a
   teacher's own username (created in Add/Edit Teacher together with
   their in-charge class, e.g. Class 7) opens that teacher's own
   dashboard scoped to their classes. The system detects who signed
   in from the username — there is no separate teacher login form. */
const OFFICE_USERNAMES: Record<string, string> = Object.fromEntries(
  Object.entries(OFFICE_ROLE_DEFS).map(([role, def]) => [def.username, role]),
);
// Usernames a teacher account may not take (they belong to the office
// roles / the shared fallback in the same single login).
const RESERVED_USERNAMES = new Set([...Object.keys(OFFICE_USERNAMES), "teacher"]);

type TeacherAuth = {
  ok: boolean; error: string; teacherId: number; name: string;
  employeeId: string; username: string; portion: string;
  inChargeClasses: string; teachingAssignments: string;
};
async function authenticateTeacher(
  ctx: Ctx, username: string, password: string,
): Promise<TeacherAuth> {
  const fail = (error: string): TeacherAuth => ({
    ok: false, error, teacherId: 0, name: "", employeeId: "",
    username: "", portion: "", inChargeClasses: "[]", teachingAssignments: "[]",
  });
  const credentials = await teacherCredentials(ctx);
  const entry = Object.entries(credentials)
    .find(([, c]) => c.username.toLowerCase() === username.trim().toLowerCase());
  if (!entry) return fail("invalid");
  const [idKey, cred] = entry;
  const teacherId = Number(idKey);
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.records).where(eq(schema.records.id, teacherId));
  const row = rows[0];
  if (!row || row.module !== "teachers") return fail("invalid");
  const d = parseData(row.data);
  const hash = await hashPassword(password, cred.salt);
  if (hash !== cred.hash) return fail("invalid");
  if ((d.loginActive ?? "Yes") === "No" || d.status === "Left") return fail("disabled");
  const inCharge = sanitizeInCharge(d.inChargeClasses, d.portion ?? "", d.classTeacherOf ?? "");
  await logAudit(ctx, "login", "auth", `Teacher ${d.name ?? cred.username} (${cred.username}) signed in`);
  return {
    ok: true, error: "", teacherId,
    name: d.name ?? "", employeeId: d.employeeId ?? "",
    username: cred.username, portion: d.portion ?? "",
    inChargeClasses: JSON.stringify(inCharge),
    teachingAssignments: JSON.stringify(sanitizeTeaching(d.teachingAssignments)),
  };
}

export const Actions = {
  load: defineAction({
    description: "Loads all school records and settings, backfilling auto Employee IDs where missing.",
    request: z.object({}),
    response: z.object({
      records: z.array(recordOut),
      settings: z.array(z.object({ key: z.string(), value: z.string() })),
      nextEmployeeId: z.string(),
    }),
    async handler(ctx) {
      // STANDALONE ADAPTER PATCH: before login, return only the
      // branding settings the original login screen shows (school
      // name/tagline/session/theme/logo/portion names) — never any
      // school records. After login the full load below is unchanged.
      if (!canRead(ctx)) {
        const brandingKeys = new Set([
          "schoolName", "tagline", "session", "theme", "themeName", "customThemes",
          "darkMode", "schoolLogo", "logoBoys", "logoGirls",
          "portionBoysName", "portionGirlsName",
          "portionBoysEnabled", "portionGirlsEnabled", "defaultPortion",
        ]);
        const db = ctx.db<typeof schema>();
        const rows = await db.select().from(schema.settings);
        return {
          records: [],
          settings: rows.filter((r) => brandingKeys.has(r.key))
            .map((r) => ({ key: r.key, value: r.value })),
          nextEmployeeId: "",
        };
      }
      const state = await ensureEmployeeIds(ctx);
      return {
        records: state.rows.map((r) => ({ id: r.id, module: r.module, data: stripSensitive(r.data) })),
        settings: state.settingRows
          .filter((s) => s.key !== "users" && !s.key.startsWith("__"))
          .map((s) => ({ key: s.key, value: s.value })),
        nextEmployeeId: state.peekNextId(),
      };
    },
  }),
  login: defineAction({
    description: "Checks a school login role password on the server without exposing stored passwords.",
    request: z.object({ role: z.string().trim().min(1).max(30), password: z.string().max(100) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      // Legacy role check kept for compatibility; the login screen uses
      // the single unifiedLogin below for everyone. The shared Teacher
      // role login works only if Admin enabled it.
      if (args.role === "Teacher") {
        const db = ctx.db<typeof schema>();
        const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, "sharedTeacherLogin"));
        if (rows[0]?.value !== "on") return { ok: false };
        const users = await storedUsers(ctx);
        const ok = users.Teacher !== undefined && users.Teacher === args.password;
        if (ok) await logAudit(ctx, "login", "auth", "Teacher (shared) signed in");
        return { ok };
      }
      // Office roles check the default office user (active + hashed
      // password), so deactivating/resetting it in Users takes effect
      // on every login path.
      if (OFFICE_ROLES.includes(args.role)) {
        const officeUsers = await loadOfficeUsers(ctx);
        const user = officeUsers.find((u) => u.isDefault && u.role === args.role);
        const ok = Boolean(user && user.active
          && (await hashPassword(args.password, user.salt)) === user.hash);
        if (ok) await logAudit(ctx, "login", "auth", `${args.role} signed in`);
        return { ok };
      }
      return { ok: false };
    },
  }),
  teacherLogin: defineAction({
    description: "Signs in one teacher with their own username and password and returns their identity and in-charge classes.",
    request: z.object({ username: z.string().trim().min(1).max(60), password: z.string().max(100) }),
    response: z.object({
      ok: z.boolean(), error: z.string(), teacherId: z.number(), name: z.string(),
      employeeId: z.string(), username: z.string(), portion: z.string(), inChargeClasses: z.string(),
      teachingAssignments: z.string(),
    }),
    async handler(ctx, args) {
      return authenticateTeacher(ctx, args.username, args.password);
    },
  }),
  unifiedLogin: defineAction({
    description: "The single login for everyone: an office user's username (the default admin/principal/accountant/reception or any extra office user Admin added) opens that role's dashboard, and a teacher's own username opens that teacher's dashboard scoped to their in-charge and teaching classes.",
    request: z.object({ username: z.string().trim().min(1).max(60), password: z.string().max(100) }),
    response: z.object({
      ok: z.boolean(), error: z.string(), kind: z.string(), role: z.string(),
      teacherId: z.number(), name: z.string(), employeeId: z.string(),
      username: z.string(), portion: z.string(), inChargeClasses: z.string(),
      teachingAssignments: z.string(),
    }),
    async handler(ctx, args) {
      const fail = (error: string) => ({
        ok: false, error, kind: "", role: "", teacherId: 0, name: "",
        employeeId: "", username: "", portion: "",
        inChargeClasses: "[]", teachingAssignments: "[]",
      });
      const uname = args.username.trim().toLowerCase();
      const users = await storedUsers(ctx);
      // 1) An office user's username (default admin/principal/
      // accountant/reception, or an extra user Admin added in Users)
      // -> that role's dashboard with that role's permissions.
      const officeUsers = await loadOfficeUsers(ctx);
      const officeUser = officeUsers.find((u) => u.username.toLowerCase() === uname);
      if (officeUser) {
        if ((await hashPassword(args.password, officeUser.salt)) !== officeUser.hash) {
          return fail("invalid");
        }
        if (!officeUser.active) return fail("disabled");
        await logAudit(ctx, "login", "auth", `${officeUser.name} (${officeUser.role}) signed in`);
        return {
          ok: true, error: "", kind: "office", role: officeUser.role,
          teacherId: 0, name: officeUser.name, employeeId: "",
          username: officeUser.username, portion: officeUser.portion ?? "",
          inChargeClasses: "[]", teachingAssignments: "[]",
        };
      }
      // 2) A teacher's own username (e.g. muhammad, created when the
      // teacher was added with their in-charge class) -> that
      // teacher's own dashboard, scoped to their classes.
      const teacher = await authenticateTeacher(ctx, args.username, args.password);
      if (teacher.ok) {
        return { ...teacher, kind: "teacher", role: "Teacher" };
      }
      if (teacher.error === "disabled") return fail("disabled");
      // 3) Shared teacher fallback (only if Admin enabled it in
      // Settings): username "teacher" in this same single login.
      if (uname === "teacher") {
        const db = ctx.db<typeof schema>();
        const rows = await db.select().from(schema.settings)
          .where(eq(schema.settings.key, "sharedTeacherLogin"));
        if (rows[0]?.value === "on" && users.Teacher !== undefined
          && users.Teacher === args.password) {
          await logAudit(ctx, "login", "auth", "Teacher (shared) signed in");
          return {
            ok: true, error: "", kind: "office", role: "Teacher",
            teacherId: 0, name: "Teacher", employeeId: "",
            username: uname, portion: "",
            inChargeClasses: "[]", teachingAssignments: "[]",
          };
        }
      }
      return fail("invalid");
    },
  }),
  loginDirectory: defineAction({
    description: "Lists the user tiles for the login screen: active office users (Admin, Principal, Vice Principal, Coordinator, Accountant, Reception and any extra office users) and every teacher with an active login, with their portion and in-charge classes (e.g. Class 7 In-charge).",
    request: z.object({}),
    response: z.object({
      office: z.array(z.object({
        id: z.string(), name: z.string(), username: z.string(),
        role: z.string(), portion: z.string(), active: z.boolean(), isDefault: z.boolean(),
      })),
      teachers: z.array(z.object({
        id: z.number(), name: z.string(), username: z.string(),
        portion: z.string(), employeeId: z.string(), subject: z.string(),
        inChargeClasses: z.string(), teachingAssignments: z.string(),
      })),
    }),
    async handler(ctx) {
      // STANDALONE ADAPTER PATCH: the login screen is the original
      // "Who is signing in?" tile screen — all 6 office tiles plus
      // teacher tiles with in-charge classes — so the directory is
      // returned before login exactly as the owner saw it. It carries
      // names/usernames/classes only, never passwords or records.
      const office = (await loadOfficeUsers(ctx))
        .filter((u) => u.active)
        .map(publicOfficeUser);
      const credentials = await teacherCredentials(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.records)
        .where(eq(schema.records.module, "teachers"));
      const teachers = rows.flatMap((row) => {
        const d = parseData(row.data);
        const username = (d.username ?? "").trim();
        const cred = credentials[String(row.id)];
        // A tile exists only while the login really works: username +
        // stored credential + Login Active + still working here.
        // Adding a teacher creates the tile; disabling the login,
        // marking Left or deleting the teacher removes it; editing
        // the in-charge class updates its label.
        if (!username || !cred || cred.username.toLowerCase() !== username.toLowerCase()
          || d.loginActive === "No" || d.status === "Left") return [];
        return [{
          id: row.id, name: d.name ?? username, username,
          portion: d.portion ?? "", employeeId: d.employeeId ?? "",
          subject: d.subject ?? "",
          inChargeClasses: JSON.stringify(
            sanitizeInCharge(d.inChargeClasses, d.portion ?? "", d.classTeacherOf ?? "")),
          teachingAssignments: JSON.stringify(sanitizeTeaching(d.teachingAssignments)),
        }];
      }).sort((a, b) => a.name.localeCompare(b.name));
      return { office, teachers };
    },
  }),
  listOfficeUsers: defineAction({
    description: "Lists all office users (default role users plus extra users Admin added) for the Users management screen; passwords are never included.",
    request: z.object({}),
    response: z.object({
      users: z.array(z.object({
        id: z.string(), name: z.string(), username: z.string(),
        role: z.string(), portion: z.string(), active: z.boolean(), isDefault: z.boolean(),
      })),
    }),
    async handler(ctx) {
      requireWrite(ctx);
      return { users: (await loadOfficeUsers(ctx)).map(publicOfficeUser) };
    },
  }),
  saveOfficeUser: defineAction({
    description: "Adds or edits an office user (name, username, role, portion, active on/off, password reset) — Admin creates and assigns all roles; active office users appear automatically as tiles on the login screen.",
    request: z.object({
      id: z.string().trim().max(80).nullable(),
      name: z.string().trim().min(1).max(80),
      username: z.string().trim().min(3).max(40),
      role: z.enum([
        "Admin", "Principal", "Vice Principal", "Coordinator",
        "Accountant", "Reception",
      ]),
      portion: z.enum(["", "boys", "girls", "shared"]).default(""),
      active: z.boolean(),
      password: z.string().max(100),
    }),
    response: z.object({ id: z.string() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      const username = args.username.trim();
      if (!USERNAME_RE.test(username)) {
        throw new Error("Username must be 3-40 characters: letters, numbers, dot, dash or underscore.");
      }
      if (username.toLowerCase() === "teacher") {
        throw new Error("Username \"teacher\" is reserved for the shared teacher login. Choose a different username.");
      }
      if (args.password && args.password.length < 6) {
        throw new Error("Password must be at least 6 characters.");
      }
      const users = await loadOfficeUsers(ctx);
      const existing = args.id ? users.find((u) => u.id === args.id) : undefined;
      if (args.id && !existing) throw new Error("That office user no longer exists.");
      if (existing?.isDefault
        && (existing.username.toLowerCase() !== username.toLowerCase()
          || existing.role !== args.role)) {
        throw new Error("A default office user's username and role cannot be changed. You can rename them, reset their password, or turn the login off.");
      }
      if (users.some((u) => u.id !== existing?.id
        && u.username.toLowerCase() === username.toLowerCase())) {
        throw new Error(`Username "${username}" is already taken by another office user.`);
      }
      // Usernames are unique across the whole login screen: an office
      // user may not take a teacher's username either.
      const credentials = await teacherCredentials(ctx);
      const db = ctx.db<typeof schema>();
      const teacherRowsAll = await db.select().from(schema.records)
        .where(eq(schema.records.module, "teachers"));
      const takenByTeacher = Object.values(credentials)
        .some((c) => c.username.toLowerCase() === username.toLowerCase())
        || teacherRowsAll.some((r) =>
          (parseData(r.data).username ?? "").trim().toLowerCase() === username.toLowerCase());
      if (takenByTeacher) {
        throw new Error(`Username "${username}" is already taken by a teacher. Choose a different username.`);
      }
      if (!existing && !args.password) {
        throw new Error("Set a password for the new office user.");
      }
      const now = new Date().toISOString();
      let saved: OfficeUser;
      if (existing) {
        saved = {
          ...existing, name: args.name.trim(), username, role: args.role,
          portion: args.portion, active: args.active, updatedAt: now,
        };
        if (args.password) {
          saved.salt = randomHex(16);
          saved.hash = await hashPassword(args.password, saved.salt);
        }
      } else {
        const salt = randomHex(16);
        saved = {
          id: `office-${randomHex(8)}`, name: args.name.trim(), username,
          role: args.role, portion: args.portion, active: args.active, isDefault: false,
          salt, hash: await hashPassword(args.password, salt), updatedAt: now,
        };
      }
      const next = existing
        ? users.map((u) => (u.id === existing.id ? saved : u))
        : [...users, saved];
      // Never lock the school out: at least one active Admin must stay.
      if (!next.some((u) => u.role === "Admin" && u.active)) {
        throw new Error("At least one active Admin user must remain. Activate another Admin first.");
      }
      await saveOfficeUsers(ctx, next);
      if (saved.isDefault && args.password) {
        await syncDefaultRolePassword(ctx, saved.role, args.password);
      }
      await logAudit(ctx, existing ? "update" : "create", "users",
        `${saved.name} (${saved.role}, @${saved.username}) ${existing ? "updated" : "added"}${args.password && existing ? " — password reset" : ""}${saved.active ? "" : " — login OFF"}`);
      ctx.invalidateQueries();
      return { id: saved.id };
    },
  }),
  deleteOfficeUser: defineAction({
    description: "Deletes an extra office user; the default role users cannot be deleted, only deactivated or password-reset.",
    request: z.object({ id: z.string().trim().min(1).max(80) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      const users = await loadOfficeUsers(ctx);
      const existing = users.find((u) => u.id === args.id);
      if (!existing) return { ok: true };
      if (existing.isDefault) {
        throw new Error("Default office users cannot be deleted. Turn the login off or reset the password instead.");
      }
      const next = users.filter((u) => u.id !== existing.id);
      if (!next.some((u) => u.role === "Admin" && u.active)) {
        throw new Error("At least one active Admin user must remain. Activate another Admin first.");
      }
      await saveOfficeUsers(ctx, next);
      await logAudit(ctx, "delete", "users",
        `${existing.name} (${existing.role}, @${existing.username}) deleted`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  saveRecord: defineAction({
    description: "Creates or updates one record in a school module, auto-generating the Employee ID for new teachers/staff.",
    request: z.object({
      id: z.number().int().positive().nullable(),
      module: z.string().trim().min(1).max(40),
      data: z.string().min(2).max(20000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      // Inventory module removed: no new/edited inventory records.
      if (args.module === "inventory") throw new Error("The Inventory module has been removed.");
      const db = ctx.db<typeof schema>();
      let data = stripSensitive(args.data);
      const rawInput = parseData(args.data);
      const passwordChanged = Boolean(rawInput.loginPassword);
      let beforeData: Record<string, string> | null = null;
      if (args.id) {
        const prev = await db.select().from(schema.records).where(eq(schema.records.id, args.id));
        if (prev[0]) beforeData = parseData(prev[0].data);
      }
      // Link timetable periods and messages to the teacher account by
      // ID (not only by name), so delivery survives a name change.
      if (args.module === "timetable" || args.module === "messages" || args.module === "staffAttendance") {
        const d0 = parseData(data);
        const rows = await teacherRows(ctx);
        const match = findTeacher(rows, d0.teacherId ?? "",
          args.module === "timetable" ? (d0.teacher ?? "") : (d0.teacherName ?? ""),
          d0.username ?? "");
        if (match) {
          const td = parseData(match.data);
          d0.teacherId = String(match.id);
          if (!d0.employeeId) d0.employeeId = td.employeeId ?? "";
          if (args.module === "messages" || args.module === "staffAttendance") {
            if (!d0.teacherName) d0.teacherName = td.name ?? "";
            if (!d0.portion) d0.portion = td.portion ?? "";
          }
          data = JSON.stringify(d0);
        }
        // One attendance record per teacher per day: a teacher cannot
        // mark twice, and office corrections edit the same record.
        if (args.module === "staffAttendance" && !args.id) {
          const existing = await db.select().from(schema.records)
            .where(eq(schema.records.module, "staffAttendance"));
          const dup = existing.some((r) => {
            const rd = parseData(r.data);
            return rd.date === d0.date
              && ((d0.teacherId && rd.teacherId === d0.teacherId)
                || (rd.teacherName ?? "").trim() === (d0.teacherName ?? "").trim());
          });
          if (dup) {
            throw new Error("Attendance is already marked for this teacher today. Admin/Principal can correct the existing record.");
          }
        }
      }
      // Teacher account fields handled after the record write (the
      // password itself is never stored in the record).
      let teacherAccount: { username: string; password: string } | null = null;
      if (args.module === "teachers" || args.module === "payroll") {
        const state = await ensureEmployeeIds(ctx);
        const d = parseData(args.data);
        const existingRow = args.id ? state.rows.find((r) => r.id === args.id) : undefined;
        const existing = existingRow ? parseData(existingRow.data) : null;
        if (args.module === "teachers") {
          // New employee: always mint the next ID (typed value ignored).
          // Existing employee: the ID is immutable once assigned.
          d.employeeId = existing && (existing.employeeId ?? "").trim()
            ? (existing.employeeId ?? "").trim()
            : state.allocateId();
          const password = d.loginPassword ?? "";
          delete d.loginPassword; delete d.password; delete d.passwordHash; delete d.salt;
          const credentials = await teacherCredentials(ctx);
          const ownCredential = args.id ? credentials[String(args.id)] : undefined;
          if (d.username === undefined && existing) d.username = existing.username ?? "";
          d.username = (d.username ?? "").trim();
          if (d.username && !USERNAME_RE.test(d.username)) {
            throw new Error("Login username must be 3-40 characters: letters, numbers, dot, dash or underscore.");
          }
          if (d.username && RESERVED_USERNAMES.has(d.username.toLowerCase())) {
            throw new Error(`Username "${d.username}" is reserved for the office login (admin, principal, viceprincipal, coordinator, accountant, reception). Choose a different username for this teacher.`);
          }
          if (d.username) {
            const takenByRecord = state.rows.some((r) => r.module === "teachers" && r.id !== args.id
              && (parseData(r.data).username ?? "").trim().toLowerCase() === d.username?.toLowerCase());
            const takenByCredential = Object.entries(credentials)
              .some(([id, c]) => Number(id) !== args.id
                && c.username.toLowerCase() === (d.username ?? "").toLowerCase());
            const takenByOffice = (await loadOfficeUsers(ctx))
              .some((u) => u.username.toLowerCase() === (d.username ?? "").toLowerCase());
            if (takenByRecord || takenByCredential || takenByOffice) {
              throw new Error(`Username "${d.username}" is already taken. Choose a different username.`);
            }
          }
          if (password && password.length < 6) {
            throw new Error("Login password must be at least 6 characters.");
          }
          if (d.loginActive === undefined) {
            d.loginActive = existing?.loginActive ?? (d.username ? "Yes" : "No");
          }
          d.loginActive = d.loginActive === "Yes" ? "Yes" : "No";
          if (d.loginActive === "Yes") {
            if (!d.username) throw new Error("Set a login username for this teacher, or turn Login Active off.");
            if (!password && !ownCredential) {
              throw new Error("Set a login password for this teacher, or turn Login Active off.");
            }
          }
          const hadInCharge = d.inChargeClasses !== undefined
            || (existing !== null && existing.inChargeClasses !== undefined);
          if (d.inChargeClasses === undefined && existing) {
            d.inChargeClasses = existing.inChargeClasses ?? "[]";
          }
          const inCharge = sanitizeInCharge(
            d.inChargeClasses, d.portion ?? "",
            hadInCharge ? "" : (d.classTeacherOf ?? ""),
          );
          d.inChargeClasses = JSON.stringify(inCharge);
          d.classTeacherOf = inCharge[0]?.split("|")[1] ?? "";
          if (d.teachingAssignments === undefined && existing) {
            d.teachingAssignments = existing.teachingAssignments ?? "[]";
          }
          d.teachingAssignments = JSON.stringify(sanitizeTeaching(d.teachingAssignments));
          d.hasLogin = password || ownCredential ? "Yes" : "No";
          if (!d.username) { d.loginActive = "No"; d.hasLogin = "No"; }
          teacherAccount = { username: d.username, password };
        } else {
          const name = (d.teacherName ?? "").trim();
          const match = name ? state.nameToId.get(name) : undefined;
          if (match) d.employeeId = match;
          else if (!(existing && (existing.teacherName ?? "").trim() === name)) d.employeeId = "";
          else d.employeeId = (existing.employeeId ?? "").trim();
        }
        await flushCounter(ctx, state);
        data = JSON.stringify(d);
      }
      const persistTeacherAccount = async (teacherId: number) => {
        if (!teacherAccount) return;
        const credentials = await teacherCredentials(ctx);
        if (!teacherAccount.username) {
          if (credentials[String(teacherId)]) {
            delete credentials[String(teacherId)];
            await saveTeacherCredentials(ctx, credentials);
          }
          return;
        }
        if (teacherAccount.password) {
          const salt = randomHex(16);
          credentials[String(teacherId)] = {
            username: teacherAccount.username, salt,
            hash: await hashPassword(teacherAccount.password, salt),
            updatedAt: new Date().toISOString(),
          };
          await saveTeacherCredentials(ctx, credentials);
        } else if (credentials[String(teacherId)]
          && credentials[String(teacherId)]?.username !== teacherAccount.username) {
          const cred = credentials[String(teacherId)];
          if (cred) {
            credentials[String(teacherId)] = { ...cred, username: teacherAccount.username };
            await saveTeacherCredentials(ctx, credentials);
          }
        }
      };
      const afterSave = async (recordId: number, created: boolean) => {
        const after = parseData(data);
        if (args.module === "timetable") {
          await notifyTimetableChange(ctx, created ? null : beforeData, after, recordId);
        } else if (args.module === "teachers") {
          await notifyTeacherAccountChange(ctx, recordId, created ? null : beforeData, after, passwordChanged);
        } else if (args.module === "messages") {
          if (created) await notifyMessage(ctx, after, recordId);
          else if (after.linkedLeaveId && beforeData?.requestStatus === "Pending"
            && (after.requestStatus === "Approved" || after.requestStatus === "Rejected")) {
            // Keep the Leave Applications record in sync with the
            // Admin/Principal inbox decision.
            const leaveRows = await db.select().from(schema.records)
              .where(eq(schema.records.id, Number(after.linkedLeaveId)));
            const leaveRow = leaveRows[0];
            if (leaveRow && leaveRow.module === "leaves") {
              const ld = parseData(leaveRow.data);
              await db.update(schema.records).set({
                data: JSON.stringify({
                  ...ld, status: after.requestStatus,
                  approvedBy: after.decisionBy || "Admin/Principal",
                  updatedBy: after.decisionBy || "Admin/Principal",
                  updatedAt: new Date().toISOString(),
                }),
              }).where(eq(schema.records.id, leaveRow.id));
            }
          }
          if (!created && after.ackAt && !(beforeData?.ackAt)) {
            await insertNotifications(ctx, [officeNotification(
              after.teacherName ?? "", after.employeeId ?? "", after.portion ?? "", "message",
              `${after.teacherName || "A teacher"} acknowledged your ${after.category || "message"}`,
              after.title || "", String(recordId), after.threadId ?? "")]);
          }
        }
      };
      if (args.id) {
        await db.update(schema.records).set({ data, module: args.module }).where(eq(schema.records.id, args.id));
        await persistTeacherAccount(args.id);
        await afterSave(args.id, false);
        await logAudit(ctx, "update", args.module, auditDetail(args.module, data));
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const [row] = await db.insert(schema.records).values({ module: args.module, data }).returning();
      if (!row) throw new Error("Could not save record.");
      await persistTeacherAccount(row.id);
      await afterSave(row.id, true);
      await logAudit(ctx, "create", args.module, auditDetail(args.module, data));
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),
  deleteRecord: defineAction({
    description: "Moves one school record to the recycle bin so it can be restored; deleting a trashed record removes it permanently. Deleted Employee IDs are never reused.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.records).where(eq(schema.records.id, args.id));
      const row = rows[0];
      if (!row) return { ok: true };
      if (row.module === "_trash" || row.module === "_audit") {
        await db.delete(schema.records).where(eq(schema.records.id, args.id));
        // Permanently deleting a teacher also removes their login.
        const credentials = await teacherCredentials(ctx);
        if (credentials[String(args.id)]) {
          delete credentials[String(args.id)];
          await saveTeacherCredentials(ctx, credentials);
        }
        await logAudit(ctx, "permanent-delete", row.module, recordLabel(row.data));
      } else {
        const wrapped = JSON.stringify({
          originalModule: row.module, originalData: row.data,
          label: recordLabel(row.data), deletedAt: new Date().toISOString(),
        });
        await db.update(schema.records).set({ module: "_trash", data: wrapped }).where(eq(schema.records.id, args.id));
        if (row.module === "timetable") {
          await notifyTimetableChange(ctx, parseData(row.data), null, args.id);
        }
        await logAudit(ctx, "delete", row.module, auditDetail(row.module, row.data));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  restoreRecord: defineAction({
    description: "Restores a record from the recycle bin back to its original module.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), module: z.string() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.records).where(eq(schema.records.id, args.id));
      const row = rows[0];
      if (!row || row.module !== "_trash") return { ok: false, module: "" };
      let originalModule = ""; let originalData = "{}";
      try {
        const parsed = JSON.parse(row.data) as { originalModule?: string; originalData?: string };
        originalModule = parsed.originalModule ?? ""; originalData = parsed.originalData ?? "{}";
      } catch { return { ok: false, module: "" }; }
      if (!originalModule || originalModule === "inventory") return { ok: false, module: "" };
      await db.update(schema.records).set({ module: originalModule, data: originalData }).where(eq(schema.records.id, args.id));
      if (originalModule === "timetable") {
        await notifyTimetableChange(ctx, null, parseData(originalData), args.id);
      }
      await logAudit(ctx, "restore", originalModule, auditDetail(originalModule, originalData));
      ctx.invalidateQueries();
      return { ok: true, module: originalModule };
    },
  }),
  bulkInsert: defineAction({
    description: "Inserts many records at once for sample data or import, auto-generating Employee IDs for teachers/staff without one.",
    request: z.object({
      items: z.array(z.object({ module: z.string().trim().min(1).max(40), data: z.string().min(2).max(20000) })).max(2000),
    }),
    response: z.object({ inserted: z.number() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      const db = ctx.db<typeof schema>();
      const state = await ensureEmployeeIds(ctx);
      // Inventory module removed: imported/sample inventory rows are skipped.
      const items = args.items.filter((it) => it.module !== "inventory")
        .map((it) => ({ module: it.module, d: parseData(it.data) }));
      // Teachers first: keep a supplied ID only if it is still unique,
      // otherwise mint the next auto ID. Blank IDs always auto-generate.
      // Login passwords are extracted here and stored only as hashes.
      const credentials = await teacherCredentials(ctx);
      const usedUsernames = new Set<string>([
        ...RESERVED_USERNAMES,
        ...(await loadOfficeUsers(ctx)).map((u) => u.username.toLowerCase()),
        ...state.rows.filter((r) => r.module === "teachers")
          .map((r) => (parseData(r.data).username ?? "").trim().toLowerCase()).filter(Boolean),
        ...Object.values(credentials).map((c) => c.username.toLowerCase()),
      ]);
      const batchNameToId = new Map<string, string>();
      for (const it of items) {
        if (it.module !== "teachers") continue;
        const supplied = (it.d.employeeId ?? "").trim();
        it.d.employeeId = supplied && state.claimId(supplied) ? supplied : state.allocateId();
        const name = (it.d.name ?? "").trim();
        if (name && !batchNameToId.has(name)) batchNameToId.set(name, it.d.employeeId);
        const inCharge = sanitizeInCharge(it.d.inChargeClasses, it.d.portion ?? "",
          it.d.inChargeClasses === undefined ? (it.d.classTeacherOf ?? "") : "");
        it.d.inChargeClasses = JSON.stringify(inCharge);
        it.d.classTeacherOf = inCharge[0]?.split("|")[1] ?? "";
        it.d.teachingAssignments = JSON.stringify(sanitizeTeaching(it.d.teachingAssignments));
        let username = (it.d.username ?? "").trim();
        if (username && !USERNAME_RE.test(username)) username = "";
        if (username && usedUsernames.has(username.toLowerCase())) {
          let n = 2;
          while (usedUsernames.has(`${username}${n}`.toLowerCase())) n += 1;
          username = `${username}${n}`;
        }
        if (username) usedUsernames.add(username.toLowerCase());
        it.d.username = username;
        const password = it.d.loginPassword ?? "";
        delete it.d.loginPassword; delete it.d.password; delete it.d.passwordHash; delete it.d.salt;
        it.d.hasLogin = username && password.length >= 6 ? "Yes" : "No";
        it.d.loginActive = it.d.hasLogin === "Yes" && it.d.loginActive !== "No" ? "Yes" : "No";
        // Keep the plaintext only in memory until the row id exists.
        (it as { loginPassword?: string }).loginPassword =
          it.d.hasLogin === "Yes" ? password : undefined;
      }
      // No other module may carry a password field into storage.
      for (const it of items) {
        if (it.module === "teachers") continue;
        delete it.d.loginPassword; delete it.d.password; delete it.d.passwordHash; delete it.d.salt;
      }
      // Payroll rows in the same batch inherit their employee's ID.
      for (const it of items) {
        if (it.module !== "payroll") continue;
        const name = (it.d.teacherName ?? "").trim();
        const match = batchNameToId.get(name) ?? state.nameToId.get(name);
        if (match) it.d.employeeId = match;
      }
      await flushCounter(ctx, state);
      const rows = items.map((it) => ({ module: it.module, data: JSON.stringify(it.d) }));
      const insertedIds: number[] = [];
      for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100);
        if (chunk.length) {
          const inserted = await db.insert(schema.records).values(chunk).returning();
          inserted.forEach((r) => insertedIds.push(r.id));
        }
      }
      // Create hashed logins for imported/sample teachers with passwords.
      let credentialsChanged = false;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const password = (it as { loginPassword?: string } | undefined)?.loginPassword;
        const teacherId = insertedIds[i];
        if (!it || it.module !== "teachers" || !password || !teacherId || !it.d.username) continue;
        const salt = randomHex(16);
        credentials[String(teacherId)] = {
          username: it.d.username, salt,
          hash: await hashPassword(password, salt),
          updatedAt: new Date().toISOString(),
        };
        credentialsChanged = true;
      }
      if (credentialsChanged) await saveTeacherCredentials(ctx, credentials);
      // Link bulk timetable periods / messages to teacher accounts
      // (including teachers created in this same batch, e.g. sample
      // data), then notify each affected teacher ONCE per batch so a
      // published timetable arrives as one clear notification.
      const allTeacherRows = await teacherRows(ctx);
      const timetableByTeacher = new Map<string, { teacher: TeacherRow | undefined; name: string; portion: string; count: number; sample: Record<string, string> }>();
      const messageNotes: NotificationInput[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const recordId = insertedIds[i];
        if (!it || !recordId) continue;
        if (it.module !== "timetable" && it.module !== "messages" && it.module !== "staffAttendance") continue;
        const match = findTeacher(allTeacherRows, it.d.teacherId ?? "",
          it.module === "timetable" ? (it.d.teacher ?? "") : (it.d.teacherName ?? ""),
          it.d.username ?? "");
        if (match && (it.d.teacherId !== String(match.id) || !it.d.employeeId)) {
          const td = parseData(match.data);
          it.d.teacherId = String(match.id);
          if (!it.d.employeeId) it.d.employeeId = td.employeeId ?? "";
          if (it.module === "messages" || it.module === "staffAttendance") {
            if (!it.d.teacherName) it.d.teacherName = td.name ?? "";
            if (!it.d.portion) it.d.portion = td.portion ?? "";
          }
          await db.update(schema.records)
            .set({ data: JSON.stringify(it.d) })
            .where(eq(schema.records.id, recordId));
        }
        if (it.module === "timetable" && (it.d.teacher ?? "").trim()) {
          const key = it.d.teacherId || (it.d.teacher ?? "");
          const entry = timetableByTeacher.get(key) ?? {
            teacher: match, name: it.d.teacher ?? "", portion: it.d.portion ?? "",
            count: 0, sample: it.d,
          };
          entry.count += 1;
          timetableByTeacher.set(key, entry);
        }
        if (it.module === "messages") {
          const category = it.d.category || "Message";
          if (it.d.direction === "teacher-to-office") {
            messageNotes.push(officeNotification(it.d.teacherName ?? "", it.d.employeeId ?? "",
              it.d.portion ?? "", "message",
              `${category} from ${it.d.teacherName || "a teacher"}`,
              it.d.title || it.d.body || "", String(recordId), it.d.threadId ?? ""));
          } else {
            messageNotes.push(teacherNotification(match, it.d.teacherName ?? "", it.d.portion ?? "",
              "message", `${category} from ${it.d.fromRole || "Admin/Principal"}`,
              it.d.title || it.d.body || "", String(recordId), it.d.threadId ?? ""));
          }
        }
      }
      const bulkNotes: NotificationInput[] = [...messageNotes];
      timetableByTeacher.forEach((entry) => {
        bulkNotes.push(teacherNotification(entry.teacher, entry.name, entry.portion,
          "timetable",
          entry.count === 1 ? "New timetable period assigned" : "Timetable published for you",
          entry.count === 1
            ? `Admin/Principal assigned you a new period: ${periodSummaryServer(entry.sample)}.`
            : `Admin/Principal published ${entry.count} timetable period(s) for you. Open My Timetable to see your full week.`,
          ""));
      });
      await insertNotifications(ctx, bulkNotes);
      await logAudit(ctx, "bulk-insert", "multiple", `${rows.length} records inserted (sample/import)`);
      ctx.invalidateQueries();
      return { inserted: rows.length };
    },
  }),
  saveSettings: defineAction({
    description: "Saves school settings, school logo, formats, users, Employee ID prefix/start and module toggles.",
    request: z.object({
      // Logo data URLs (resized in the browser) need more room than text settings.
      entries: z.array(z.object({ key: z.string().trim().min(1).max(80), value: z.string().max(900000) })).max(200),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      const db = ctx.db<typeof schema>();
      for (const rawEntry of args.entries) {
        let e = rawEntry;
        // Internal keys (e.g. the Employee ID counter) are server-managed.
        if (e.key.startsWith("__") || e.key === "employeeCounter") continue;
        // Removed Islamic portion settings are never stored again.
        if (["portionIslamicName", "portionIslamicEnabled", "logoIslamic"].includes(e.key)) continue;
        if (e.key === "employeePrefix") {
          e = { key: e.key, value: e.value.trim().slice(0, 12) || "EMP-" };
        }
        if (e.key === "employeeStart") {
          const n = Number(e.value);
          e = { key: e.key, value: String(Number.isFinite(n) ? Math.min(999999, Math.max(1, Math.floor(n))) : 1) };
        }
        if (["schoolLogo", "logoBoys", "logoGirls"].includes(e.key)) {
          const v = e.value.trim();
          if (v && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) {
            throw new Error("School logo must be a PNG, JPG or WebP image.");
          }
          if (v.length > 850000) throw new Error("School logo image is too large. Please use a smaller image.");
          e = { key: e.key, value: v };
        }
        if (e.key === "customThemes") {
          // Settings → Create Theme: keep only well-formed themes
          // (id/name + hex colours), max 50, so a created theme
          // persists in server settings and loads on every device,
          // including the pre-login branding load above.
          let themes: unknown[] = [];
          try {
            const raw = JSON.parse(e.value) as unknown;
            if (Array.isArray(raw)) themes = raw;
          } catch { themes = []; }
          const hexRe = /^#[0-9a-fA-F]{6}$/;
          const clean = themes.filter((t) => {
            if (!t || typeof t !== "object") return false;
            const x = t as Record<string, unknown>;
            return typeof x.id === "string" && x.id.length > 0 && x.id.length <= 80
              && typeof x.name === "string" && x.name.trim().length > 0 && x.name.length <= 80
              && ["primary", "accent", "bg", "sidebar", "surface", "text"]
                .every((k) => typeof x[k] === "string" && hexRe.test(x[k] as string));
          }).slice(0, 50).map((t) => {
            const x = t as Record<string, unknown>;
            return {
              id: x.id, name: (x.name as string).trim(),
              primary: x.primary, accent: x.accent, bg: x.bg,
              sidebar: x.sidebar, surface: x.surface, text: x.text,
            };
          });
          e = { key: e.key, value: JSON.stringify(clean) };
        }
        if (e.key === "keyboardShortcuts") {
          // Settings → Keyboard Shortcuts: keep only known shortcut
          // ids with valid, non-reserved, non-duplicated combos, so
          // changed keys persist in server settings after reload/
          // login and on every device. Anything else is dropped and
          // the client falls back to that shortcut's default key.
          const ids = ["search", "print", "dashboard", "students", "teachers",
            "fees", "attendance", "exams", "messages", "help"];
          const reserved = new Set(["ctrl+t", "ctrl+w", "ctrl+n", "ctrl+q",
            "ctrl+shift+t", "ctrl+shift+w", "ctrl+shift+n", "alt+f4"]);
          const keyRe = /^([a-z0-9]|f([1-9]|1[0-2])|[/.,;\-=\[\]])$/;
          let stored: Record<string, unknown> = {};
          try {
            const raw = JSON.parse(e.value) as unknown;
            if (raw && typeof raw === "object" && !Array.isArray(raw)) {
              stored = raw as Record<string, unknown>;
            }
          } catch { stored = {}; }
          const clean: Record<string, string> = {};
          const used = new Set<string>();
          for (const id of ids) {
            const value = stored[id];
            if (typeof value !== "string") continue;
            const parts = value.trim().toLowerCase().split("+")
              .map((x) => x.trim()).filter(Boolean);
            if (!parts.length) continue;
            const key = parts[parts.length - 1] ?? "";
            const mods = parts.slice(0, -1);
            if (!keyRe.test(key)) continue;
            if (mods.some((m) => !["ctrl", "alt", "shift"].includes(m))) continue;
            if (new Set(mods).size !== mods.length) continue;
            const ordered = ["ctrl", "alt", "shift"].filter((m) => mods.includes(m));
            const combo = [...ordered, key].join("+");
            if (!ordered.includes("ctrl") && !ordered.includes("alt")
              && !/^f([1-9]|1[0-2])$/.test(key) && combo !== "shift+/") continue;
            if (reserved.has(combo) || used.has(combo)) continue;
            used.add(combo);
            clean[id] = combo;
          }
          e = { key: e.key, value: JSON.stringify(clean) };
        }
        if (e.key === "sharedTeacherLogin") {
          e = { key: e.key, value: e.value === "on" ? "on" : "off" };
        }
        if (e.key === "teacherFeeCollect" || e.key === "teacherMarksEntry") {
          e = { key: e.key, value: e.value === "on" ? "on" : "off" };
        }
        if (e.key === "timetableConflict") {
          e = { key: e.key, value: e.value === "warn" ? "warn" : "block" };
        }
        if (e.key === "selfAttendance" || e.key === "checkOutRequired") {
          e = { key: e.key, value: e.value === "off" ? "off" : "on" };
        }
        if (e.key === "lateGraceMinutes") {
          const n = Number(e.value);
          e = { key: e.key, value: String(Number.isFinite(n) ? Math.min(120, Math.max(0, Math.floor(n))) : 10) };
        }
        if (e.key === "usersPartial") {
          let partial: Record<string, string> = {};
          try { partial = JSON.parse(e.value) as Record<string, string>; } catch { partial = {}; }
          const merged = await storedUsers(ctx);
          for (const [role, pwd] of Object.entries(partial)) {
            if (pwd && role in DEFAULT_USERS) merged[role] = pwd;
          }
          e = { key: "users", value: JSON.stringify(merged) };
          // Changing a default office password in Settings also resets
          // that default office user's hashed login (same password).
          const officeUsers = await loadOfficeUsers(ctx);
          let officeChanged = false;
          for (const user of officeUsers) {
            const pwd = partial[user.role];
            if (user.isDefault && pwd) {
              user.salt = randomHex(16);
              user.hash = await hashPassword(pwd, user.salt);
              user.updatedAt = new Date().toISOString();
              officeChanged = true;
            }
          }
          if (officeChanged) await saveOfficeUsers(ctx, officeUsers);
        }
        if (e.key === "users" && rawEntry.key === "users") continue;
        const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, e.key));
        if (existing.length) {
          await db.update(schema.settings).set({ value: e.value }).where(eq(schema.settings.key, e.key));
        } else {
          await db.insert(schema.settings).values({ key: e.key, value: e.value });
        }
      }
      await logAudit(ctx, "settings", "settings", `${args.entries.length} setting(s) saved`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  wipeModule: defineAction({
    description: "Deletes all records of one module, or all records when module is all. The Employee ID counter is kept so IDs are never reused.",
    request: z.object({ module: z.string().trim().min(1).max(40) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireWrite(ctx);
      const db = ctx.db<typeof schema>();
      if (args.module === "all") {
        const rows = await db.select().from(schema.records);
        for (const r of rows) {
          if (r.module !== "_audit" && r.module !== "_trash") {
            await db.delete(schema.records).where(eq(schema.records.id, r.id));
          }
        }
      } else {
        let wipedPeriods: Record<string, string>[] = [];
        if (args.module === "timetable") {
          const rows = await db.select().from(schema.records)
            .where(eq(schema.records.module, "timetable"));
          wipedPeriods = rows.map((r) => parseData(r.data));
        }
        await db.delete(schema.records).where(eq(schema.records.module, args.module));
        if (wipedPeriods.length) {
          const rows = await teacherRows(ctx);
          const byTeacher = new Map<string, { teacher: TeacherRow | undefined; name: string; portion: string; count: number }>();
          wipedPeriods.forEach((d) => {
            if (!(d.teacher ?? "").trim()) return;
            const key = d.teacherId || (d.teacher ?? "");
            const entry = byTeacher.get(key) ?? {
              teacher: findTeacher(rows, d.teacherId ?? "", d.teacher ?? ""),
              name: d.teacher ?? "", portion: d.portion ?? "", count: 0,
            };
            entry.count += 1;
            byTeacher.set(key, entry);
          });
          await insertNotifications(ctx, Array.from(byTeacher.values()).map((entry) =>
            teacherNotification(entry.teacher, entry.name, entry.portion, "timetable",
              "Timetable cleared by Admin/Principal",
              `${entry.count} period(s) were removed from your timetable.`, "")));
        }
      }
      if (args.module === "all" || args.module === "teachers") {
        await saveTeacherCredentials(ctx, {});
      }
      await logAudit(ctx, "wipe", args.module, args.module === "all" ? "All school data deleted" : `All ${args.module} records deleted`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
