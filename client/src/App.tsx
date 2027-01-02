import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, FIELDS } from "./sdk-shim"; // STANDALONE ADAPTER: was @hatch/space-sdk/client + fields macro
import {
  LayoutDashboard, GraduationCap, Users, Wallet, CalendarCheck, FileText, Clock,
  BookOpen, Bus, Banknote, BarChart3, Settings, Plus, Search, Pencil, Trash2,
  Printer, Download, X, LogOut, ShieldCheck, TrendingUp, AlertTriangle, CheckCircle2,
  IdCard, Receipt, Award, Database, RefreshCw, Eye, Bell, CalendarDays, Megaphone,
  ClipboardList, UserPlus, BookMarked, Landmark, History, Trash, Moon, Sun,
  Star, Copy, UserRound, ArrowUpCircle, Wallet2, Sparkles, Filter, Flower2, Layers, Code,
  ArrowLeft, UserCheck, UserX, MessageSquare, Send, Link2, BellRing, CheckCheck, KeyRound, Check, ChevronDown, MessageCircle, Menu, MonitorDown, Camera, ImagePlus, Keyboard, Smartphone,
} from "lucide-react";
import { api } from "./api";
import { downloadSourceCode, downloadDesktopSetup, SOURCE_FILE_COUNT, SOURCE_TOTAL_BYTES, DESKTOP_FILE_COUNT } from "./sourceExport";
import campusImg from "./assets/campus.webp";
import classroomImg from "./assets/classroom.webp";
import libraryImg from "./assets/library.webp";


type Rec = { id: number; module: string; d: Record<string, string> };
type Field = { key: string; label: string; type?: string; options?: string[]; required?: boolean };
type ModuleCfg = { key: string; label: string; icon: typeof Users; singular: string; fields: Field[]; cols: string[]; titleKey: string; subKeys: string[] };

const CLASSES = ["Nursery", "KG", "Class 1", "Class 2", "Class 3", "Class 4", "Class 5", "Class 6", "Class 7", "Class 8", "Class 9", "Class 10", "Class 11", "Class 12"];
const SUBJECTS = ["English", "Urdu", "Mathematics", "Science", "Islamiyat", "Social Studies", "Computer", "Physics", "Chemistry", "Biology", "Pakistan Studies", "Art", "Physical Education"];
/* Keyboard shortcuts — shown in the help modal and changeable in
   Settings → Keyboard Shortcuts (Change → press new key → Save).
   Saved permanently in server settings (keyboardShortcuts JSON), so
   the chosen keys work after reload/login and on every device.
   Defaults: Ctrl+K search, Ctrl+P print (same tab), Alt+letter
   module jumps, Alt+/ (or ?) shortcuts list, Esc closes. */
type ShortcutId = "search" | "print" | "dashboard" | "students" | "teachers"
  | "fees" | "attendance" | "exams" | "messages" | "help";
const SHORTCUT_DEFS: { id: ShortcutId; action: string; def: string }[] = [
  { id: "search", action: "Search anything (students, teachers, fees…)", def: "ctrl+k" },
  { id: "print", action: "Print — open preview / report, same tab", def: "ctrl+p" },
  { id: "dashboard", action: "Dashboard", def: "alt+d" },
  { id: "students", action: "Students", def: "alt+s" },
  { id: "teachers", action: "Teachers", def: "alt+t" },
  { id: "fees", action: "Fees", def: "alt+f" },
  { id: "attendance", action: "Attendance", def: "alt+a" },
  { id: "exams", action: "Exams / Results", def: "alt+e" },
  { id: "messages", action: "Messages", def: "alt+m" },
  { id: "help", action: "Show this shortcuts list", def: "alt+/" },
];
const SHORTCUT_KEY_RE = /^([a-z0-9]|f([1-9]|1[0-2])|[/.,;\-=\[\]])$/;
/* Browser/OS-reserved combos that can never reach the page. */
const RESERVED_SHORTCUTS = new Set([
  "ctrl+t", "ctrl+w", "ctrl+n", "ctrl+q", "ctrl+shift+t", "ctrl+shift+w",
  "ctrl+shift+n", "alt+f4", "ctrl+alt+delete",
]);
function normalizeShortcutCombo(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const parts = raw.trim().toLowerCase().split("+").map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  const key = parts[parts.length - 1] ?? "";
  const mods = parts.slice(0, -1);
  if (!SHORTCUT_KEY_RE.test(key)) return null;
  if (mods.some((m) => !["ctrl", "alt", "shift"].includes(m))) return null;
  if (new Set(mods).size !== mods.length) return null;
  const ordered = ["ctrl", "alt", "shift"].filter((m) => mods.includes(m));
  const combo = [...ordered, key].join("+");
  /* Plain letters/digits would fire while typing — require Ctrl/Alt
     (F-keys and ? style shift+/ are allowed on their own). */
  if (!ordered.includes("ctrl") && !ordered.includes("alt")
    && !/^f([1-9]|1[0-2])$/.test(key) && combo !== "shift+/") return null;
  if (RESERVED_SHORTCUTS.has(combo)) return null;
  return combo;
}
function parseKeyboardShortcuts(settings: Record<string, string>): Record<ShortcutId, string> {
  let stored: Record<string, unknown> = {};
  try {
    const raw = JSON.parse(settings.keyboardShortcuts || "{}") as unknown;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) stored = raw as Record<string, unknown>;
  } catch { stored = {}; }
  const out = {} as Record<ShortcutId, string>;
  const used = new Set<string>();
  for (const def of SHORTCUT_DEFS) {
    const combo = normalizeShortcutCombo(stored[def.id]);
    out[def.id] = combo && !used.has(combo) ? combo : def.def;
    used.add(out[def.id]);
  }
  return out;
}
function formatShortcutCombo(combo: string): string {
  if (combo === "shift+/") return "?";
  return combo.split("+").map((part) =>
    part === "ctrl" ? "Ctrl" : part === "alt" ? "Alt" : part === "shift" ? "Shift"
      : part.length === 1 ? part.toUpperCase() : part.toUpperCase()).join(" + ");
}
/* Combo for a real keydown, or null for a lone modifier press. */
function eventShortcutCombo(e: KeyboardEvent): string | null {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return null;
  let key = e.key.toLowerCase();
  if (key === "?") key = "/";
  if (key === " ") key = "space";
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push("ctrl");
  if (e.altKey) mods.push("alt");
  if (e.shiftKey) mods.push("shift");
  return normalizeShortcutCombo([...mods, key].join("+"));
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* ---------- Portions (Boys / Girls wings) ----------
   Every record carries d.portion = "boys" | "girls" |
   "shared" (library/transport/accounts/events/notices may be
   shared across wings) | "" (unassigned). The header switcher scopes
   the whole system to one portion; "all" combines them. The old
   Islamic portion was removed: records saved with portion "islamic"
   are kept and read as Unassigned (see normalizePortion) so Admin can
   assign them to Boys or Girls — nothing is deleted. */
const PORTIONS = [
  { key: "boys", name: "Boys Portion", short: "Boys", color: "#1e40af", light: "#dbeafe", border: "#93c5fd", icon: GraduationCap, nameKey: "portionBoysName", enabledKey: "portionBoysEnabled" },
  { key: "girls", name: "Girls Portion", short: "Girls", color: "#9d174d", light: "#fce7f3", border: "#f9a8d4", icon: Flower2, nameKey: "portionGirlsName", enabledKey: "portionGirlsEnabled" },
];
/* ---------- Themes (Settings picker) ----------
   settings.themeName picks a full palette; settings.theme keeps the
   primary hex so every existing button/print using it follows along. */
const THEMES = [
  { key: "emerald-gold", name: "Emerald Gold", primary: "#065f46", accent: "#f59e0b",
    light: { bg: "#e9f4ee", surface: "#ffffff", surface2: "#dff0e6", text: "#10231a", dim: "#55705f", border: "#c8e0d2" },
    dark: { bg: "#07150f", surface: "#0f241a", surface2: "#173527", text: "#eef8f1", dim: "#a7c4b2", border: "#26503c" } },
  { key: "royal-blue", name: "Royal Blue", primary: "#1d4ed8", accent: "#06b6d4",
    light: { bg: "#e8f0fe", surface: "#ffffff", surface2: "#e3ebfd", text: "#16233f", dim: "#5f6f8f", border: "#cfdcf7" },
    dark: { bg: "#0a1122", surface: "#131f3a", surface2: "#1b2a4d", text: "#e8efff", dim: "#9db1d6", border: "#2a3d68" } },
  { key: "purple", name: "Purple", primary: "#7c3aed", accent: "#ec4899",
    light: { bg: "#f3eafd", surface: "#fffbff", surface2: "#ece1fd", text: "#2a1b45", dim: "#75648f", border: "#ddcdf7" },
    dark: { bg: "#150d26", surface: "#221540", surface2: "#2e1e55", text: "#f1eaff", dim: "#b3a1d6", border: "#40306e" } },
  { key: "teal", name: "Teal", primary: "#0d9488", accent: "#f97316",
    light: { bg: "#e6f7f4", surface: "#ffffff", surface2: "#d9f2ea", text: "#12302c", dim: "#5c7a74", border: "#bfe6da" },
    dark: { bg: "#071a18", surface: "#0f2a27", surface2: "#173a36", text: "#e6f7f2", dim: "#93bab2", border: "#234f49" } },
  { key: "maroon", name: "Maroon", primary: "#9f1239", accent: "#f59e0b",
    light: { bg: "#fdeef1", surface: "#fffaf7", surface2: "#f7e2d8", text: "#381a20", dim: "#86656a", border: "#eccfc4" },
    dark: { bg: "#1d0a10", surface: "#2e121c", surface2: "#3f1a28", text: "#fbeef0", dim: "#c49aa4", border: "#552636" } },
];
const LEGACY_THEME_MAP: Record<string, string> = {
  "#065f46": "emerald-gold", "#1e40af": "royal-blue", "#6d28d9": "purple",
  "#0f766e": "teal", "#7f1d1d": "maroon", "#881337": "maroon", "#064e3b": "emerald-gold",
};
/* ---------- Custom themes (Settings → Create Theme) ----------
   Saved in settings.customThemes as a JSON array; the applied one is
   settings.themeName = "custom:<id>" so it survives reload/login on
   every device (server settings). Boys light blue / Girls light pink
   portion colours are fixed in PORTIONS and never follow the theme. */
type CustomTheme = {
  id: string; name: string; primary: string; accent: string;
  bg: string; sidebar: string; surface: string; text: string;
};
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
function parseCustomThemes(settings: Record<string, string>): CustomTheme[] {
  try {
    const raw = JSON.parse(settings.customThemes || "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((t): t is CustomTheme => {
      if (!t || typeof t !== "object") return false;
      const x = t as Record<string, unknown>;
      return typeof x.id === "string" && x.id.length > 0
        && typeof x.name === "string" && x.name.trim().length > 0
        && ["primary", "accent", "bg", "sidebar", "surface", "text"]
          .every((k) => typeof x[k] === "string" && HEX_RE.test(x[k] as string));
    }).slice(0, 50);
  } catch { return []; }
}
function mixHex(a: string, b: string, amt: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return "#" + pa.map((v, i) => Math.round(v + ((pb[i] ?? v) - v) * amt)
    .toString(16).padStart(2, "0")).join("");
}
function hexLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}
function customThemeDef(t: CustomTheme) {
  const darkText = hexLuminance(t.text) > 0.55 ? t.text : mixHex(t.text, "#ffffff", 0.88);
  const darkSurface = mixHex(t.surface, "#000000", 0.82);
  return {
    key: `custom:${t.id}`, name: t.name, primary: t.primary, accent: t.accent,
    light: {
      bg: t.bg, surface: t.surface, surface2: mixHex(t.surface, t.primary, 0.12),
      text: t.text, dim: mixHex(t.text, t.bg, 0.38),
      border: mixHex(t.surface, t.text, 0.2), sidebar: t.sidebar,
    },
    dark: {
      bg: mixHex(t.bg, "#000000", 0.8), surface: darkSurface,
      surface2: mixHex(t.surface, "#000000", 0.68),
      text: darkText, dim: mixHex(darkText, "#000000", 0.35),
      border: mixHex(darkSurface, "#ffffff", 0.2),
      sidebar: mixHex(t.sidebar, "#000000", 0.8),
    },
  };
}
function activeTheme(settings: Record<string, string>) {
  if ((settings.themeName ?? "").startsWith("custom:")) {
    const id = (settings.themeName ?? "").slice("custom:".length);
    const custom = parseCustomThemes(settings).find((t) => t.id === id);
    if (custom) return customThemeDef(custom);
  }
  const found = THEMES.find((t) => t.key === settings.themeName)
    ?? THEMES.find((t) => t.key === "emerald-gold");
  if (!found) throw new Error("Theme definitions missing");
  return {
    ...found,
    light: { ...found.light, sidebar: found.light.surface },
    dark: { ...found.dark, sidebar: found.dark.surface },
  };
}
const PORTION_IMAGES: Record<string, { src: string; alt: string }> = {
  girls: { src: libraryImg, alt: "Students reading together in the school library" },
  boys: { src: campusImg, alt: "School campus with students and the school bus" },
};
const MODULE_IMAGES: Record<string, { src: string; alt: string; pos?: string }> = {
  students: { src: classroomImg, alt: "Students learning in a bright classroom" },
  teachers: { src: classroomImg, alt: "Teacher teaching students at the board", pos: "75% center" },
  library: { src: libraryImg, alt: "Students reading in the school library" },
  transport: { src: campusImg, alt: "School bus in front of the school campus", pos: "30% center" },
  exams: { src: libraryImg, alt: "Students studying quietly for exams", pos: "70% center" },
  events: { src: campusImg, alt: "Students arriving at the school campus" },
  attendance: { src: classroomImg, alt: "Classroom ready for the school day", pos: "25% center" },
  timetable: { src: campusImg, alt: "Students walking to their classes", pos: "55% center" },
  homework: { src: libraryImg, alt: "Students doing homework in the library", pos: "30% center" },
  notices: { src: campusImg, alt: "School campus entrance", pos: "70% center" },
  fees: { src: campusImg, alt: "Students arriving at the school campus", pos: "60% center" },
  payroll: { src: classroomImg, alt: "Teachers and students in a bright classroom", pos: "60% center" },
  accounts: { src: libraryImg, alt: "Students reading in the school library", pos: "40% center" },
  inquiries: { src: campusImg, alt: "Families arriving at the school campus", pos: "45% center" },
  leaves: { src: libraryImg, alt: "Students reading in the school library", pos: "40% center" },
  staffAttendance: { src: classroomImg, alt: "Teacher starting the school day in class", pos: "65% center" },
  expenses: { src: libraryImg, alt: "Students reading in the school library", pos: "55% center" },
};
const SHARED_PORTION_MODULES = new Set(["library", "transport", "accounts", "expenses", "events", "notices"]);
function normalizePortion(v: string | undefined): string {
  const t = (v ?? "").trim().toLowerCase();
  if (!t || t === "unassigned") return "";
  if (t.startsWith("girl") || t === "female") return "girls";
  if (t.startsWith("boy") || t === "male") return "boys";
  // Removed Islamic portion: old records stay, as Unassigned.
  if (t.startsWith("islam")) return "";
  if (t.startsWith("shared") || t === "all" || t === "all portions") return "shared";
  return "";
}
function portionDisplayName(settings: Record<string, string>, value: string | undefined): string {
  const key = normalizePortion(value);
  if (key === "shared") return "Shared (All Portions)";
  const p = PORTIONS.find((x) => x.key === key);
  if (!p) return "Unassigned";
  return (settings[p.nameKey] || "").trim() || p.name;
}
function portionColor(value: string | undefined): string {
  const key = normalizePortion(value);
  return PORTIONS.find((x) => x.key === key)?.color ?? (key === "shared" ? "#475569" : "#b45309");
}
/* Har jagah Boys light blue, Girls light pink — light background,
   dark readable text. portionColor() is the dark text/accent. */
function portionLight(value: string | undefined): string {
  const key = normalizePortion(value);
  return PORTIONS.find((x) => x.key === key)?.light ?? (key === "shared" ? "#e2e8f0" : "#fef3c7");
}
function portionBorder(value: string | undefined): string {
  const key = normalizePortion(value);
  return PORTIONS.find((x) => x.key === key)?.border ?? (key === "shared" ? "#cbd5e1" : "#fcd34d");
}
function portionPillStyle(value: string | undefined) {
  return { background: portionLight(value), color: portionColor(value), border: `1px solid ${portionBorder(value)}` };
}

/* ---------- Teacher in-charge classes ----------
   Stored on the teacher record as JSON entries "portion|Class 5|A"
   (blank section = all sections of that class). A teacher who signs in
   with their own username only ever sees these classes. Legacy
   classTeacherOf counts as one all-sections assignment. */
function parseInCharge(d: Record<string, string>): string[] {
  let entries: string[] = [];
  try {
    const parsed = JSON.parse(d.inChargeClasses ?? "[]") as unknown;
    if (Array.isArray(parsed)) entries = parsed.map((x) => String(x));
  } catch { entries = []; }
  const clean = Array.from(new Set(entries.map((e) => {
    const [portion = "", className = "", section = ""] = e.split("|");
    const p = normalizePortion(portion);
    if (!p || p === "shared" || !className.trim()) return "";
    return `${p}|${className.trim()}|${section.trim()}`;
  }).filter(Boolean)));
  if (!clean.length && (d.classTeacherOf ?? "").trim()) {
    const p = normalizePortion(d.portion);
    if (p && p !== "shared") return [`${p}|${(d.classTeacherOf ?? "").trim()}|`];
  }
  return clean;
}
function inChargeLabel(settings: Record<string, string>, entry: string): string {
  const [portion = "", className = "", section = ""] = entry.split("|");
  return `${className}${section ? `-${section}` : " (All Sections)"} • ${portionDisplayName(settings, portion)}`;
}
function inChargeOverlap(a: string, b: string): boolean {
  const [pa = "", ca = "", sa = ""] = a.split("|");
  const [pb = "", cb = "", sb = ""] = b.split("|");
  return pa === pb && ca === cb && (!sa || !sb || sa === sb);
}
function studentInAssigned(student: Rec, assigned: string[]): boolean {
  return assigned.some((entry) => {
    const [portion = "", className = "", section = ""] = entry.split("|");
    return normalizePortion(student.d.portion) === portion
      && (student.d.className ?? "").trim() === className
      && (!section || (student.d.section ?? "").trim() === section);
  });
}
/* ---------- Teacher teaching assignments ----------
   Distinct from in-charge classes: the class + subject pairs a teacher
   actually teaches, stored as JSON entries
   "portion|Class 5|A|Mathematics" (blank section = all sections).
   Results are scoped to these; fees are scoped to in-charge classes.
   Timetable periods assigned to the teacher are auto-included. */
function parseTeaching(d: Record<string, string>): string[] {
  let entries: string[] = [];
  try {
    const parsed = JSON.parse(d.teachingAssignments ?? "[]") as unknown;
    if (Array.isArray(parsed)) entries = parsed.map((x) => String(x));
  } catch { entries = []; }
  return Array.from(new Set(entries.map((e) => {
    const [portion = "", className = "", section = "", subject = ""] = e.split("|");
    const p = normalizePortion(portion);
    if (!p || p === "shared" || !className.trim() || !subject.trim()) return "";
    return `${p}|${className.trim()}|${section.trim()}|${subject.trim()}`;
  }).filter(Boolean)));
}
function teachingLabel(settings: Record<string, string>, entry: string): string {
  const [portion = "", className = "", section = "", subject = ""] = entry.split("|");
  return `${className}${section ? `-${section}` : ""} ${subject} • ${portionDisplayName(settings, portion)}`;
}
function studentInTeaching(student: Rec, teaching: string[]): boolean {
  return teaching.some((entry) => {
    const [portion = "", className = "", section = ""] = entry.split("|");
    return normalizePortion(student.d.portion) === portion
      && (student.d.className ?? "").trim() === className
      && (!section || (student.d.section ?? "").trim() === section);
  });
}
/* An exam result belongs to a teacher only when portion + class +
   subject match a teaching assignment AND the student is on that
   class roster (section-aware). If the student record no longer
   exists, only an all-sections assignment may claim the result. */
function examInTeaching(exam: Rec, teaching: string[], roster: Rec[]): boolean {
  return teaching.some((entry) => {
    const [portion = "", className = "", section = "", subject = ""] = entry.split("|");
    if (normalizePortion(exam.d.portion) !== portion
      || (exam.d.className ?? "").trim() !== className
      || (exam.d.subject ?? "").trim() !== subject) return false;
    const student = roster.find((s) => (s.d.name ?? "").trim().toLowerCase()
      === (exam.d.studentName ?? "").trim().toLowerCase()
      && normalizePortion(s.d.portion) === portion
      && (s.d.className ?? "").trim() === className);
    if (!student) return !section;
    return !section || (student.d.section ?? "").trim() === section;
  });
}
/* ---------- Timetable (class-wise + teacher-wise) ----------
   Admin/Principal build the timetable class-wise or teacher-wise;
   every saved period is linked to the teacher account by teacherId
   (name as fallback) so it appears automatically in that teacher's
   Today's Periods / My Timetable, and the server notifies them. */
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function todayDayName(): string {
  return ["Sunday", ...DAYS][new Date().getDay()] ?? "Monday";
}
function minutesOf(v: string | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec((v ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function periodsOverlap(a: Record<string, string>, b: Record<string, string>): boolean {
  if ((a.day ?? "") !== (b.day ?? "")) return false;
  const aStart = minutesOf(a.startTime); const aEnd = minutesOf(a.endTime);
  const bStart = minutesOf(b.startTime); const bEnd = minutesOf(b.endTime);
  if (aStart !== null && aEnd !== null && bStart !== null && bEnd !== null && aEnd > aStart && bEnd > bStart) {
    return aStart < bEnd && bStart < aEnd;
  }
  return Boolean(a.period) && a.period === b.period;
}
function sortPeriods(list: Rec[]): Rec[] {
  return [...list].sort((a, b) =>
    DAYS.indexOf(a.d.day ?? "") - DAYS.indexOf(b.d.day ?? "")
    || (minutesOf(a.d.startTime) ?? num(a.d.period) * 60) - (minutesOf(b.d.startTime) ?? num(b.d.period) * 60)
    || num(a.d.period) - num(b.d.period));
}
function teacherPeriodMatch(period: Rec, teacher: Rec): boolean {
  if (period.d.teacherId && String(teacher.id) === period.d.teacherId) return true;
  return (period.d.teacher ?? "").trim() !== ""
    && (period.d.teacher ?? "").trim() === (teacher.d.name ?? "").trim();
}
function periodClassLabel(d: Record<string, string>): string {
  return `${d.className ?? ""}${d.section ? `-${d.section}` : ""}`;
}
/* Conflict check for one candidate period against the whole timetable:
   same teacher in two classes, same class with two subjects, or the
   same room double-booked at an overlapping time on the same day. */
function timetableConflicts(
  settings: Record<string, string>, candidate: Record<string, string>,
  all: Rec[], excludeId: number | null,
): string[] {
  const out: string[] = [];
  all.forEach((r) => {
    if (excludeId !== null && r.id === excludeId) return;
    if (!periodsOverlap(candidate, r.d)) return;
    const when = `${r.d.day} Period ${r.d.period || "?"}${r.d.startTime ? ` (${r.d.startTime}–${r.d.endTime || ""})` : ""}`;
    const sameTeacher = (candidate.teacher ?? "").trim()
      && ((candidate.teacherId && candidate.teacherId === r.d.teacherId)
        || (candidate.teacher ?? "").trim() === (r.d.teacher ?? "").trim());
    if (sameTeacher) {
      out.push(`Teacher clash: ${candidate.teacher} already teaches ${periodClassLabel(r.d)} ${r.d.subject} (${portionDisplayName(settings, r.d.portion)}) on ${when}.`);
    }
    const sameClass = normalizePortion(candidate.portion) === normalizePortion(r.d.portion)
      && (candidate.className ?? "").trim() === (r.d.className ?? "").trim()
      && (!(candidate.section ?? "").trim() || !(r.d.section ?? "").trim()
        || (candidate.section ?? "").trim() === (r.d.section ?? "").trim());
    if (sameClass) {
      out.push(`Class clash: ${periodClassLabel(candidate)} (${portionDisplayName(settings, candidate.portion)}) already has ${r.d.subject} with ${r.d.teacher || "another teacher"} on ${when}.`);
    }
    if ((candidate.room ?? "").trim() && (candidate.room ?? "").trim().toLowerCase() === (r.d.room ?? "").trim().toLowerCase()
      && !sameClass) {
      out.push(`Room clash: ${candidate.room} is already used by ${periodClassLabel(r.d)} ${r.d.subject} (${portionDisplayName(settings, r.d.portion)}) on ${when}.`);
    }
  });
  return Array.from(new Set(out));
}
function formatDateTime(v: string | undefined): string {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString("en-GB", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}
const REQUEST_CATEGORIES = ["Leave Request", "Class Issue", "Timetable Change Request", "General Request"];

/* Student attendance marking: students are always listed name-wise
   (A–Z) with these four clear options in front of each name, in this
   order, for teachers and Admin/Principal alike. */
const ATT_MARK_OPTIONS = ["Present", "Absent", "Leave", "Late"];
const ATT_MARK_COLORS: Record<string, string> = {
  Present: "#15803d", Absent: "#dc2626", Leave: "#0284c7", Late: "#d97706",
};
function compareStudentNames(a: Rec, b: Rec): number {
  return (a.d.name ?? "").trim().localeCompare((b.d.name ?? "").trim(), undefined, { sensitivity: "base" })
    || (num(a.d.roll) || 9999) - (num(b.d.roll) || 9999);
}

/* ---------- Teacher self-attendance ----------
   Every teacher marks their OWN attendance after logging in with
   their own username/password: check-in time is recorded exactly,
   status is Present or Late from school start + grace minutes, and
   Admin/Principal see it live in Staff Attendance. One record per
   teacher per day — no double marking, no marking for someone else,
   no backdating; corrections go through Admin/Principal. */
function nowTimeHHMM(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function attendanceStatusFor(settings: Record<string, string>, at = new Date()): "Present" | "Late" {
  const start = minutesOf(settings.schoolStart) ?? 8 * 60;
  const grace = Math.max(0, num(settings.lateGraceMinutes) || 0);
  return at.getHours() * 60 + at.getMinutes() <= start + grace ? "Present" : "Late";
}
function staffRecordMatch(rec: Rec, teacher: Rec): boolean {
  if (rec.d.teacherId && String(teacher.id) === rec.d.teacherId) return true;
  return (rec.d.teacherName ?? "").trim() !== ""
    && (rec.d.teacherName ?? "").trim() === (teacher.d.name ?? "").trim();
}
function workedHours(d: Record<string, string>): string {
  const a = minutesOf(d.checkIn); const b = minutesOf(d.checkOut);
  if (a === null || b === null || b <= a) return "";
  const mins = b - a;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}
function leaveCoversDate(leave: Rec, date: string): boolean {
  return Boolean(leave.d.fromDate && leave.d.toDate
    && leave.d.fromDate <= date && date <= leave.d.toDate);
}

/* ---------- Coordinator ----------
   One Coordinator role only. The Coordinator sees both portions
   unless Admin assigns one portion in Users. */
function branchClassesFor(_role: string, _settings: Record<string, string>): string[] | null {
  return null;
}

/* ---------- Working days, staff month report & salary deduction ----------
   Saturday + Sunday are off, plus holiday dates from Settings
   (holidayDates, ISO dates) and Calendar events marked Holiday.
   A working day (today or past) with no staff attendance record and
   no approved leave counts as Absent automatically. */
function holidayDateSet(settings: Record<string, string>, events: Rec[]): Set<string> {
  const out = new Set<string>();
  (settings.holidayDates || "").split(/[,\s]+/).map((x) => x.trim())
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).forEach((x) => out.add(x));
  events.filter((e) => e.d.eventType === "Holiday" && e.d.date).forEach((e) => {
    const from = e.d.date ?? "";
    const to = e.d.endDate && e.d.endDate >= from ? e.d.endDate : from;
    const cur = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T00:00:00`);
    let guard = 0;
    while (cur <= end && guard < 366) {
      out.add(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`);
      cur.setDate(cur.getDate() + 1);
      guard += 1;
    }
  });
  return out;
}
function isWorkingDay(dateStr: string, holidays: Set<string>): boolean {
  const dow = new Date(`${dateStr}T00:00:00`).getDay();
  return dow !== 0 && dow !== 6 && !holidays.has(dateStr);
}
function monthDateList(year: number, monthIdx: number): string[] {
  const days = new Date(year, monthIdx + 1, 0).getDate();
  return Array.from({ length: days }, (_, i) =>
    `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
}
type StaffDay = { date: string; status: string; checkIn: string; checkOut: string; source: string };
function staffMonthDays(
  teacher: Rec, year: number, monthIdx: number,
  records: Rec[], leaves: Rec[], settings: Record<string, string>, events: Rec[],
): StaffDay[] {
  const holidays = holidayDateSet(settings, events);
  const t = today();
  return monthDateList(year, monthIdx).map((date) => {
    if (!isWorkingDay(date, holidays)) {
      return { date, status: "Off", checkIn: "", checkOut: "", source: "" };
    }
    const rec = records.find((r) => r.d.date === date && staffRecordMatch(r, teacher));
    if (rec) {
      return {
        date,
        status: rec.d.status === "On Leave" ? "Leave" : (rec.d.status || "Present"),
        checkIn: rec.d.checkIn ?? "", checkOut: rec.d.checkOut ?? "",
        source: rec.d.source ?? "",
      };
    }
    const leave = leaves.find((l) => l.d.status === "Approved"
      && (l.d.applicantName ?? "").trim() === (teacher.d.name ?? "").trim()
      && leaveCoversDate(l, date));
    if (leave) return { date, status: "Leave", checkIn: "", checkOut: "", source: "" };
    if (date > t) return { date, status: "Upcoming", checkIn: "", checkOut: "", source: "" };
    return { date, status: "Absent", checkIn: "", checkOut: "", source: "Auto" };
  });
}
function staffMonthSummary(days: StaffDay[]) {
  const working = days.filter((d) => d.status !== "Off");
  const elapsed = working.filter((d) => d.status !== "Upcoming");
  const count = (st: string) => elapsed.filter((d) => d.status === st).length;
  const absentDays = count("Absent") + count("Half Day") * 0.5;
  return {
    workingDays: working.length, elapsedDays: elapsed.length,
    present: count("Present"), late: count("Late"), absent: count("Absent"),
    leave: count("Leave"), half: count("Half Day"), absentDays,
    pct: elapsed.length
      ? Math.round(((count("Present") + count("Late") + count("Half Day")) / elapsed.length) * 100)
      : 0,
  };
}
/* Salary for one staff member for one month: absent days (working
   days only — Sat/Sun and holidays never deduct) x per-day salary
   (monthly salary / working days in the month). E.g. Rs 16,000 with
   2 absent days in a 22-working-day month deducts 2 x 727 = 1,455. */
function salaryCalc(
  teacher: Rec, monthName: string, year: number,
  records: Rec[], leaves: Rec[], settings: Record<string, string>, events: Rec[],
) {
  const monthIdx = Math.max(0, MONTHS.indexOf(monthName));
  const days = staffMonthDays(teacher, year, monthIdx, records, leaves, settings, events);
  const sum = staffMonthSummary(days);
  const basic = num(teacher.d.salary);
  const perDay = sum.workingDays ? basic / sum.workingDays : 0;
  return {
    basic, workingDays: sum.workingDays, absentDays: sum.absentDays,
    perDaySalary: Math.round(perDay),
    absentDeduction: Math.round(perDay * sum.absentDays),
    summary: sum,
  };
}

/* ---------- WhatsApp to parent (fee challan) ----------
   Opens WhatsApp (wa.me) with the fee message ready to send to the
   parent's mobile number — the user presses Send in WhatsApp; the
   system never silently auto-sends. Pakistani numbers are normalised
   to international format (03xx -> 923xx). */
function whatsappNumber(phone: string | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("92")) return digits;
  if (digits.startsWith("0")) return `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) return `92${digits}`;
  return digits;
}
function feeWhatsappText(
  settings: Record<string, string>, cur: string, fee: Rec, student?: Rec,
): string {
  const balance = Math.max(0, feeTotal(fee.d) - num(fee.d.paidAmount));
  const amount = balance > 0 ? balance : feeTotal(fee.d);
  const base = (settings.feeReminderTemplate
    || "Assalam-o-Alaikum, this is a reminder from {school}. Fee of {student} ({class}) for {month} amounting to {amount} is pending. Kindly pay at the school office. Thank you.")
    .replaceAll("{school}", settings.schoolName || "School")
    .replaceAll("{student}", fee.d.studentName || student?.d.name || "")
    .replaceAll("{class}", fee.d.className || student?.d.className || "")
    .replaceAll("{month}", `${fee.d.month || ""} ${fee.d.year || ""}`.trim())
    .replaceAll("{amount}", `${cur} ${amount.toLocaleString()}`);
  const extra = [
    `Challan No: ${settings.receiptPrefix || "FEE-"}${fee.id}`,
    fee.d.dueDate ? `Due Date: ${fee.d.dueDate}` : "",
    `Total Fee: ${cur} ${feeTotal(fee.d).toLocaleString()}`,
    num(fee.d.paidAmount) ? `Paid: ${cur} ${num(fee.d.paidAmount).toLocaleString()}` : "",
    balance > 0 ? `Pending: ${cur} ${balance.toLocaleString()}` : "Status: Paid",
  ].filter(Boolean).join("\n");
  return `${base}\n${extra}`;
}
function feeWhatsappLink(
  settings: Record<string, string>, cur: string, fee: Rec, student?: Rec,
): string {
  const num2 = whatsappNumber(student?.d.phone);
  if (!num2) return "";
  return `https://wa.me/${num2}?text=${encodeURIComponent(feeWhatsappText(settings, cur, fee, student))}`;
}

function feeStatusOf(d: Record<string, string>): string {
  const balance = feeTotal(d) - num(d.paidAmount);
  if (d.status === "Waived") return "Waived";
  if (balance <= 0) return "Paid";
  if (d.dueDate && d.dueDate < today()) return "Overdue";
  if (num(d.paidAmount) > 0) return "Partial";
  return "Pending";
}
// Office usernames in the single unified login — a teacher account
// may not take one of these.
const RESERVED_USERNAMES = new Set(["admin", "principal", "viceprincipal", "coordinator", "headteacher", "coord.matric", "coord.junior", "coord.female", "accountant", "reception", "teacher"]);
function suggestUsername(name: string, taken: Set<string>): string {
  const words = name.replace(/^(sir|miss|mr|mrs|ms|qari|ustadha|ustadh|dr)\.?\s+/i, "")
    .toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const base = words.length >= 2 ? `${words[0]}.${words[words.length - 1]}` : (words[0] ?? "teacher");
  const isTaken = (u: string) => taken.has(u) || RESERVED_USERNAMES.has(u);
  if (!isTaken(base)) return base;
  let n = 2;
  while (isTaken(`${base}${n}`)) n += 1;
  return `${base}${n}`;
}
function generatePassword(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  const buf = new Uint8Array(10);
  globalThis.crypto.getRandomValues(buf);
  buf.forEach((b) => { out += chars[b % chars.length]; });
  return out;
}

/* ---------- Login user tiles ----------
   The login screen is a user selection, like clicking a person:
   Office tiles (Admin, Principal, Accountant, Reception + every extra
   office user Admin added) and Teacher tiles (every teacher with an
   active login, labelled with the class they are in-charge of, e.g.
   "Class 7 In-charge"). Clicking a tile asks only for that user's
   password. Adding a teacher / office user adds their tile
   automatically; disabling or deleting removes it. */
function initialsOf(name: string): string {
  const words = name.replace(/^(sir|miss|mr|mrs|ms|qari|ustadha|ustadh|dr)\.?\s+/i, "")
    .split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "?";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}
function inChargeTileLabel(entry: string): string {
  const [, className = "", section = ""] = entry.split("|");
  return `${className}${section ? `-${section}` : ""} In-charge`;
}
const OFFICE_ROLE_COLORS: Record<string, string> = {
  Admin: "#065f46", Principal: "#7c3aed", "Vice Principal": "#9333ea",
  Coordinator: "#1d4ed8",
  Accountant: "#b45309", Reception: "#0369a1",
};

/* ---------- School logo ----------
   Uploaded in Settings > School Profile, resized/compressed in the
   browser and stored as a data URL in saved settings (so it persists,
   travels with backup/export, and never enters the source ZIP).
   Optional per-portion logos fall back to the main school logo. */
function logoFor(settings: Record<string, string>, portion?: string): string {
  const key = normalizePortion(portion);
  const specific = key === "girls" ? settings.logoGirls
    : key === "boys" ? settings.logoBoys : "";
  const uploaded = (specific || settings.schoolLogo || "").trim();
  /* No default/building logo: only a logo uploaded in Settings shows. */
  return uploaded === "/icons/school-logo.png" ? "" : uploaded;
}
function schoolInitials(settings: Record<string, string>): string {
  const words = (settings.schoolName || "School").trim().split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map((w) => w[0]).join("") || "S").toUpperCase();
}
function SchoolLogo({ settings, portion, className = "w-11 h-11", iconSize = 24 }: {
  settings: Record<string, string>; portion?: string; className?: string; iconSize?: number;
}) {
  const logo = logoFor(settings, portion);
  if (logo) {
    return (
      <span className={`${className} rounded-2xl bg-white border border-[var(--border)] grid place-items-center overflow-hidden shrink-0`}>
        <img src={logo} alt={`${settings.schoolName || "School"} logo`} className="w-full h-full object-contain p-0.5" />
      </span>
    );
  }
  return (
    <span aria-label={`${settings.schoolName || "School"} initials`} className={`${className} rounded-2xl grid place-items-center text-white font-display font-extrabold shrink-0`} style={{ background: settings.theme, fontSize: Math.max(13, Math.round(iconSize * 0.72)) }}>
      {schoolInitials(settings)}
    </span>
  );
}


/* ---------- Student photo (taken at admission) ----------
   The Add Student / Admission form uploads the photo right at
   admission time. It is centre-cropped (3:4 portrait, like a
   passport photo), resized and compressed in the browser, then
   stored as a small data URL on the student record itself — so it
   persists, travels with backup/export, and shows in the student
   list, profile, fees/attendance name lists and every ID card
   format. Edit Student can change or remove it. */
function studentPhotoOf(d: Record<string, string>): string {
  const v = (d.photo ?? "").trim();
  return /^data:image\/(png|jpeg|webp);base64,/.test(v) ? v : "";
}
async function compressStudentPhoto(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Please choose a JPG, PNG or WebP photo.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("That photo is larger than 15 MB. Please choose a smaller photo.");
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not read that photo. Please try another JPG or PNG file."));
      img.src = url;
    });
    // Centre-crop to 3:4 portrait, then shrink until it fits the
    // record comfortably (server record limit is 20,000 chars).
    const cropW = Math.min(img.naturalWidth, Math.round(img.naturalHeight * 0.75));
    const cropH = Math.round(cropW / 0.75);
    const sx = Math.round((img.naturalWidth - cropW) / 2);
    const sy = Math.max(0, Math.round((img.naturalHeight - cropH) / 3));
    let dataUrl = "";
    for (const [w, quality] of [[300, 0.82], [255, 0.78], [210, 0.74], [170, 0.68], [140, 0.62]] as const) {
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = Math.round(w / 0.75);
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) throw new Error("Could not process that photo on this device.");
      ctx2d.fillStyle = "#ffffff";
      ctx2d.fillRect(0, 0, canvas.width, canvas.height);
      ctx2d.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL("image/webp", quality);
      if (!dataUrl.startsWith("data:image/webp")) dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= 11500) break;
    }
    if (dataUrl.length > 14000) {
      throw new Error("That photo is still too large after resizing. Please use a simpler/smaller photo.");
    }
    return dataUrl;
  } finally { URL.revokeObjectURL(url); }
}
function StudentAvatar({ d, className = "w-11 h-11", rounded = "rounded-xl", color }: {
  d: Record<string, string>; className?: string; rounded?: string; color?: string;
}) {
  const photo = studentPhotoOf(d);
  const name = d.name || d.studentName || "?";
  if (photo) {
    return <img src={photo} alt={`Photo of ${name}`}
      className={`${className} ${rounded} object-cover shrink-0 border border-[var(--border)] bg-white`} />;
  }
  return (
    <span aria-hidden="true"
      className={`${className} ${rounded} grid place-items-center font-extrabold text-white shrink-0`}
      style={color ? { background: color } : portionPillStyle(d.portion || d.gender)}>
      {initialsOf(name)}
    </span>
  );
}
/* Photo upload control inside the Add/Edit form (admission time):
   preview, upload/change from camera or gallery, and remove. */
function StudentPhotoField({ form, setForm, editing }: {
  form: Record<string, string>;
  setForm: (f: Record<string, string>) => void;
  editing: boolean;
}) {
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const photo = studentPhotoOf(form);
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5 mt-1">
      <div className="flex items-center gap-3.5">
        {photo ? (
          <img src={photo} alt="Student photo preview"
            className="w-20 h-24 rounded-2xl object-cover border border-[var(--border)] bg-white shrink-0" />
        ) : (
          <span className="w-20 h-24 rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface)] grid place-items-center text-[var(--dim)] shrink-0" aria-hidden="true">
            <Camera size={30} />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-[var(--text)] normal-case">
            {photo ? "Student photo added" : "Add the student's photo now"}
          </p>
          <p className="text-xs font-semibold text-[var(--dim)] normal-case mt-0.5 mb-2.5">
            {photo
              ? "This photo will show in the student list, fees, attendance and on the Student ID card."
              : "Take it with the camera or pick from gallery at admission time — it is resized automatically and appears on the ID card, fees and attendance lists."}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <label className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-11 rounded-xl text-white text-xs font-extrabold ${working ? "opacity-50" : "cursor-pointer"}`}
              style={{ background: "var(--accent)" }}>
              <ImagePlus size={15} />{working ? "Processing…" : photo ? "Change Photo" : "Upload Photo"}
              <input aria-label="Upload student photo" type="file" accept="image/png,image/jpeg,image/webp"
                className="hidden" disabled={working}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setWorking(true); setError("");
                  compressStudentPhoto(file)
                    .then((dataUrl) => setForm({ ...form, photo: dataUrl }))
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not read that photo."))
                    .finally(() => setWorking(false));
                }} />
            </label>
            {photo && (
              <button type="button" disabled={working} aria-label="Remove student photo"
                onClick={() => { setForm({ ...form, photo: "" }); setError(""); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-11 rounded-xl border border-red-300 text-red-600 text-xs font-extrabold disabled:opacity-50">
                <Trash2 size={14} />Remove Photo
              </button>
            )}
          </div>
          {editing && !photo && (
            <p className="text-[11px] font-semibold text-[var(--dim)] normal-case mt-2">
              No photo yet for this student — upload one here and Save Changes.
            </p>
          )}
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-600 mt-2.5">{error}</p>}
    </div>
  );
}

const MODULES: ModuleCfg[] = [
  { key: "students", label: "Students", icon: GraduationCap, singular: "Student", titleKey: "name", subKeys: ["className", "section", "roll"],
    cols: ["name", "admissionNo", "className", "section", "roll", "father", "phone", "monthlyFee", "status"],
    fields: [
      { key: "photo", label: "Student Photo (at Admission)", type: "photo" },
      { key: "name", label: "Full Name", required: true }, { key: "admissionNo", label: "Admission No", required: true },
      { key: "className", label: "Class", type: "select", options: CLASSES, required: true },
      { key: "section", label: "Section", type: "select", options: ["A", "B", "C", "D"] },
      { key: "roll", label: "Roll No" }, { key: "gender", label: "Gender", type: "select", options: ["Male", "Female"] },
      { key: "dob", label: "Date of Birth", type: "date" }, { key: "father", label: "Father Name" },
      { key: "mother", label: "Mother Name" }, { key: "phone", label: "Parent Phone", type: "tel" },
      { key: "address", label: "Address", type: "textarea" }, { key: "admissionDate", label: "Admission Date", type: "date" },
      { key: "monthlyFee", label: "Monthly Fee", type: "number" }, { key: "transportRoute", label: "Transport Route" },
      { key: "bloodGroup", label: "Blood Group", type: "select", options: ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"] },
      { key: "siblingName", label: "Sibling Name (link)" }, { key: "scholarship", label: "Scholarship / Concession (Rs)", type: "number" },
      { key: "previousSchool", label: "Previous School" }, { key: "documents", label: "Documents Checklist", type: "select", options: ["Complete", "Pending - B-Form", "Pending - Photos", "Pending - CNIC Copy", "Pending - School Leaving Certificate", "Not Started"] },
      { key: "medicalNotes", label: "Medical Notes" }, { key: "category", label: "Student Category", type: "select", options: ["Regular", "Orphan", "Staff Child", "Sibling Discount", "Merit Scholarship", "Special Needs"] },
      { key: "status", label: "Status", type: "select", options: ["Active", "Inactive", "Left", "Transferred", "Withdrawn", "Graduated"] },
    ] },
  { key: "teachers", label: "Teachers", icon: Users, singular: "Teacher", titleKey: "name", subKeys: ["subject", "employeeId"],
    cols: ["name", "employeeId", "username", "inChargeClasses", "teachingAssignments", "loginActive", "designation", "subject", "qualification", "phone", "salary", "leaveBalance", "status"],
    fields: [
      { key: "name", label: "Full Name", required: true }, { key: "employeeId", label: "Employee ID (Auto)", type: "auto" },
      { key: "subject", label: "Main Subject", type: "select", options: SUBJECTS },
      { key: "qualification", label: "Qualification" }, { key: "phone", label: "Phone", type: "tel" },
      { key: "email", label: "Email", type: "email" }, { key: "joiningDate", label: "Joining Date", type: "date" },
      { key: "salary", label: "Monthly Salary", type: "number" },
      { key: "inChargeClasses", label: "In-charge Classes (attendance + fees of these students)", type: "incharge" },
      { key: "teachingAssignments", label: "Teaching Classes & Subjects (results of these classes)", type: "teaching" },
      { key: "username", label: "Login Username (unique)" },
      { key: "loginPassword", label: "Login Password", type: "teacherPassword" },
      { key: "loginActive", label: "Login Active", type: "select", options: ["Yes", "No"] },
      { key: "address", label: "Address", type: "textarea" },
      { key: "designation", label: "Designation", type: "select", options: ["Teacher", "Senior Teacher", "Coordinator", "Vice Principal", "Principal", "Accountant", "Clerk", "Librarian", "Driver", "Guard", "Peon", "Other Staff"] },
      { key: "department", label: "Department" }, { key: "cnic", label: "CNIC No" },
      { key: "documentExpiry", label: "Document / CNIC Expiry", type: "date" },
      { key: "contractExpiry", label: "Contract Expiry", type: "date" },
      { key: "leaveBalance", label: "Leave Balance (days)", type: "number" },
      { key: "appraisal", label: "Appraisal Rating", type: "select", options: ["", "Excellent", "Very Good", "Good", "Average", "Needs Improvement"] },
      { key: "appraisalNotes", label: "Appraisal / Performance Notes", type: "textarea" },
      { key: "bankAccount", label: "Bank Account (for salary transfer)" },
      { key: "status", label: "Status", type: "select", options: ["Active", "On Leave", "Left"] },
    ] },
  { key: "fees", label: "Fees", icon: Wallet, singular: "Fee Challan", titleKey: "studentName", subKeys: ["className", "month"],
    cols: ["studentName", "className", "month", "tuition", "total", "paidAmount", "balance", "dueDate", "status"],
    fields: [
      { key: "studentName", label: "Student Name", required: true }, { key: "className", label: "Class", type: "select", options: CLASSES },
      { key: "month", label: "Fee Month", type: "select", options: MONTHS }, { key: "year", label: "Year", type: "number" },
      { key: "tuition", label: "Tuition Fee", type: "number" }, { key: "admission", label: "Admission Fee", type: "number" },
      { key: "exam", label: "Exam Fee", type: "number" }, { key: "transport", label: "Transport Fee", type: "number" },
      { key: "other", label: "Other Charges", type: "number" }, { key: "discount", label: "Discount", type: "number" },
      { key: "lateFee", label: "Late Fee", type: "number" }, { key: "dueDate", label: "Due Date", type: "date" },
      { key: "paidAmount", label: "Paid Amount", type: "number" }, { key: "paymentDate", label: "Payment Date", type: "date" },
      { key: "method", label: "Payment Method", type: "select", options: ["Cash", "Bank", "Online", "Cheque"] },
      { key: "installmentNo", label: "Installment No", type: "number" }, { key: "totalInstallments", label: "Total Installments", type: "number" },
      { key: "concession", label: "Concession (Rs)", type: "number" }, { key: "advanceBalance", label: "Advance Balance (Rs)", type: "number" },
      { key: "fineWaived", label: "Fine Waived", type: "select", options: ["No", "Yes"] },
      { key: "status", label: "Status", type: "select", options: ["Unpaid", "Paid", "Partial", "Waived"] },
    ] },
  { key: "attendance", label: "Attendance", icon: CalendarCheck, singular: "Attendance Record", titleKey: "studentName", subKeys: ["className", "date"],
    cols: ["studentName", "className", "date", "status", "remarks"],
    fields: [
      { key: "studentName", label: "Student Name", required: true }, { key: "className", label: "Class", type: "select", options: CLASSES },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "status", label: "Status", type: "select", options: ["Present", "Absent", "Leave", "Late"] },
      { key: "remarks", label: "Remarks" },
    ] },
  { key: "exams", label: "Exams", icon: FileText, singular: "Exam Result", titleKey: "studentName", subKeys: ["examType", "subject"],
    cols: ["studentName", "className", "examType", "subject", "totalMarks", "obtained", "percent", "grade", "date"],
    fields: [
      { key: "studentName", label: "Student Name", required: true }, { key: "className", label: "Class", type: "select", options: CLASSES },
      { key: "examType", label: "Exam Type", type: "select", options: ["Monthly Test", "First Term", "Mid Term", "Final Term", "Board Exam", "Quiz"] },
      { key: "subject", label: "Subject", type: "select", options: SUBJECTS },
      { key: "totalMarks", label: "Total Marks", type: "number" }, { key: "obtained", label: "Obtained Marks", type: "number" },
      { key: "date", label: "Exam Date", type: "date" }, { key: "room", label: "Exam Room" },
      { key: "seatNo", label: "Seat No" },
      { key: "recheck", label: "Recheck Request", type: "select", options: ["None", "Requested", "Under Review", "Done - Marks Updated", "Done - No Change"] },
      { key: "remarks", label: "Remarks" },
    ] },
  { key: "timetable", label: "Timetable", icon: Clock, singular: "Period", titleKey: "subject", subKeys: ["className", "day"],
    cols: ["className", "section", "day", "period", "subject", "teacher", "employeeId", "startTime", "endTime", "room"],
    fields: [
      { key: "className", label: "Class", type: "select", options: CLASSES, required: true },
      { key: "section", label: "Section (blank = all sections)", type: "select", options: ["", "A", "B", "C", "D"] },
      { key: "day", label: "Day", type: "select", options: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], required: true },
      { key: "period", label: "Period No", type: "number", required: true },
      { key: "subject", label: "Subject", type: "select", options: SUBJECTS, required: true },
      { key: "teacher", label: "Teacher (period goes to this teacher's account)", type: "teacherSelect", required: true },
      { key: "startTime", label: "Start Time", type: "time" },
      { key: "endTime", label: "End Time", type: "time" }, { key: "room", label: "Room" },
    ] },
  { key: "transport", label: "Transport", icon: Bus, singular: "Route", titleKey: "routeName", subKeys: ["vehicleNo", "driver"],
    cols: ["routeName", "vehicleNo", "driver", "driverPhone", "capacity", "assignedStudents", "monthlyCharges", "status"],
    fields: [
      { key: "routeName", label: "Route Name", required: true }, { key: "vehicleNo", label: "Vehicle Number" },
      { key: "driver", label: "Driver Name" }, { key: "driverPhone", label: "Driver Phone", type: "tel" },
      { key: "stops", label: "Stops (comma separated)", type: "textarea" }, { key: "capacity", label: "Capacity", type: "number" },
      { key: "assignedStudents", label: "Assigned Students", type: "number" }, { key: "monthlyCharges", label: "Monthly Charges", type: "number" },
      { key: "stopTimings", label: "Stop Timings (e.g. Main Chowk 7:10, Market 7:20)", type: "textarea" },
      { key: "fuelLog", label: "Fuel Log (latest)" }, { key: "lastService", label: "Last Service Date", type: "date" },
      { key: "nextService", label: "Next Service Due", type: "date" },
      { key: "insuranceExpiry", label: "Insurance Expiry", type: "date" },
      { key: "fitnessExpiry", label: "Fitness Certificate Expiry", type: "date" },
      { key: "permitExpiry", label: "Route Permit Expiry", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Maintenance", "Inactive"] },
    ] },
  { key: "payroll", label: "Salaries / Payroll", icon: Banknote, singular: "Salary Slip", titleKey: "teacherName", subKeys: ["employeeId", "month", "approvalStatus", "status"],
    cols: ["teacherName", "employeeId", "month", "basic", "absentDays", "absentDeduction", "allowances", "overtime", "loanInstallment", "deductions", "net", "approvalStatus", "paymentDate", "status"],
    fields: [
      { key: "teacherName", label: "Teacher / Staff Name", required: true },
      { key: "employeeId", label: "Employee ID (Auto)", type: "auto" }, { key: "month", label: "Salary Month", type: "select", options: MONTHS },
      { key: "year", label: "Year", type: "number" }, { key: "basic", label: "Basic Salary", type: "number" },
      { key: "allowances", label: "Allowances", type: "number" }, { key: "bonus", label: "Bonus", type: "number" },
      { key: "deductions", label: "Deductions", type: "number" },
      { key: "overtime", label: "Overtime (Rs)", type: "number" }, { key: "loanBalance", label: "Loan / Advance Balance (Rs)", type: "number" },
      { key: "loanInstallment", label: "Loan Installment Deduction (Rs)", type: "number" },
      { key: "tax", label: "Income Tax (Rs)", type: "number" }, { key: "providentFund", label: "Provident Fund (Rs)", type: "number" },
      { key: "workingDays", label: "Working Days in Month (auto)", type: "number" },
      { key: "absentDays", label: "Absent Days (auto, Sat/Sun & holidays excluded)", type: "number" },
      { key: "perDaySalary", label: "Per-Day Salary (auto)", type: "number" },
      { key: "absentDeduction", label: "Absent Deduction (auto)", type: "number" },
      { key: "bankAccount", label: "Bank Account" },
      { key: "approvalStatus", label: "Principal Approval", type: "select", options: ["Pending Principal Approval", "Approved", "Rejected"] },
      { key: "approvedBy", label: "Approved By" },
      { key: "paymentDate", label: "Payment Date", type: "date" },
      { key: "method", label: "Payment Method", type: "select", options: ["Cash", "Bank", "Online", "Cheque"] },
      { key: "paidBy", label: "Paid By (Accountant)" },
      { key: "status", label: "Payment Status", type: "select", options: ["Pending", "Paid"] },
    ] },
  { key: "accounts", label: "Accounts", icon: Landmark, singular: "Ledger Entry", titleKey: "title", subKeys: ["type", "category", "date"],
    cols: ["title", "type", "category", "amount", "date", "method", "paidTo", "status"],
    fields: [
      { key: "title", label: "Title / Description", required: true },
      { key: "type", label: "Type", type: "select", options: ["Income", "Expense"] },
      { key: "category", label: "Category", type: "select", options: ["Fee Collection", "Admission", "Donation", "Rent", "Utilities", "Stationery", "Maintenance", "Transport Fuel", "Petty Cash", "Salaries", "Events", "Other"] },
      { key: "amount", label: "Amount", type: "number", required: true }, { key: "date", label: "Date", type: "date", required: true },
      { key: "method", label: "Method", type: "select", options: ["Cash", "Bank", "Online", "Cheque"] },
      { key: "paidTo", label: "Paid To / Received From" }, { key: "voucherNo", label: "Voucher No" },
      { key: "notes", label: "Notes", type: "textarea" },
      { key: "status", label: "Status", type: "select", options: ["Cleared", "Pending", "Cancelled"] },
    ] },
  { key: "expenses", label: "Expenses", icon: Receipt, singular: "Expense", titleKey: "title", subKeys: ["category", "date", "amount"],
    cols: ["title", "category", "amount", "date", "paidTo", "method", "receiptNo", "status"],
    fields: [
      { key: "title", label: "Expense Title / Description", required: true },
      { key: "category", label: "Category", type: "select", options: ["Rent", "Utilities", "Stationery", "Maintenance", "Transport Fuel", "Cleaning", "Furniture", "Events", "Petty Cash", "Other"] },
      { key: "amount", label: "Amount", type: "number", required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "paidTo", label: "Paid To" },
      { key: "method", label: "Payment Method", type: "select", options: ["Cash", "Bank", "Online", "Cheque"] },
      { key: "receiptNo", label: "Receipt / Voucher No" },
      { key: "notes", label: "Note", type: "textarea" },
      { key: "status", label: "Status", type: "select", options: ["Paid", "Pending", "Cancelled"] },
    ] },
  { key: "events", label: "Calendar & Events", icon: CalendarDays, singular: "Event", titleKey: "title", subKeys: ["eventType", "date"],
    cols: ["title", "eventType", "date", "endDate", "className", "venue", "status"],
    fields: [
      { key: "title", label: "Event Title", required: true },
      { key: "eventType", label: "Event Type", type: "select", options: ["Exam", "Holiday", "Sports Day", "Parent Meeting", "Function", "Trip", "Competition", "Staff Meeting", "Other"] },
      { key: "date", label: "Start Date", type: "date", required: true }, { key: "endDate", label: "End Date", type: "date" },
      { key: "time", label: "Time", type: "time" }, { key: "className", label: "For Class (blank = whole school)", type: "select", options: ["", ...CLASSES] },
      { key: "venue", label: "Venue" }, { key: "organizer", label: "Organizer" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "status", label: "Status", type: "select", options: ["Scheduled", "Ongoing", "Completed", "Cancelled"] },
    ] },
  { key: "notices", label: "Notice Board", icon: Megaphone, singular: "Notice", titleKey: "title", subKeys: ["audience", "date"],
    cols: ["title", "audience", "date", "expiryDate", "priority", "status"],
    fields: [
      { key: "title", label: "Notice Title", required: true },
      { key: "audience", label: "Audience", type: "select", options: ["All", "Students", "Parents", "Teachers", "Staff"] },
      { key: "date", label: "Publish Date", type: "date" }, { key: "expiryDate", label: "Expiry Date", type: "date" },
      { key: "priority", label: "Priority", type: "select", options: ["Normal", "Important", "Urgent"] },
      { key: "message", label: "Message", type: "textarea", required: true },
      { key: "status", label: "Status", type: "select", options: ["Published", "Draft", "Expired"] },
    ] },
  { key: "leaves", label: "Leave Applications", icon: ClipboardList, singular: "Leave Application", titleKey: "applicantName", subKeys: ["applicantType", "fromDate", "status"],
    cols: ["applicantName", "applicantType", "className", "fromDate", "toDate", "days", "leaveType", "status"],
    fields: [
      { key: "applicantName", label: "Applicant Name", required: true },
      { key: "applicantType", label: "Applicant Type", type: "select", options: ["Student", "Teacher", "Staff"] },
      { key: "className", label: "Class (for students)", type: "select", options: ["", ...CLASSES] },
      { key: "leaveType", label: "Leave Type", type: "select", options: ["Sick", "Casual", "Earned", "Emergency", "Other"] },
      { key: "fromDate", label: "From Date", type: "date", required: true }, { key: "toDate", label: "To Date", type: "date", required: true },
      { key: "reason", label: "Reason", type: "textarea" },
      { key: "approvedBy", label: "Approved / Rejected By" },
      { key: "status", label: "Status", type: "select", options: ["Pending", "Approved", "Rejected"] },
    ] },
  { key: "staffAttendance", label: "Staff Attendance", icon: UserRound, singular: "Staff Attendance", titleKey: "teacherName", subKeys: ["date", "status"],
    cols: ["teacherName", "employeeId", "date", "checkIn", "checkOut", "status", "source", "remarks"],
    fields: [
      { key: "teacherName", label: "Teacher / Staff Name", required: true },
      { key: "employeeId", label: "Employee ID" },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "checkIn", label: "Check In", type: "time" }, { key: "checkOut", label: "Check Out", type: "time" },
      { key: "status", label: "Status", type: "select", options: ["Present", "Absent", "Late", "On Leave", "Half Day"] },
      { key: "source", label: "Source", type: "select", options: ["Manual", "Self"] },
      { key: "remarks", label: "Remarks" },
    ] },
  { key: "homework", label: "Homework", icon: BookMarked, singular: "Homework", titleKey: "title", subKeys: ["className", "subject", "dueDate"],
    cols: ["title", "className", "subject", "teacher", "givenDate", "dueDate", "status"],
    fields: [
      { key: "title", label: "Homework Title", required: true },
      { key: "className", label: "Class", type: "select", options: CLASSES, required: true },
      { key: "subject", label: "Subject", type: "select", options: SUBJECTS },
      { key: "teacher", label: "Teacher" },
      { key: "givenDate", label: "Given Date", type: "date" }, { key: "dueDate", label: "Due Date", type: "date" },
      { key: "description", label: "Details", type: "textarea" },
      { key: "status", label: "Status", type: "select", options: ["Assigned", "Checking", "Completed"] },
    ] },
  { key: "inquiries", label: "Admission Inquiries", icon: UserPlus, singular: "Inquiry", titleKey: "studentName", subKeys: ["className", "status"],
    cols: ["studentName", "parentName", "phone", "className", "source", "followUpDate", "status"],
    fields: [
      { key: "photo", label: "Student Photo", type: "photo" },
      { key: "studentName", label: "Student Name", required: true }, { key: "parentName", label: "Parent Name" },
      { key: "phone", label: "Parent Phone", type: "tel", required: true },
      { key: "className", label: "Class Applying For", type: "select", options: CLASSES },
      { key: "source", label: "How They Heard", type: "select", options: ["Walk-in", "Referral", "Facebook", "Banner", "Website", "Other"] },
      { key: "inquiryDate", label: "Inquiry Date", type: "date" }, { key: "followUpDate", label: "Follow-up Date", type: "date" },
      { key: "notes", label: "Notes", type: "textarea" },
      { key: "status", label: "Status", type: "select", options: ["New", "Contacted", "Visit Scheduled", "Admitted", "Not Interested"] },
    ] },
];

// Every module gets a Portion field + column so wings stay separated.
MODULES.forEach((m) => {
  const shared = SHARED_PORTION_MODULES.has(m.key);
  if (!m.fields.some((f) => f.key === "portion")) {
    m.fields.splice(1, 0, {
      key: "portion", label: "Portion", type: "select",
      options: shared ? ["boys", "girls", "shared"] : ["boys", "girls"],
      required: m.key === "students" || m.key === "teachers",
    });
  }
  if (!m.cols.includes("portion")) m.cols.splice(1, 0, "portion");
});

/* ---------- Roles ----------
   Admin (creates/assigns every role from Users) • Principal •
   Vice Principal • Coordinator (both portions, or one portion
   assigned in Users) • Accountant • Reception • Teacher (own
   account). Salaries/Payroll is Principal-only until the Principal
   approves and forwards it to the Accountant — enforced again when
   records are scoped, whatever the permission matrix says. */
const COORDINATOR_ROLES = ["Coordinator"];
const OFFICE_ROLE_LIST = [
  "Admin", "Principal", "Vice Principal",
  ...COORDINATOR_ROLES, "Accountant", "Reception",
];
const COORDINATOR_MODULES = [
  "dashboard", "alerts", "messages", "students", "teachers", "fees",
  "attendance", "exams", "timetable", "homework", "events",
  "notices", "leaves", "staffAttendance", "inquiries", "reports",
];
const ROLES: Record<string, { modules: string[]; desc: string }> = {
  Admin: { modules: ["dashboard", "alerts", "messages", ...MODULES.map((m) => m.key).filter((k) => k !== "payroll"), "reports", "activity", "trash", "settings"], desc: "Full control (salaries stay with the Principal)" },
  Principal: { modules: ["dashboard", "alerts", "messages", ...MODULES.map((m) => m.key), "reports", "activity"], desc: "All modules, staff attendance, salary approval and reports" },
  "Vice Principal": { modules: ["dashboard", "alerts", "messages", "students", "teachers", "fees", "attendance", "exams", "timetable", "transport", "events", "notices", "leaves", "staffAttendance", "homework", "inquiries", "expenses", "reports", "activity"], desc: "Supports the Principal — staff attendance and expenses report" },
  Coordinator: { modules: COORDINATOR_MODULES, desc: "Both portions, or one portion assigned by Admin in Users" },
  Teacher: { modules: ["dashboard", "alerts", "messages", "students", "fees", "attendance", "exams", "timetable", "homework", "events", "notices", "leaves", "staffAttendance"], desc: "Own in-charge class fees, attendance and teaching-class results" },
  Accountant: { modules: ["dashboard", "alerts", "messages", "students", "fees", "payroll", "accounts", "expenses", "reports"], desc: "Fee challans, approved salaries, expenses, finance reports and teacher messages" },
  Reception: { modules: ["dashboard", "alerts", "messages", "students", "fees", "transport", "inquiries", "notices", "events", "leaves"], desc: "Admissions, fees, front desk and teacher messages" },
};

const DEFAULT_SETTINGS: Record<string, string> = {
  schoolName: "My School", tagline: "Knowledge • Discipline • Character", address: "", phone: "", email: "",
  schoolLogo: "", logoGirls: "", logoBoys: "",
  principalName: "", session: "2026-27", currency: "Rs", theme: "#064e3b", themeName: "emerald-gold", customThemes: "[]", keyboardShortcuts: "{}",
  challanFormat: "1", reportCardFormat: "1", idCardFormat: "8", printFormat: "1", salaryFormat: "1",
  idCardColor: "", idCardTagline: "", idCardValidity: "",
  lateFeePerDay: "50", passingMarks: "40", receiptPrefix: "FEE-", admissionPrefix: "ADM-",
  employeePrefix: "EMP-", employeeStart: "1",
  classes: CLASSES.join(", "), subjects: SUBJECTS.join(", "),
  feeHeads: "Tuition, Admission, Exam, Transport, Other",
  schoolStart: "08:00", schoolEnd: "14:00", workingDays: "Monday to Saturday",
  enabledModules: MODULES.map((m) => m.key).join(","),
  users: "{}",
  darkMode: "auto", pinnedModules: "", rolePermissions: "{}",
  gradingScale: "A+:90, A:80, B:70, C:60, D:50, E:40, F:0",
  attendanceTarget: "90", lowAttendanceThreshold: "75",
  monthlyBudget: "500000", pettyCashLimit: "20000",
  sessions: "2025-26, 2026-27, 2027-28", holidays: "",
  feeReminderTemplate: "Assalam-o-Alaikum, this is a reminder from {school}. Fee of {student} ({class}) for {month} amounting to {amount} is pending. Kindly pay at the school office. Thank you.",
  noticeTemplate: "Dear Parents, {message} - {school}",
  auditLogEnabled: "on", approvalWorkflow: "on",
  allowanceHeads: "House Rent, Medical, Conveyance, Utility",
  deductionHeads: "Income Tax, Provident Fund, Loan Installment, Absent Deduction",
  taxPercent: "0", providentPercent: "0",
  portionBoysName: "Boys Portion", portionGirlsName: "Girls Portion",
  portionBoysEnabled: "on", portionGirlsEnabled: "on",
  defaultPortion: "boys", rolePortions: "{}", sharedTeacherLogin: "off",
  teacherFeeCollect: "off", teacherMarksEntry: "on",
  timetableConflict: "block",
  selfAttendance: "on", checkOutRequired: "off", lateGraceMinutes: "10",
  feeDueDay: "10", holidayDates: "",
  printers: "[]", printerDefaults: "{}",
  modulesVersion: "2",
};

const num = (v: string | undefined) => Number(v || 0) || 0;
export function feeTotal(d: Record<string, string>) {
  return num(d.tuition) + num(d.admission) + num(d.exam) + num(d.transport) + num(d.other) + num(d.lateFee) - num(d.discount) - num(d.concession);
}
let GRADE_SCALE: { grade: string; min: number }[] = [
  { grade: "A+", min: 90 }, { grade: "A", min: 80 }, { grade: "B", min: 70 },
  { grade: "C", min: 60 }, { grade: "D", min: 50 }, { grade: "E", min: 40 }, { grade: "F", min: 0 },
];
function applyGradingScale(raw: string | undefined) {
  const parsed = (raw || "").split(",").map((part) => {
    const [g, m] = part.split(":").map((x) => x.trim());
    return g && m !== undefined && !Number.isNaN(Number(m)) ? { grade: g, min: Number(m) } : null;
  }).filter(Boolean) as { grade: string; min: number }[];
  if (parsed.length >= 2) GRADE_SCALE = parsed.sort((a, b) => b.min - a.min);
}
function gradeOf(pct: number) {
  for (const g of GRADE_SCALE) if (pct >= g.min) return g.grade;
  return GRADE_SCALE[GRADE_SCALE.length - 1]?.grade ?? "F";
}
export function payrollNet(d: Record<string, string>) {
  return num(d.basic) + num(d.allowances) + num(d.bonus) + num(d.overtime)
    - num(d.deductions) - num(d.loanInstallment) - num(d.tax) - num(d.providentFund)
    - num(d.absentDeduction);
}
/* Salary approval state. Legacy slips (created before approval flow)
   that are already Paid count as approved; every other legacy slip
   waits for the Principal, so nothing unapproved reaches Accountant. */
function payrollApproval(d: Record<string, string>): string {
  if (d.approvalStatus) return d.approvalStatus;
  return d.status === "Paid" ? "Approved" : "Pending Principal Approval";
}
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000);
function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const split = (line: string) => {
    const out: string[] = []; let cur2 = ""; let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) { if (ch === '"') { if (line[i + 1] === '"') { cur2 += '"'; i++; } else quoted = false; } else cur2 += ch; }
      else if (ch === '"') quoted = true;
      else if (ch === ",") { out.push(cur2.trim()); cur2 = ""; }
      else cur2 += ch;
    }
    out.push(cur2.trim()); return out;
  };
  const headers = split(lines[0] ?? "");
  return lines.slice(1).map((line) => {
    const vals = split(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = vals[i] ?? ""; });
    return row;
  });
}
function cellValue(rec: Rec, col: string, currency: string, settings: Record<string, string> = {}): string {
  const d = rec.d;
  if (col === "portion") return portionDisplayName(settings, d.portion);
  if (col === "inChargeClasses") {
    const assigned = parseInCharge(d);
    return assigned.length ? assigned.map((e) => inChargeLabel(settings, e)).join(", ") : "No class assigned";
  }
  if (col === "teachingAssignments") {
    const teaching = parseTeaching(d);
    return teaching.length ? teaching.map((e) => teachingLabel(settings, e)).join(", ") : "No teaching class assigned";
  }
  if (col === "loginActive") {
    if (d.hasLogin !== "Yes") return "No login";
    return d.loginActive === "No" ? "Disabled" : "Active";
  }
  if (col === "username") return d.username || "—";
  if (col === "approvalStatus") return payrollApproval(d);
  if (col === "total") return `${currency} ${feeTotal(d).toLocaleString()}`;
  if (col === "balance") return `${currency} ${Math.max(0, feeTotal(d) - num(d.paidAmount)).toLocaleString()}`;
  if (col === "net") return `${currency} ${payrollNet(d).toLocaleString()}`;
  if (col === "percent") { const t = num(d.totalMarks); return t ? `${Math.round((num(d.obtained) / t) * 100)}%` : "—"; }
  if (col === "grade") { const t = num(d.totalMarks); return t ? gradeOf((num(d.obtained) / t) * 100) : "—"; }
  if (["monthlyFee", "salary", "tuition", "paidAmount", "basic", "allowances", "deductions", "monthlyCharges", "amount", "overtime", "loanInstallment", "scholarship", "absentDeduction", "perDaySalary"].includes(col))
    return d[col] ? `${currency} ${num(d[col]).toLocaleString()}` : "—";
  if (col === "days") {
    if (d.fromDate && d.toDate) return String(Math.max(1, daysBetween(d.fromDate, d.toDate) + 1));
  }
  return d[col] || "—";
}
const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
function download(name: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
function toCsv(rows: Record<string, string>[]) {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0] ?? {});
  const esc = (v: string) => `"${(v ?? "").replace(/"/g, '""')}"`;
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k] ?? "")).join(","))].join("\n");
}
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => MONTHS[new Date().getMonth()] ?? "January";

function sampleData(): { module: string; data: string }[] {
  const items: { module: string; data: string }[] = [];
  const push = (module: string, d: Record<string, string>) => items.push({ module, data: JSON.stringify(d) });
  const firstM = ["Ali", "Ahmed", "Bilal", "Usman", "Hamza", "Hassan", "Ibrahim", "Yusuf", "Omar", "Zain", "Arham", "Rayyan"];
  const firstF = ["Fatima", "Ayesha", "Maryam", "Zainab", "Hira", "Iqra", "Noor", "Amna", "Khadija", "Mahnoor", "Areeba", "Eman"];
  const last = ["Khan", "Malik", "Raza", "Shahid", "Iqbal", "Aslam", "Nawaz", "Tariq", "Saleem", "Anwar"];
  const students: Record<string, string>[] = [];
  for (let i = 0; i < 24; i++) {
    const female = i % 2 === 1;
    const cls = CLASSES[2 + (i % 8)] ?? "Class 1";
    const s = {
      portion: female ? "girls" : "boys",
      name: `${female ? firstF[i % 12] : firstM[i % 12]} ${last[i % 10]}`, admissionNo: `ADM-${1001 + i}`,
      className: cls, section: i % 3 === 0 ? "B" : "A", roll: String((i % 12) + 1),
      gender: female ? "Female" : "Male", dob: "2016-05-12", father: `Muhammad ${last[(i + 3) % 10]}`,
      mother: "", phone: `03${String(100000000 + i * 137913).slice(0, 9)}`, address: "Sample Street",
      admissionDate: "2026-04-01", monthlyFee: String(2500 + (i % 8) * 500),
      transportRoute: i % 3 === 0 ? "Route 1 - Main Road" : "", bloodGroup: "B+", siblingName: i === 0 ? "Fatima Malik" : "", scholarship: i % 8 === 0 ? "1000" : "0", previousSchool: "", documents: i % 5 === 4 ? "Pending - B-Form" : "Complete", medicalNotes: "", category: i % 8 === 0 ? "Merit Scholarship" : "Regular", status: "Active",
    };
    students.push(s); push("students", s);
  }
  const teacherNames = ["Sir Imran Shahid", "Miss Saima Tariq", "Sir Naveed Akhtar", "Miss Rabia Khan", "Sir Faisal Mehmood", "Miss Shazia Bibi", "Sir Adnan Raza", "Miss Farah Naz", "Qari Muhammad Bilal", "Ustadha Maryam Siddiqui"];
  const teacherPortions = ["boys", "girls", "boys", "girls", "boys", "girls", "boys", "girls", "boys", "girls"];
  // Sample teachers each get their own login (random password each,
  // stored hashed on the server) and one in-charge class, so individual
  // teacher login can be tested straight after loading sample data.
  const teacherUsernames = ["imran.shahid", "saima.tariq", "naveed.akhtar", "rabia.khan", "faisal.mehmood", "shazia.bibi", "adnan.raza", "farah.naz", "muhammad.bilal", "maryam.siddiqui"];
  // Teaching assignments (class + subject) — deliberately different from
  // the in-charge class for several teachers, so fee scope (in-charge)
  // and result scope (teaching) can be tested separately. Timetable
  // periods below add more teaching classes automatically.
  const teacherTeaching: string[][] = [
    ["boys|Class 5||Mathematics", "boys|Class 1||English"],       // Imran: in-charge Boys Class 1
    ["girls|Class 6||English", "girls|Class 2||Urdu"],            // Saima: in-charge Girls Class 2
    ["boys|Class 7||Science"],                                     // Naveed: in-charge Boys Class 3
    ["girls|Class 8||Mathematics"],                                // Rabia: in-charge Girls Class 4
    ["boys|Class 3||English", "boys|Class 5||Urdu"],              // Faisal: in-charge Boys Class 5
    ["girls|Class 7||Science"],                                    // Shazia: in-charge Girls Class 6
    ["boys|Class 7||Mathematics"],                                 // Adnan: in-charge Boys Class 7
    ["girls|Class 4||English"],                                    // Farah: in-charge Girls Class 8
    ["boys|Class 5||Islamiyat", "boys|Class 3||Islamiyat"],        // Bilal: in-charge Boys Class 9
    ["girls|Class 6||Urdu"],                                       // Maryam: in-charge Girls Class 10
  ];
  teacherNames.forEach((name, i) => push("teachers", {
    portion: teacherPortions[i] ?? "boys",
    name, employeeId: "", subject: i >= 8 ? "Islamiyat" : SUBJECTS[i % SUBJECTS.length] ?? "English",
    qualification: i % 2 ? "M.A, B.Ed" : "M.Sc, B.Ed", phone: `0321${String(1000000 + i * 76543).slice(0, 7)}`,
    email: "", joiningDate: "2023-08-01", salary: String(45000 + i * 5000),
    classTeacherOf: CLASSES[2 + i] ?? "",
    inChargeClasses: JSON.stringify([`${teacherPortions[i] ?? "boys"}|${CLASSES[2 + i] ?? "Class 1"}|`]),
    teachingAssignments: JSON.stringify(teacherTeaching[i] ?? []),
    username: teacherUsernames[i] ?? `teacher${i + 1}`, loginPassword: generatePassword(), loginActive: "Yes",
    address: "", designation: i === 0 ? "Senior Teacher" : "Teacher", department: i >= 8 ? "Islamic Studies" : "Academics", cnic: "", documentExpiry: "", contractExpiry: "", leaveBalance: String(12 - i), appraisal: i % 3 === 0 ? "Excellent" : "Very Good", appraisalNotes: "", bankAccount: `PK36MEZN000${1000 + i}`, status: "Active",
  }));
  students.forEach((s, i) => {
    // Mix of Paid / Partial / Overdue so teacher fee views show every status.
    const feeState = i % 4 === 3 ? "overdue" : i % 4 === 2 ? "partial" : "paid";
    const feeDue = new Date(); feeDue.setDate(feeDue.getDate() + (feeState === "overdue" ? -6 : 5));
    const gross = num(s.monthlyFee) + 500 + (s.transportRoute ? 1500 : 0)
      + (feeState === "overdue" ? 200 : 0) - (i % 7 === 0 ? 500 : 0) - num(s.scholarship);
    push("fees", {
      portion: s.portion ?? "boys",
      studentName: s.name ?? "", className: s.className ?? "", month: thisMonth(), year: String(new Date().getFullYear()),
      tuition: s.monthlyFee ?? "3000", admission: "0", exam: "500", transport: s.transportRoute ? "1500" : "0",
      other: "0", discount: i % 7 === 0 ? "500" : "0", concession: s.scholarship ?? "0",
      lateFee: feeState === "overdue" ? "200" : "0",
      dueDate: feeDue.toISOString().slice(0, 10),
      paidAmount: feeState === "paid" ? String(gross) : feeState === "partial" ? String(Math.floor(gross / 2)) : "0",
      paymentDate: feeState === "overdue" ? "" : today(), method: "Cash",
      status: feeState === "paid" ? "Paid" : feeState === "partial" ? "Partial" : "Unpaid",
    });
    push("attendance", { portion: s.portion ?? "boys", studentName: s.name ?? "", className: s.className ?? "", date: today(), status: i % 9 === 8 ? "Absent" : i % 11 === 10 ? "Late" : "Present", remarks: "" });
    const examSubjects = ["English", "Mathematics", "Science", "Urdu", "Islamiyat"];
    examSubjects.forEach((subject, j) => push("exams", {
      portion: s.portion ?? "boys",
      studentName: s.name ?? "", className: s.className ?? "", examType: "First Term", subject,
      totalMarks: "100", obtained: String(35 + ((i * 7 + j * 13) % 65)), date: today(), remarks: "",
    }));
    // A second, older exam so the teacher Results exam selector has a choice.
    const monthlyDate = new Date(); monthlyDate.setDate(monthlyDate.getDate() - 30);
    examSubjects.slice(0, 2).forEach((subject, j) => push("exams", {
      portion: s.portion ?? "boys",
      studentName: s.name ?? "", className: s.className ?? "", examType: "Monthly Test", subject,
      totalMarks: "50", obtained: String(18 + ((i * 5 + j * 9) % 32)),
      date: monthlyDate.toISOString().slice(0, 10), remarks: "",
    }));
  });
  ["boys", "girls"].forEach((portion) => {
    const wingTeachers = teacherNames.filter((_, ti) => teacherPortions[ti] === portion);
    ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].forEach((day, di) => {
      for (let p = 1; p <= 6; p++) push("timetable", {
        portion,
        className: "Class 5", section: "A", day, period: String(p),
        subject: p === 1 ? "Islamiyat" : SUBJECTS[(di + p) % 7] ?? "English",
        teacher: wingTeachers[(di + p) % Math.max(1, wingTeachers.length)] ?? "", startTime: `${String(7 + p).padStart(2, "0")}:00`,
        endTime: `${String(7 + p).padStart(2, "0")}:45`, room: portion === "girls" ? "Girls Room 5" : "Boys Room 5",
      });
    });
  });
  [["Route 1 - Main Road", "LEA-1234", "Rana Aslam"], ["Route 2 - Canal Side", "LEA-5678", "Ch. Bashir"], ["Route 3 - Old City", "LEA-9012", "Malik Ramzan"]].forEach(([routeName, vehicleNo, driver], i) =>
    push("transport", { portion: ["boys", "girls", "shared"][i] ?? "shared", routeName: routeName ?? "", vehicleNo: vehicleNo ?? "", driver: driver ?? "", driverPhone: "0300-1234567", stops: "Main Chowk, Market, Masjid Road, School Gate", capacity: "30", assignedStudents: String(18 + i * 4), monthlyCharges: "1500", status: "Active" }));
  teacherNames.forEach((name, i) => push("payroll", {
    portion: teacherPortions[i] ?? "boys",
    teacherName: name, employeeId: "", month: thisMonth(), year: String(new Date().getFullYear()), basic: String(45000 + i * 5000),
    allowances: "5000", bonus: i === 0 ? "3000" : "0", deductions: "1000",
    overtime: i % 3 === 0 ? "4000" : "0", loanBalance: i === 1 ? "60000" : "0", loanInstallment: i === 1 ? "10000" : "0",
    tax: "1500", providentFund: "2000", bankAccount: `PK36MEZN000${1000 + i}`,
    workingDays: "22", absentDays: i % 4 === 3 ? "1" : "0",
    perDaySalary: String(Math.round((45000 + i * 5000) / 22)),
    absentDeduction: i % 4 === 3 ? String(Math.round((45000 + i * 5000) / 22)) : "0",
    approvalStatus: i % 3 === 2 ? "Pending Principal Approval" : "Approved",
    approvedBy: i % 3 === 2 ? "" : "Principal",
    paymentDate: i % 3 === 2 ? "" : today(), method: "Bank",
    paidBy: i % 3 === 2 ? "" : "Accountant", status: i % 3 === 2 ? "Pending" : "Paid",
  }));
  // Other staff (peon) — no teacher login, but staff attendance +
  // salary work the same.
  push("teachers", {
    portion: "boys", name: "Muhammad Ramzan (Peon)", employeeId: "", subject: "",
    qualification: "Matric", phone: "03001234567", email: "", joiningDate: "2024-01-15",
    salary: "32000", classTeacherOf: "", inChargeClasses: "[]", teachingAssignments: "[]",
    username: "", loginPassword: "", loginActive: "No",
        address: "", designation: "Peon", department: "Support Staff", cnic: "",
    documentExpiry: "", contractExpiry: "", leaveBalance: "12", appraisal: "Good",
    appraisalNotes: "", bankAccount: "", status: "Active",
  });
  push("staffAttendance", {
    portion: "boys", teacherName: "Muhammad Ramzan (Peon)", teacherId: "", employeeId: "",
    date: today(), checkIn: "07:30", checkOut: "15:00",
    status: "Present", source: "Self", remarks: "",
  });
  // Expenses (Accountant portion)
  [["Electricity Bill", "Utilities", "28500", "WAPDA", "Bank", "BILL-2201"],
   ["Stationery Purchase", "Stationery", "9400", "City Book Depot", "Cash", "INV-118"],
   ["Van Diesel", "Transport Fuel", "18000", "PSO Petrol Pump", "Cash", "FUEL-77"],
   ["Classroom Paint", "Maintenance", "15000", "Ustad Kareem", "Cash", ""],
   ["Cleaning Supplies", "Cleaning", "4200", "General Store", "Cash", "GS-309"],
   ["Sports Day Prizes", "Events", "6500", "Trophy House", "Online", "TH-12"],
  ].forEach(([title, category, amount, paidTo, method, receiptNo], i) =>
    push("expenses", {
      portion: ["shared", "boys", "shared", "girls", "shared", "shared"][i] ?? "shared",
      title: title ?? "", category: category ?? "Other", amount: amount ?? "0",
      date: today(), paidTo: paidTo ?? "", method: method ?? "Cash",
      receiptNo: receiptNo ?? "", notes: "", status: i === 5 ? "Pending" : "Paid",
    }));
  // Accounts ledger
  [["Fee Collection - Counter", "Income", "Fee Collection", "185000"], ["Admission Fees", "Income", "Admission", "45000"],
   ["Donation for Library", "Income", "Donation", "20000"], ["School Building Rent", "Expense", "Rent", "120000"],
   ["Electricity Bill", "Expense", "Utilities", "28500"], ["Stationery Purchase", "Expense", "Stationery", "9400"],
   ["Petty Cash - Office", "Expense", "Petty Cash", "3500"], ["Van Diesel", "Expense", "Transport Fuel", "18000"],
   ["Classroom Paint Maintenance", "Expense", "Maintenance", "15000"]].forEach(([title, type, category, amount], i) =>
    push("accounts", { portion: ["boys", "girls", "shared"][i % 3] ?? "shared", title: title ?? "", type: type ?? "Expense", category: category ?? "Other", amount: amount ?? "0", date: today(), method: i % 2 ? "Bank" : "Cash", paidTo: "", voucherNo: `VCH-${101 + i}`, notes: "", status: "Cleared" }));
  // Events + notices
  const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  [["First Term Exams", "Exam", 12], ["Parent Teacher Meeting", "Parent Meeting", 5], ["Annual Sports Day", "Sports Day", 20],
   ["Science Exhibition", "Competition", 9], ["Staff Meeting", "Staff Meeting", 2]].forEach(([title, eventType, n]) =>
    push("events", { portion: "shared", title: String(title), eventType: String(eventType), date: inDays(Number(n)), endDate: inDays(Number(n)), time: "09:00", className: "", venue: "School Hall", organizer: "Principal Office", description: "", status: "Scheduled" }));
  push("notices", { portion: "shared", title: "Fee Submission Reminder", audience: "Parents", date: today(), expiryDate: inDays(10), priority: "Important", message: "Kindly submit this month fee before the due date to avoid late fee.", status: "Published" });
  push("notices", { portion: "shared", title: "Sports Day Trials", audience: "Students", date: today(), expiryDate: inDays(7), priority: "Normal", message: "Sports trials will be held during games period this week.", status: "Published" });
  push("notices", { portion: "shared", title: "Staff Meeting on Friday", audience: "Teachers", date: today(), expiryDate: inDays(4), priority: "Urgent", message: "All teachers must attend the staff meeting after school hours.", status: "Published" });
  push("notices", { portion: "shared", title: "Quran Memorization Competition", audience: "Students", date: today(), expiryDate: inDays(9), priority: "Important", message: "Students should prepare their assigned Surah for the competition.", status: "Published" });
  // Leaves
  push("leaves", { portion: teacherPortions[1] ?? "girls", applicantName: teacherNames[1] ?? "", applicantType: "Teacher", className: "", leaveType: "Casual", fromDate: inDays(3), toDate: inDays(4), reason: "Family function", approvedBy: "", status: "Pending" });
  push("leaves", { portion: students[2]?.portion ?? "boys", applicantName: students[2]?.name ?? "", applicantType: "Student", className: students[2]?.className ?? "", leaveType: "Sick", fromDate: today(), toDate: inDays(1), reason: "Fever", approvedBy: "", status: "Pending" });
  push("leaves", { portion: teacherPortions[3] ?? "girls", applicantName: teacherNames[3] ?? "", applicantType: "Teacher", className: "", leaveType: "Sick", fromDate: inDays(-2), toDate: inDays(-2), reason: "Flu", approvedBy: "Principal", status: "Approved" });
  // Staff attendance
  teacherNames.forEach((name, i) => {
    const status = i % 7 === 6 ? "Absent" : i % 5 === 4 ? "Late" : "Present";
    push("staffAttendance", {
      portion: teacherPortions[i] ?? "boys", teacherName: name, teacherId: "", employeeId: "",
      date: today(),
      checkIn: status === "Absent" ? "" : status === "Late" ? "08:20" : "07:55",
      checkOut: status === "Absent" ? "" : "14:05",
      status, source: "Self", remarks: "",
    });
  });
  // Homework
  [["Chapter 4 Exercise Questions", "Mathematics", "boys"], ["Read Unit 6 and write summary", "English", "girls"], ["Draw and label plant parts", "Science", "boys"], ["Urdu essay - Mera School", "Urdu", "girls"], ["Memorize Surah Al-Fil with translation", "Islamiyat", "boys"], ["Write 10 Hadith on good manners", "Islamiyat", "girls"]].forEach(([title, subject, portion], i) =>
    push("homework", { portion: portion ?? "shared", title: title ?? "", className: CLASSES[4 + (i % 4)] ?? "Class 5", subject: subject ?? "English", teacher: teacherNames.find((_, ti) => teacherPortions[ti] === portion) ?? "", givenDate: today(), dueDate: inDays(2), description: "Complete in notebook.", status: "Assigned" }));
  // Admission inquiries
  [["Hassan Raza", "Muhammad Raza", "Class 1"], ["Areeba Shahid", "Shahid Mehmood", "Class 6"], ["Ibrahim Tariq", "Tariq Aziz", "Nursery"], ["Noor Fatima", "Aslam Khan", "Class 9"]].forEach(([studentName, parentName, className], i) =>
    push("inquiries", { portion: ["boys", "girls", "boys", "girls"][i] ?? "girls", studentName: studentName ?? "", parentName: parentName ?? "", phone: `0300${String(2000000 + i * 34567).slice(0, 7)}`, className: className ?? "Class 1", source: ["Walk-in", "Referral", "Facebook", "Banner"][i] ?? "Walk-in", inquiryDate: today(), followUpDate: inDays(2 + i), notes: "Interested in admission.", status: ["New", "Contacted", "Visit Scheduled", "New"][i] ?? "New" }));
  // Linked teacher accounts: sample messages both ways so the
  // Admin/Principal <-> Teacher inbox can be tested immediately.
  // (Sample timetable periods above are assigned to the sample
  // teachers, so each teacher login also gets a timetable
  // notification and sees the periods in My Timetable.)
  push("messages", {
    portion: "boys", direction: "office-to-teacher", category: "Instruction",
    teacherId: "", teacherName: teacherNames[0] ?? "", username: teacherUsernames[0] ?? "", employeeId: "",
    fromRole: "Principal", fromName: "Principal",
    title: "Class 1 attendance and fee follow-up",
    body: "Please mark Class 1 attendance before 9 AM and remind parents of pending fees this week. Reply here if you need any help.",
    status: "Unread", requestStatus: "", threadId: "sample-thread-imran",
    createdAt: new Date().toISOString(), readAt: "", ackAt: "",
  });
  push("messages", {
    portion: "girls", direction: "teacher-to-office", category: "Timetable Change Request",
    teacherId: "", teacherName: teacherNames[1] ?? "", username: teacherUsernames[1] ?? "", employeeId: "",
    fromRole: "Teacher", fromName: teacherNames[1] ?? "",
    title: "Request to swap Friday last period",
    body: "Assalam-o-Alaikum, I have a family commitment on Friday. Kindly swap my Friday last period with another teacher, or allow me to take it earlier. Thank you.",
    status: "Unread", requestStatus: "Pending", threadId: "sample-thread-saima",
    createdAt: new Date().toISOString(), readAt: "", ackAt: "",
  });
  push("messages", {
    portion: "boys", direction: "office-to-teacher", category: "Notice",
    teacherId: "", teacherName: teacherNames[8] ?? "", username: teacherUsernames[8] ?? "", employeeId: "",
    fromRole: "Admin", fromName: "Admin",
    title: "Quran competition preparation",
    body: "Please prepare your students for the Quran Memorization Competition and share the final list in this thread.",
    status: "Unread", requestStatus: "", threadId: "sample-thread-bilal",
    createdAt: new Date().toISOString(), readAt: "", ackAt: "",
  });
  return items;
}

const FORMAT_NAMES = ["Classic", "Modern Band", "Bordered Royal", "Minimal Clean", "Bold Header"];
const FORMAT_COLORS = ["#065f46", "#1e40af", "#7c2d12", "#334155", "#9d174d"];
/* Student ID cards keep the 5 print formats above and add 4 card
   formats: 6 Classic Portrait, 7 Classic Landscape, 8 Modern
   Portrait, 9 Modern Landscape — all with school logo + school name.
   Default format, card colour, tagline and validity text are
   controlled from Settings → Print Formats. */
const ID_FORMAT_NAMES = [...FORMAT_NAMES,
  "Classic Portrait", "Classic Landscape", "Modern Portrait", "Modern Landscape"];
const ID_FORMAT_COLORS = [...FORMAT_COLORS, "#065f46", "#065f46", "#1d4ed8", "#1d4ed8"];
/* ---------- Printer profiles (Settings → Printers) ----------
   Saved in settings as JSON: `printers` (array of profiles) and
   `printerDefaults` (document kind -> printer id). A profile remembers
   the printer name/type, paper size, copies and margins, and print
   files apply them via @page size/margin and repeated copies. Print
   buttons open the print dialog straight away (openPrintDialog) with
   the default profile for that document auto-selected; the printer
   connected to the computer appears in the dialog by itself. The
   browser cannot silently print without that dialog. */
type PrinterProfile = {
  id: string; name: string; type: string; paper: string;
  copies: number; margin: number; isDefault: boolean;
  /* Set when the printer was connected with the browser's USB
     permission (WebUSB, Settings → Printers → Connect Printer). */
  connection?: string; usbVendorId?: number; usbProductId?: number;
};
/* WebUSB (Chrome/Edge on a computer): after the user gives
   permission in the browser's own device picker, the page receives
   ONLY the USB device the user selected — a website can never see
   the list of all Windows printers by itself. Normal/network A4
   printers are chosen in the print dialog instead, where the
   connected printer appears automatically. */
type UsbPrinterDevice = {
  productName?: string; manufacturerName?: string;
  vendorId?: number; productId?: number; serialNumber?: string;
};
type UsbApi = {
  requestDevice: (options: { filters: { classCode?: number }[] }) => Promise<UsbPrinterDevice>;
  getDevices: () => Promise<UsbPrinterDevice[]>;
};
function usbApi(): UsbApi | undefined {
  if (typeof navigator === "undefined") return undefined;
  const usb = (navigator as Navigator & { usb?: UsbApi }).usb;
  return usb && typeof usb.requestDevice === "function" ? usb : undefined;
}
function usbDeviceName(device: UsbPrinterDevice): string {
  const product = (device.productName || "").trim();
  const maker = (device.manufacturerName || "").trim();
  if (product && maker && !product.toLowerCase().includes(maker.toLowerCase())) {
    return `${maker} ${product}`;
  }
  return product || maker || "USB Printer";
}
function usbPrinterId(device: UsbPrinterDevice): string {
  const tail = (device.serialNumber || usbDeviceName(device))
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `usb-${device.vendorId ?? 0}-${device.productId ?? 0}-${tail || "printer"}`;
}
const PRINTER_TYPES = ["Thermal", "A4", "ID Card Printer", "Other"];
const PAPER_SIZES = ["A4", "A5", "Letter", "Card", "Thermal 80mm"];
/* Student ID card physical print size: exactly 3.2 x 2.1 inch
   (landscape); portrait formats print 2.1 x 3.2 inch. */
const ID_CARD_W_IN = 3.2;
const ID_CARD_H_IN = 2.1;
const ID_CARD_SIZE_LABEL = "3.2 \u00d7 2.1 inch";
function idCardLandscape(format: number): boolean {
  return format !== 6 && format !== 8;
}
function paperLabel(paper: string): string {
  return paper === "Card" ? `Card (${ID_CARD_SIZE_LABEL})` : paper;
}
const PRINT_DOCS = [
  { kind: "challan", label: "Fee Challan" },
  { kind: "reportcard", label: "Report Card" },
  { kind: "idcard", label: "Student ID Card" },
  { kind: "salary", label: "Salary Slip" },
  { kind: "report", label: "Reports" },
];
/* Permanent print formats: the format is selected ONCE in
   Settings → Print Formats only, saved permanently into these
   Settings keys, and every print preview shows ONLY that selected
   format — the other formats are not shown in previews at all. */
const FORMAT_SETTING_KEY: Record<string, string> = {
  challan: "challanFormat", reportcard: "reportCardFormat",
  idcard: "idCardFormat", idcards: "idCardFormat",
  salary: "salaryFormat", report: "printFormat", timetable: "printFormat",
};
/* Fee challan always prints 3 copies side by side on one A4 page. */
const CHALLAN_COPIES = ["School Copy", "Parent Copy", "Record Copy"];
function parsePrinters(settings: Record<string, string>): PrinterProfile[] {
  try {
    const raw = JSON.parse(settings.printers || "[]") as Partial<PrinterProfile>[];
    if (!Array.isArray(raw)) return [];
    return raw.filter((x) => x && typeof x.name === "string" && x.name.trim()).map((x, i) => ({
      id: String(x.id || `printer-${i + 1}`),
      name: String(x.name).trim(),
      type: PRINTER_TYPES.includes(String(x.type)) ? String(x.type) : "A4",
      paper: PAPER_SIZES.includes(String(x.paper)) ? String(x.paper) : "A4",
      copies: Math.min(20, Math.max(1, Math.round(Number(x.copies) || 1))),
      margin: Math.min(25, Math.max(0, Math.round(Number.isFinite(Number(x.margin)) ? Number(x.margin) : 10))),
      isDefault: x.isDefault === true,
      connection: x.connection === "USB" ? "USB" : undefined,
      usbVendorId: x.usbVendorId != null && Number.isFinite(Number(x.usbVendorId)) ? Number(x.usbVendorId) : undefined,
      usbProductId: x.usbProductId != null && Number.isFinite(Number(x.usbProductId)) ? Number(x.usbProductId) : undefined,
    }));
  } catch { return []; }
}
function parsePrinterDefaults(settings: Record<string, string>): Record<string, string> {
  try {
    const raw = JSON.parse(settings.printerDefaults || "{}") as Record<string, string>;
    return raw && typeof raw === "object" ? raw : {};
  } catch { return {}; }
}
function printerForDoc(settings: Record<string, string>, kind: string): PrinterProfile | undefined {
  const printers = parsePrinters(settings);
  const docKind = kind === "idcards" ? "idcard" : kind === "timetable" ? "report" : kind;
  const wanted = parsePrinterDefaults(settings)[docKind];
  return printers.find((x) => x.id === wanted)
    ?? printers.find((x) => x.isDefault) ?? printers[0];
}
function paperPageSize(paper: string): string {
  return paper === "A5" ? "A5" : paper === "Letter" ? "Letter"
    : paper === "Card" ? `${ID_CARD_W_IN}in ${ID_CARD_H_IN}in`
    : paper === "Thermal 80mm" ? "80mm 297mm" : "A4";
}
function paperWidthPx(paper: string): number {
  return paper === "A5" ? 559 : paper === "Letter" ? 816
    : paper === "Card" ? Math.round(ID_CARD_W_IN * 96)
    : paper === "Thermal 80mm" ? 340 : 794;
}
function printerSummary(printer?: PrinterProfile): string {
  return printer
    ? `${printer.name}${printer.connection === "USB" ? " (USB)" : ""} • ${printer.type} • ${paperLabel(printer.paper)} • ${printer.copies} cop${printer.copies === 1 ? "y" : "ies"} • ${printer.margin}mm margins`
    : "No printer profile selected — browser defaults (A4, 1 copy)";
}
type PrintPageOpts = { pageSize?: string; copies?: number; margin?: number };
/* Fee challan page: one A4 landscape page holding the School /
   Parent / Record copies side by side, so the printer profile's
   copies are not repeated again (that would print 6/9 copies);
   its margins still apply, capped so all 3 copies fit. */
function challanPageOpts(printer?: PrinterProfile): PrintPageOpts {
  return { pageSize: "A4 landscape", copies: 1, margin: Math.min(printer?.margin ?? 8, 10) };
}
function pageOptsFor(kind: string, printer?: PrinterProfile, format?: number): PrintPageOpts | undefined {
  if (kind === "challan") return challanPageOpts(printer);
  if (kind === "idcard") {
    const landscape = idCardLandscape(format ?? 9);
    /* Dedicated card printer: the page itself is the card, no margins.
       On a normal A4 printer the card still prints at exactly
       3.2 x 2.1 inch in the middle of the A4 page. */
    if (printer?.paper === "Card" || printer?.type === "ID Card Printer") {
      return {
        pageSize: landscape ? `${ID_CARD_W_IN}in ${ID_CARD_H_IN}in` : `${ID_CARD_H_IN}in ${ID_CARD_W_IN}in`,
        copies: printer?.copies ?? 1, margin: 0,
      };
    }
    return { pageSize: "A4", copies: printer?.copies ?? 1, margin: Math.min(printer?.margin ?? 10, 12) };
  }
  if (kind === "idcards") {
    /* Whole-class sheet always on A4 so every card keeps its exact
       3.2 x 2.1 inch size with cut lines between cards. */
    return { pageSize: "A4", copies: printer?.copies ?? 1, margin: Math.min(printer?.margin ?? 10, 10) };
  }
  if (kind === "timetable") {
    return { pageSize: printer?.paper === "Letter" ? "Letter landscape" : "A4 landscape",
      copies: printer?.copies ?? 1, margin: Math.min(printer?.margin ?? 10, 10) };
  }
  return undefined;
}
/* Wraps print HTML in a full file applying the printer profile:
   @page paper size + margins, and the document repeated for copies. */
function wrapPrintHtml(title: string, bodyHtml: string, printer?: PrinterProfile, opts?: PrintPageOpts): string {
  const copies = Math.min(20, Math.max(1, opts?.copies ?? printer?.copies ?? 1));
  const margin = opts?.margin ?? printer?.margin ?? 10;
  const size = opts?.pageSize ?? paperPageSize(printer?.paper ?? "A4");
  const narrow = printer?.paper === "Thermal 80mm" && !opts?.pageSize
    ? "max-width:72mm;margin:0 auto;" : "";
  const pages = Array.from({ length: copies }, (_, i) =>
    `<div class="print-copy"${i < copies - 1 ? ' style="break-after:page;page-break-after:always"' : ""}>${bodyHtml}</div>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>`
    + `<style>@page{size:${size};margin:${margin}mm}`
    + `*{box-sizing:border-box}html,body{margin:0;padding:0}`
    + `body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;`
    + `-webkit-print-color-adjust:exact;print-color-adjust:exact}`
    + `img{max-width:100%}table{border-collapse:collapse;width:100%}`
    + `thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}`
    + `.print-copy{${narrow}}`
    + `@media print{.print-copy:last-child{break-after:auto;page-break-after:auto}}`
    + `</style></head><body>${pages}`
    /* Wait for logo/student photos, then open the dialog once —
       printing before images load gave blank logo/photo boxes. */
    + `<script>(function(){var done=false;function go(){if(done)return;done=true;`
    + `window.focus();window.print();}`
    + `window.addEventListener("afterprint",function(){try{if(window.parent&&window.parent!==window)window.parent.postMessage("school-print-done","*")}catch(e){}});`
    + `function ready(){var imgs=[].slice.call(document.images||[]);`
    + `var waits=imgs.filter(function(i){return !i.complete}).map(function(i){`
    + `return new Promise(function(r){i.onload=r;i.onerror=r})});`
    + `Promise.race([Promise.all(waits),new Promise(function(r){setTimeout(r,1800)})])`
    + `.then(function(){setTimeout(go,120)})}`
    + `if(document.readyState==="complete")ready();else window.addEventListener("load",ready);`
    + `setTimeout(go,3500);})()</`
    + `script></body></html>`;
}
function docPrintHtml(settings: Record<string, string>, kind: string, title: string, bodyHtml: string): string {
  const printer = printerForDoc(settings, kind);
  return wrapPrintHtml(title, bodyHtml, printer, pageOptsFor(kind, printer));
}
/* Print buttons open the print dialog straight away IN THE SAME TAB:
   the document is loaded into a hidden full-size iframe on this page
   and the dialog opens over the current screen — no new tab/window
   ever opens, and closing the dialog returns to the same screen.
   The Settings default printer profile's paper size, copies and
   margins are already applied, and the printer connected to this
   computer appears in the dialog by itself — just press Print.
   Honest limit: browsers never let a website silently auto-detect
   and print to a printer without that dialog, for safety.
   Returns false only if the iframe route fails, so the caller can
   fall back to downloading the print file. */
function openPrintDialog(html: string): boolean {
  try {
    document.getElementById("school-print-frame")?.remove();
    const frame = document.createElement("iframe");
    frame.id = "school-print-frame";
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("title", "Print");
    /* Full-size but invisible: a tiny frame squeezes the page in
       some browsers, a visible one would cover the app. */
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;visibility:hidden;z-index:-1";
    frame.srcdoc = html;
    /* The print file's own script opens the dialog once images are
       ready — do not call print() here as well (double dialog).
       It posts "school-print-done" after the dialog closes so the
       frame is cleaned up and the same screen is back in front. */
    const cleanup = () => { window.removeEventListener("message", onDone); frame.remove(); };
    const onDone = (e: MessageEvent) => {
      if (e.data === "school-print-done") window.setTimeout(cleanup, 400);
    };
    window.addEventListener("message", onDone);
    frame.onload = () => {
      try { frame.contentWindow?.focus(); } catch { /* focus is optional */ }
    };
    document.body.appendChild(frame);
    if (!frame.contentWindow) { cleanup(); return false; }
    window.setTimeout(cleanup, 180000);
    return true;
  } catch {
    return false;
  }
}


/* Printable file with every challan of a month/scope. Each student
   gets ONE A4 landscape page with 3 copies side by side — School
   Copy, Parent Copy, Record Copy — separated by dashed cut lines,
   in the permanent challan format saved in Settings. */
function challansPrintHtml(settings: Record<string, string>, cur: string, list: Rec[]): string {
  const format = num(settings.challanFormat) || 1;
  const color = FORMAT_COLORS[format - 1] ?? "#065f46";
  const pages = list.map((f, pageIndex) => {
    const d = f.d;
    const logo = logoFor(settings, d.portion);
    const row = (k: string, v: string) =>
      `<div style="display:flex;justify-content:space-between;gap:8px;padding:3.5px 0;border-bottom:1px dotted #ccc;font-size:12px"><span style="opacity:.75">${escapeHtml(k)}</span><strong style="text-align:right">${escapeHtml(v || "—")}</strong></div>`;
    const copyHtml = (label: string) => `
    <div style="flex:1;min-width:0;background:${format === 3 ? "#fffdf5" : "#fff"};color:#111;overflow:hidden;border-radius:10px;padding:${format === 5 ? "0" : "14px 16px"};${format === 3 ? `border:4px double ${color}` : format === 2 ? `border:1px solid ${color};border-top:12px solid ${color}` : `border:2px solid ${color}`};${format === 4 ? "font-family:Georgia,serif" : ""}">
      <div style="${format === 5 ? `background:${color};color:#fff;padding:12px 14px 10px;` : `border-bottom:2px solid ${color};padding-bottom:8px;margin-bottom:10px;`}text-align:center">
        ${logo ? `<img src="${logo}" alt="School logo" style="width:52px;height:52px;object-fit:contain;margin:0 auto 4px;display:block;background:#fff;border-radius:8px;padding:3px" />` : ""}
        <div style="font-size:18px;font-weight:800;line-height:1.15">${escapeHtml(settings.schoolName || "School")}</div>
        ${settings.tagline ? `<div style="font-size:10.5px;opacity:.85">${escapeHtml(settings.tagline)}</div>` : ""}
        <div style="font-size:13px;font-weight:700;margin-top:6px;letter-spacing:1px;${format === 5 ? "" : `color:${color}`}">FEE CHALLAN • Session ${escapeHtml(settings.session || "")}</div>
        <div style="display:inline-block;font-size:12px;font-weight:800;letter-spacing:1px;margin-top:6px;padding:3px 12px;border-radius:999px;${format === 5 ? "background:#fff;color:#111" : `background:${color};color:#fff`}">${label.toUpperCase()}</div>
        <div style="font-size:11.5px;font-weight:800;margin-top:5px">${escapeHtml(portionDisplayName(settings, d.portion))}</div>
      </div>
      <div style="${format === 5 ? "padding:12px 16px 14px" : ""}">
      ${row("Challan No", `${settings.receiptPrefix || "FEE-"}${f.id}`)}
      ${row("Student", d.studentName ?? "")}${row("Class", d.className ?? "")}
      ${row("Fee Month", `${d.month ?? ""} ${d.year ?? ""}`)}${row("Due Date", d.dueDate ?? "")}
      <div style="height:7px"></div>
      ${row("Tuition Fee", `${cur} ${num(d.tuition).toLocaleString()}`)}
      ${num(d.admission) ? row("Admission Fee", `${cur} ${num(d.admission).toLocaleString()}`) : ""}
      ${num(d.exam) ? row("Exam Fee", `${cur} ${num(d.exam).toLocaleString()}`) : ""}
      ${num(d.transport) ? row("Transport Fee", `${cur} ${num(d.transport).toLocaleString()}`) : ""}
      ${num(d.other) ? row("Other Charges", `${cur} ${num(d.other).toLocaleString()}`) : ""}
      ${num(d.lateFee) ? row("Late Fee", `${cur} ${num(d.lateFee).toLocaleString()}`) : ""}
      ${num(d.discount) ? row("Discount", `- ${cur} ${num(d.discount).toLocaleString()}`) : ""}
      ${num(d.concession) ? row("Concession", `- ${cur} ${num(d.concession).toLocaleString()}`) : ""}
      ${num(d.totalInstallments) > 1 ? row("Installment", `${d.installmentNo || 1} of ${d.totalInstallments}`) : ""}
      <div style="display:flex;justify-content:space-between;padding:8px 0;font-size:15px;font-weight:800;color:${color}"><span>Total Payable</span><span>${cur} ${feeTotal(d).toLocaleString()}</span></div>
      ${row("Paid", `${cur} ${num(d.paidAmount).toLocaleString()}`)}
      ${row("Balance", `${cur} ${Math.max(0, feeTotal(d) - num(d.paidAmount)).toLocaleString()}`)}
      ${row("Status", d.status ?? "")}
      <div style="display:flex;justify-content:space-between;font-size:11px;margin-top:22px;opacity:.85"><span>Received by</span><span>Sign ____________</span></div>
      <p style="font-size:10px;opacity:.7;margin-top:10px">Please pay before the due date. This is a computer generated challan.</p>
      </div>
    </div>`;
    const cutLine = `<div aria-hidden="true" style="position:relative;border-left:2px dashed #888;margin:4px 7px"><span style="position:absolute;top:-4px;left:-8px;font-size:12px;background:#fff;padding:0 1px">✂</span></div>`;
    return `<div style="display:flex;width:100%;height:100%;box-sizing:border-box;${pageIndex < list.length - 1 ? "break-after:page;page-break-after:always;" : ""}background:#fff">`
      + CHALLAN_COPIES.map((label) => copyHtml(label)).join(cutLine)
      + `</div>`;
  }).join("");
  return docPrintHtml(settings, "challan", "Fee Challans", pages);
}


/* ---------- Student ID card (all 9 formats) ----------
   Classic / Modern x Portrait / Landscape plus formats 1-5.
   Every card prints at exactly 3.2 x 2.1 inch (landscape) or
   2.1 x 3.2 inch (portrait, formats 6 and 8) — on a card printer
   and on the whole-class A4 sheet alike. School logo + name,
   student photo, class/section, portion, roll, admission no,
   father name, parent mobile, blood group, session, validity. */
function StudentIdCard({ rec, settings, format }: {
  rec: Rec; settings: Record<string, string>; format: number;
}) {
  const d = rec.d;
  const landscape = idCardLandscape(format);
  const modern = format === 2 || format === 5 || format === 8 || format === 9;
  /* Portion colours: Boys card blue, Girls card pink — in every
     format, Modern Landscape/Portrait included. Unassigned falls
     back to the Settings ID card colour. */
  const portionKey = normalizePortion(d.portion);
  const color = portionKey === "boys" ? "#1e40af"
    : portionKey === "girls" ? "#9d174d"
    : (settings.idCardColor || "").trim()
      || ID_FORMAT_COLORS[format - 1] || settings.theme || "#065f46";
  const tint = portionKey === "boys" ? "#dbeafe"
    : portionKey === "girls" ? "#fce7f3" : "#ffffff";
  const logo = logoFor(settings, d.portion);
  const tagline = (settings.idCardTagline || "").trim() || settings.tagline || "";
  const validity = (settings.idCardValidity || "").trim()
    || `Valid for Session ${settings.session || ""}`;
  const initials = (d.name ?? "?").split(/\s+/).filter(Boolean)
    .map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  const portion = portionDisplayName(settings, d.portion);
  const rows: [string, string][] = [
    ["Class", `${d.className || "\u2014"}${d.section ? ` - ${d.section}` : ""}`],
    ["Roll No", d.roll || "\u2014"],
    ["Admission No", d.admissionNo || "\u2014"],
    ["Father", d.father || "\u2014"],
    ["Parent Mobile", d.phone || "\u2014"],
    ["Blood / Session", `${d.bloodGroup || "\u2014"} / ${settings.session || "\u2014"}`],
  ];
  const studentPhoto = studentPhotoOf(d);
  const photoW = landscape ? "0.72in" : "0.78in";
  const photoH = landscape ? "0.9in" : "0.94in";
  const photo = studentPhoto ? (
    <img src={studentPhoto} alt={`Photo of ${d.name || "student"}`} style={{
      width: photoW, height: photoH, flexShrink: 0, boxSizing: "border-box",
      borderRadius: modern ? 8 : 4, objectFit: "cover", display: "block",
      border: `1.5px solid ${color}`, background: "#fff",
    }} />
  ) : (
    <div style={{
      width: photoW, height: photoH, flexShrink: 0, boxSizing: "border-box",
      borderRadius: modern ? 8 : 4, background: modern
        ? `linear-gradient(150deg, ${color}, ${color}b3)` : "#f1f5f9",
      border: modern ? "none" : `1.5px solid ${color}`,
      color: modern ? "#fff" : color, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", gap: 1,
    }}>
      <span style={{ fontSize: 17, fontWeight: 800, lineHeight: 1 }}>{initials}</span>
      <span style={{ fontSize: 5.5, fontWeight: 700, letterSpacing: 0.6, opacity: 0.85 }}>STUDENT PHOTO</span>
    </div>
  );
  const detailRows = (
    <div style={{ flex: 1, minWidth: 0 }}>
      {rows.map(([k, v]) => (
        <div key={k} style={{
          display: "flex", justifyContent: "space-between", gap: 5,
          padding: "1.1px 0", fontSize: landscape ? 7.6 : 7.4, lineHeight: 1.25,
          borderBottom: "1px dotted #cbd5e1",
        }}>
          <span style={{ opacity: 0.65, whiteSpace: "nowrap" }}>{k}</span>
          <strong style={{ textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v}</strong>
        </div>
      ))}
    </div>
  );
  const logoBox = logo ? (
    <img src={logo} alt={`${settings.schoolName} logo`} style={{
      width: "0.34in", height: "0.34in", objectFit: "contain", flexShrink: 0,
      background: "#fff", borderRadius: 5, padding: 1, boxSizing: "border-box", display: "block",
    }} />
  ) : (
    <div style={{
      width: "0.34in", height: "0.34in", flexShrink: 0, boxSizing: "border-box",
      borderRadius: modern ? 5 : "50%",
      background: modern ? "rgba(255,255,255,0.22)" : "#fff",
      border: modern ? "none" : `1.5px solid ${color}`,
      color: modern ? "#fff" : color, display: "flex", alignItems: "center",
      justifyContent: "center", fontSize: 12, fontWeight: 800,
    }}>{(settings.schoolName || "S").slice(0, 1)}</div>
  );
  const header = (
    <div style={{
      display: "flex", alignItems: "center", gap: 6, flexShrink: 0,
      padding: landscape ? "4px 8px" : "5px 7px 4px",
      background: modern ? `linear-gradient(120deg, ${color}, ${color}cc)` : tint,
      color: modern ? "#fff" : "#111",
      borderBottom: modern ? "none" : `2px double ${color}`,
      fontFamily: modern ? "system-ui, sans-serif" : "Georgia, serif",
    }}>
      {logoBox}
      <div style={{ flex: 1, minWidth: 0, textAlign: landscape ? "left" : "center" }}>
        <div style={{
          fontSize: landscape ? 10.5 : 9.5, fontWeight: 800, lineHeight: 1.1,
          color: modern ? "#fff" : color, overflow: "hidden",
          textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>{settings.schoolName}</div>
        {tagline && (
          <div style={{ fontSize: 6.5, opacity: 0.9, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tagline}</div>
        )}
        <div style={{ fontSize: 6.8, fontWeight: 800, letterSpacing: 1.4, marginTop: 1 }}>
          STUDENT ID CARD
        </div>
      </div>
      {landscape && (
        <span style={{
          fontSize: 6.5, fontWeight: 800, padding: "2px 6px", borderRadius: 999, flexShrink: 0,
          background: modern ? "#fff" : color, color: modern ? color : "#fff",
        }}>{portion}</span>
      )}
    </div>
  );
  const footer = (
    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6,
      padding: "2.5px 8px", fontSize: 6.8, fontWeight: 700, flexShrink: 0,
      background: modern ? color : tint, color: modern ? "#fff" : color,
      borderTop: modern ? "none" : `1.5px solid ${color}`,
    }}>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{validity}</span>
      <span style={{ flexShrink: 0 }}>{portion}</span>
    </div>
  );
  return (
    <div data-id-card-size={landscape ? `${ID_CARD_W_IN}x${ID_CARD_H_IN}in` : `${ID_CARD_H_IN}x${ID_CARD_W_IN}in`}
      style={{
        width: landscape ? `${ID_CARD_W_IN}in` : `${ID_CARD_H_IN}in`,
        height: landscape ? `${ID_CARD_H_IN}in` : `${ID_CARD_W_IN}in`,
        maxWidth: "none", margin: "0 auto", boxSizing: "border-box",
        background: tint, color: "#111", overflow: "hidden",
        display: "flex", flexDirection: "column",
        borderRadius: modern ? 10 : 5,
        border: modern ? `1.5px solid ${color}` : `2px solid ${color}`,
        fontFamily: modern ? "system-ui, sans-serif" : "Georgia, serif",
        pageBreakInside: "avoid", breakInside: "avoid",
      }}>
      {header}
      {landscape ? (
        <div style={{ display: "flex", gap: 7, padding: "4px 8px 3px", flex: 1, minHeight: 0 }}>
          {photo}
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
            <div style={{
              fontSize: 11, fontWeight: 800, lineHeight: 1.1, overflow: "hidden",
              textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>{d.name || "Student Name"}</div>
            {detailRows}
          </div>
        </div>
      ) : (
        <div style={{ padding: "4px 8px 3px", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "center" }}>{photo}</div>
          <div style={{
            fontSize: 10.5, fontWeight: 800, lineHeight: 1.1, marginTop: 3,
            textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>{d.name || "Student Name"}</div>
          <div style={{ marginTop: 2 }}>{detailRows}</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 6.5, marginTop: "auto", paddingTop: 3, opacity: 0.85 }}>
            <span>Class Teacher Sign</span>
            <span>Principal Sign</span>
          </div>
        </div>
      )}
      {footer}
    </div>
  );
}

function PrintDoc({ kind, rec, all, settings, format }: {
  kind: string; rec: Rec | null; all: Rec[]; settings: Record<string, string>; format: number;
}) {
  const color = FORMAT_COLORS[format - 1] ?? "#065f46";
  const cur = settings.currency || "Rs";
  const d = rec?.d ?? {};
  const examRows = kind === "reportcard" && rec
    ? all.filter((r) => r.module === "exams" && r.d.studentName === d.studentName && r.d.examType === d.examType && normalizePortion(r.d.portion) === normalizePortion(d.portion))
    : [];
  const totMax = examRows.reduce((s, r) => s + num(r.d.totalMarks), 0);
  const totObt = examRows.reduce((s, r) => s + num(r.d.obtained), 0);
  const wrap: React.CSSProperties =
    format === 2 ? { borderTop: `14px solid ${color}`, padding: 24, background: "#fff", color: "#111" }
    : format === 3 ? { border: `4px double ${color}`, padding: 24, background: "#fffdf5", color: "#111" }
    : format === 4 ? { padding: 24, background: "#fff", color: "#111", fontFamily: "Georgia, serif" }
    : format === 5 ? { padding: 0, background: "#fff", color: "#111", overflow: "hidden" }
    : { border: `2px solid ${color}`, padding: 24, background: "#fff", color: "#111" };
  const printLogo = logoFor(settings, d.portion);
  if (kind === "idcard" && rec) {
    return (
      <div id="print-area" style={{ margin: "0 auto", width: "fit-content", maxWidth: "100%" }}>
        <StudentIdCard rec={rec} settings={settings} format={format} />
      </div>
    );
  }
  if (kind === "idcards") {
    const cardFormat = format >= 1 && format <= 9 ? format : 8;
    const landscape = idCardLandscape(cardFormat);
    const list = all.filter((r) => r.module === "students"
      && !["Left", "Graduated", "Transferred", "Withdrawn", "Inactive"].includes(r.d.status ?? ""))
      .sort((a, b) => (a.d.className ?? "").localeCompare(b.d.className ?? "")
        || (a.d.name ?? "").localeCompare(b.d.name ?? ""));
    return (
      <div id="print-area" style={{ background: "#fff", color: "#111", margin: "0 auto", width: "fit-content", maxWidth: "100%" }}>
        <div style={{ textAlign: "center", marginBottom: 10 }}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>{settings.schoolName}</div>
          <div style={{ fontSize: 11, opacity: 0.8 }}>
            Student ID Cards \u2014 {ID_FORMAT_NAMES[cardFormat - 1]} \u2022 Session {settings.session} \u2022 {list.length} student(s)
            {" "}\u2022 Card size {landscape ? ID_CARD_SIZE_LABEL : `${ID_CARD_H_IN} \u00d7 ${ID_CARD_W_IN} inch`} \u2014 cut on the dashed lines
          </div>
        </div>
        {list.length === 0 ? (
          <p style={{ textAlign: "center", fontSize: 13, opacity: 0.75 }}>
            No active students in this portion yet. Add students first, then print the class ID card sheet.
          </p>
        ) : (
          <div style={{
            display: "grid", gap: "0.18in", justifyContent: "center",
            gridTemplateColumns: landscape
              ? `repeat(2, ${ID_CARD_W_IN}in)` : `repeat(3, ${ID_CARD_H_IN}in)`,
          }}>
            {list.map((r) => (
              <div key={r.id} style={{
                outline: "1px dashed #94a3b8", outlineOffset: "0.06in",
                width: landscape ? `${ID_CARD_W_IN}in` : `${ID_CARD_H_IN}in`,
                height: landscape ? `${ID_CARD_H_IN}in` : `${ID_CARD_W_IN}in`,
                pageBreakInside: "avoid", breakInside: "avoid",
              }}>
                <StudentIdCard rec={r} settings={settings} format={cardFormat} />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
  /* Fee challan: 3 copies side by side on one A4 page — School
     Copy, Parent Copy, Record Copy — with dashed cut lines, in the
     permanent format saved in Settings. */
  if (kind === "challan" && rec) {
    const crow = (k: string, v: string) => (
      <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "3.5px 0", borderBottom: "1px dotted #ccc", fontSize: 12 }}>
        <span style={{ opacity: 0.75 }}>{k}</span><strong style={{ textAlign: "right" }}>{v || "—"}</strong>
      </div>
    );
    const copyBox = (label: string) => (
      <div key={label} style={{
        flex: 1, minWidth: 0, overflow: "hidden", borderRadius: 10,
        background: format === 3 ? "#fffdf5" : "#fff", color: "#111",
        padding: format === 5 ? 0 : "14px 16px",
        border: format === 3 ? `4px double ${color}` : `2px solid ${color}`,
        borderTop: format === 2 ? `12px solid ${color}` : undefined,
        fontFamily: format === 4 ? "Georgia, serif" : undefined,
      }}>
        <div style={format === 5
          ? { background: color, color: "#fff", padding: "12px 14px 10px", textAlign: "center" }
          : { textAlign: "center", borderBottom: `2px solid ${color}`, paddingBottom: 8, marginBottom: 10 }}>
          {printLogo && (
            <img src={printLogo} alt={`${settings.schoolName} logo`}
              style={{ width: 52, height: 52, objectFit: "contain", margin: "0 auto 4px", display: "block", background: "#fff", borderRadius: 8, padding: 3 }} />
          )}
          <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.15 }}>{settings.schoolName}</div>
          {settings.tagline && <div style={{ fontSize: 10.5, opacity: 0.85 }}>{settings.tagline}</div>}
          {(settings.address || settings.phone) && <div style={{ fontSize: 10.5, opacity: 0.85 }}>{settings.address} {settings.phone ? `• ${settings.phone}` : ""}</div>}
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6, letterSpacing: 1, color: format === 5 ? "#fff" : color }}>
            FEE CHALLAN • Session {settings.session}
          </div>
          <div>
            <span style={{
              display: "inline-block", fontSize: 12, fontWeight: 800, letterSpacing: 1,
              marginTop: 6, padding: "3px 12px", borderRadius: 999,
              background: format === 5 ? "#fff" : color, color: format === 5 ? "#111" : "#fff",
            }}>{label.toUpperCase()}</span>
          </div>
          <div style={{ fontSize: 11.5, fontWeight: 800, marginTop: 5, color: format === 5 ? "#fff" : portionColor(d.portion) }}>
            {portionDisplayName(settings, d.portion)}
          </div>
        </div>
        <div style={format === 5 ? { padding: "12px 16px 14px" } : undefined}>
          {crow("Challan No", `${settings.receiptPrefix}${rec.id}`)}
          {crow("Student", d.studentName ?? "")}{crow("Class", d.className ?? "")}
          {crow("Fee Month", `${d.month} ${d.year}`)}{crow("Due Date", d.dueDate ?? "")}
          <div style={{ height: 7 }} />
          {crow("Tuition Fee", `${cur} ${num(d.tuition).toLocaleString()}`)}
          {num(d.admission) > 0 && crow("Admission Fee", `${cur} ${num(d.admission).toLocaleString()}`)}
          {num(d.exam) > 0 && crow("Exam Fee", `${cur} ${num(d.exam).toLocaleString()}`)}
          {num(d.transport) > 0 && crow("Transport Fee", `${cur} ${num(d.transport).toLocaleString()}`)}
          {num(d.other) > 0 && crow("Other Charges", `${cur} ${num(d.other).toLocaleString()}`)}
          {num(d.lateFee) > 0 && crow("Late Fee", `${cur} ${num(d.lateFee).toLocaleString()}`)}
          {num(d.discount) > 0 && crow("Discount", `- ${cur} ${num(d.discount).toLocaleString()}`)}
          {num(d.concession) > 0 && crow("Concession", `- ${cur} ${num(d.concession).toLocaleString()}`)}
          {num(d.totalInstallments) > 1 && crow("Installment", `${d.installmentNo || 1} of ${d.totalInstallments}`)}
          {num(d.advanceBalance) > 0 && crow("Advance Balance", `${cur} ${num(d.advanceBalance).toLocaleString()}`)}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 15, fontWeight: 800, color }}>
            <span>Total Payable</span><span>{cur} {feeTotal(d).toLocaleString()}</span>
          </div>
          {crow("Paid", `${cur} ${num(d.paidAmount).toLocaleString()}`)}
          {crow("Balance", `${cur} ${Math.max(0, feeTotal(d) - num(d.paidAmount)).toLocaleString()}`)}
          {crow("Status", d.status ?? "")}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 22, opacity: 0.85 }}>
            <span>Received by</span><span>Sign ____________</span>
          </div>
          <p style={{ fontSize: 10, opacity: 0.7, marginTop: 10 }}>
            Please pay before the due date. Late fee {cur} {settings.lateFeePerDay} per day applies after due date. This is a computer generated challan.
          </p>
        </div>
      </div>
    );
    return (
      <div id="print-area" style={{ display: "flex", width: "100%", height: "100%", background: "#fff", color: "#111", boxSizing: "border-box" }}>
        {CHALLAN_COPIES.map((label, i) => (
          <Fragment key={label}>
            {i > 0 && (
              <div key={`cut-${label}`} aria-hidden="true"
                style={{ position: "relative", borderLeft: "2px dashed #888", margin: "4px 7px" }}>
                <span style={{ position: "absolute", top: -4, left: -8, fontSize: 12, background: "#fff", padding: "0 1px" }}>✂</span>
              </div>
            )}
            {copyBox(label)}
          </Fragment>
        ))}
      </div>
    );
  }
  const head = (
    <div style={format === 5 ? { background: color, color: "#fff", padding: "18px 24px", textAlign: "center" } : { textAlign: "center", borderBottom: `2px solid ${color}`, paddingBottom: 10, marginBottom: 14 }}>
      {printLogo && (
        <img src={printLogo} alt={`${settings.schoolName} logo`}
          style={{ width: 72, height: 72, objectFit: "contain", margin: "0 auto 6px", display: "block", background: "#fff", borderRadius: 12, padding: 4 }} />
      )}
      <div style={{ fontSize: 24, fontWeight: 800 }}>{settings.schoolName}</div>
      <div style={{ fontSize: 12, opacity: 0.85 }}>{settings.tagline}</div>
      {(settings.address || settings.phone) && <div style={{ fontSize: 12, opacity: 0.85 }}>{settings.address} {settings.phone ? `• ${settings.phone}` : ""}</div>}
      <div style={{ fontSize: 15, fontWeight: 700, marginTop: 8, letterSpacing: 1, color: format === 5 ? "#fff" : color }}>
        {kind === "challan" ? "FEE CHALLAN" : kind === "reportcard" ? "REPORT CARD" : kind === "idcard" ? "STUDENT ID CARD" : kind === "salary" ? "SALARY SLIP" : kind === "timetable" ? "TIMETABLE" : "REPORT"}
        {" "}• Session {settings.session}
      </div>
      <div style={{ fontSize: 13, fontWeight: 800, marginTop: 4, color: format === 5 ? "#fff" : portionColor(d.portion) }}>
        {portionDisplayName(settings, d.portion)}
      </div>
    </div>
  );
  const row = (k: string, v: string) => (
    <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px dotted #ccc", fontSize: 14 }}>
      <span style={{ opacity: 0.75 }}>{k}</span><strong>{v || "—"}</strong>
    </div>
  );
  return (
    <div id="print-area" style={{ ...wrap, borderRadius: 12, maxWidth: kind === "timetable" ? 860 : 560, margin: "0 auto", width: "100%" }}>
      {head}
      <div style={format === 5 ? { padding: "16px 24px 24px" } : undefined}>
        {kind === "challan" && rec && (<>
          {row("Challan No", `${settings.receiptPrefix}${rec.id}`)}
          {row("Student", d.studentName ?? "")}{row("Class", d.className ?? "")}{row("Portion", portionDisplayName(settings, d.portion))}
          {row("Fee Month", `${d.month} ${d.year}`)}{row("Due Date", d.dueDate ?? "")}
          <div style={{ height: 10 }} />
          {row("Tuition Fee", `${cur} ${num(d.tuition).toLocaleString()}`)}
          {num(d.admission) > 0 && row("Admission Fee", `${cur} ${num(d.admission).toLocaleString()}`)}
          {num(d.exam) > 0 && row("Exam Fee", `${cur} ${num(d.exam).toLocaleString()}`)}
          {num(d.transport) > 0 && row("Transport Fee", `${cur} ${num(d.transport).toLocaleString()}`)}
          {num(d.other) > 0 && row("Other Charges", `${cur} ${num(d.other).toLocaleString()}`)}
          {num(d.lateFee) > 0 && row("Late Fee", `${cur} ${num(d.lateFee).toLocaleString()}`)}
          {num(d.discount) > 0 && row("Discount", `- ${cur} ${num(d.discount).toLocaleString()}`)}
          {num(d.concession) > 0 && row("Concession", `- ${cur} ${num(d.concession).toLocaleString()}`)}
          {num(d.totalInstallments) > 1 && row("Installment", `${d.installmentNo || 1} of ${d.totalInstallments}`)}
          {num(d.advanceBalance) > 0 && row("Advance Balance", `${cur} ${num(d.advanceBalance).toLocaleString()}`)}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", fontSize: 17, fontWeight: 800, color }}>
            <span>Total Payable</span><span>{cur} {feeTotal(d).toLocaleString()}</span>
          </div>
          {row("Paid", `${cur} ${num(d.paidAmount).toLocaleString()}`)}
          {row("Balance", `${cur} ${Math.max(0, feeTotal(d) - num(d.paidAmount)).toLocaleString()}`)}
          {row("Status", d.status ?? "")}
          <p style={{ fontSize: 11, opacity: 0.7, marginTop: 14 }}>Please pay before the due date. Late fee {cur} {settings.lateFeePerDay} per day applies after due date. This is a computer generated challan.</p>
        </>)}
        {kind === "idcard" && rec && (
          <div style={{ textAlign: "center" }}>
            {studentPhotoOf(d) ? (
              <img src={studentPhotoOf(d)} alt={`Photo of ${d.name || "student"}`}
                style={{ width: 104, height: 124, borderRadius: 12, objectFit: "cover", display: "block", margin: "6px auto 10px", border: `2px solid ${color}`, background: "#fff" }} />
            ) : (
              <div style={{ width: 84, height: 84, borderRadius: "50%", background: color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, fontWeight: 800, margin: "6px auto 10px" }}>
                {(d.name ?? "?").split(" ").map((w) => w[0]).slice(0, 2).join("")}
              </div>
            )}
            <div style={{ fontSize: 20, fontWeight: 800 }}>{d.name}</div>
            <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 12 }}>{d.className} • Section {d.section} • Roll {d.roll}</div>
            {row("Portion", portionDisplayName(settings, d.portion))}{row("Admission No", d.admissionNo ?? "")}{row("Father Name", d.father ?? "")}
            {row("Parent Phone", d.phone ?? "")}{row("Blood Group", d.bloodGroup ?? "")}
            {row("Transport", d.transportRoute || "Self")}{row("Valid Session", settings.session ?? "")}
          </div>
        )}
        {kind === "reportcard" && rec && (<>
          {row("Student", d.studentName ?? "")}{row("Class", d.className ?? "")}{row("Portion", portionDisplayName(settings, d.portion))}{row("Exam", d.examType ?? "")}
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 14, fontSize: 14 }}>
            <thead><tr style={{ background: color, color: "#fff" }}>
              <th style={{ textAlign: "left", padding: 8 }}>Subject</th><th style={{ padding: 8 }}>Total</th>
              <th style={{ padding: 8 }}>Obtained</th><th style={{ padding: 8 }}>%</th><th style={{ padding: 8 }}>Grade</th>
            </tr></thead>
            <tbody>
              {examRows.map((r) => (
                <tr key={r.id} style={{ borderBottom: "1px solid #e5e5e5" }}>
                  <td style={{ padding: 8 }}>{r.d.subject}</td><td style={{ padding: 8, textAlign: "center" }}>{r.d.totalMarks}</td>
                  <td style={{ padding: 8, textAlign: "center" }}>{r.d.obtained}</td>
                  <td style={{ padding: 8, textAlign: "center" }}>{num(r.d.totalMarks) ? Math.round((num(r.d.obtained) / num(r.d.totalMarks)) * 100) : 0}%</td>
                  <td style={{ padding: 8, textAlign: "center", fontWeight: 700 }}>{gradeOf(num(r.d.totalMarks) ? (num(r.d.obtained) / num(r.d.totalMarks)) * 100 : 0)}</td>
                </tr>
              ))}
              <tr style={{ fontWeight: 800, background: "#f3f4f6" }}>
                <td style={{ padding: 8 }}>Total</td><td style={{ padding: 8, textAlign: "center" }}>{totMax}</td>
                <td style={{ padding: 8, textAlign: "center" }}>{totObt}</td>
                <td style={{ padding: 8, textAlign: "center" }}>{totMax ? Math.round((totObt / totMax) * 100) : 0}%</td>
                <td style={{ padding: 8, textAlign: "center" }}>{gradeOf(totMax ? (totObt / totMax) * 100 : 0)}</td>
              </tr>
            </tbody>
          </table>
          {row("Result", totMax && (totObt / totMax) * 100 >= num(settings.passingMarks) ? "PASS" : "FAIL")}
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 36, fontSize: 12 }}>
            <span>Class Teacher Sign</span><span>Principal Sign {settings.principalName ? `(${settings.principalName})` : ""}</span>
          </div>
        </>)}
        {kind === "timetable" && rec && (() => {
          let rows: Record<string, string>[] = [];
          try { rows = JSON.parse(d.rowsJson || "[]") as Record<string, string>[]; } catch { rows = []; }
          const periodNums = Array.from(new Set(rows.map((r) => num(r.period)).filter((n) => n > 0))).sort((a, b) => a - b);
          const cols = periodNums.length ? periodNums : [1, 2, 3, 4, 5, 6, 7, 8];
          return (<>
            <div style={{ textAlign: "center", marginBottom: 10 }}>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{d.title}</div>
              <div style={{ fontSize: 12, opacity: 0.8 }}>{d.subtitle}</div>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead><tr style={{ background: color, color: "#fff" }}>
                <th style={{ textAlign: "left", padding: 6 }}>Day</th>
                {cols.map((n) => <th key={n} style={{ padding: 6 }}>Period {n}</th>)}
              </tr></thead>
              <tbody>
                {DAYS.map((day) => (
                  <tr key={day} style={{ borderBottom: "1px solid #e5e5e5", verticalAlign: "top" }}>
                    <td style={{ padding: 6, fontWeight: 800, whiteSpace: "nowrap" }}>{day}</td>
                    {cols.map((n) => {
                      const cells = rows.filter((r) => r.day === day && num(r.period) === n);
                      return (
                        <td key={n} style={{ padding: 5, textAlign: "center" }}>
                          {cells.length ? cells.map((c, i) => (
                            <div key={i} style={{ marginBottom: 3 }}>
                              <strong>{d.mode === "teacher" ? `${periodClassLabel(c)} ${c.subject}` : c.subject}</strong>
                              <div style={{ opacity: 0.8 }}>{d.mode === "teacher" ? portionDisplayName(settings, c.portion) : c.teacher}</div>
                              <div style={{ opacity: 0.8 }}>{c.startTime}{c.endTime ? `–${c.endTime}` : ""}{c.room ? ` • ${c.room}` : ""}</div>
                            </div>
                          )) : <span style={{ opacity: 0.4 }}>—</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ fontSize: 11, opacity: 0.7, marginTop: 12 }}>
              {d.mode === "teacher"
                ? "Teacher-wise timetable. Periods update automatically in the teacher account when Admin/Principal changes them."
                : "Class-wise timetable. Every period is delivered automatically to the assigned teacher account."}
            </p>
          </>);
        })()}
        {kind === "salary" && rec && (<>
          {row("Employee", d.teacherName ?? "")}{row("Portion", portionDisplayName(settings, d.portion))}{row("Employee ID", d.employeeId ?? "")}{row("Salary Month", `${d.month} ${d.year}`)}
          {row("Basic Salary", `${cur} ${num(d.basic).toLocaleString()}`)}
          {row("Allowances", `${cur} ${num(d.allowances).toLocaleString()}`)}
          {num(d.bonus) > 0 && row("Bonus", `${cur} ${num(d.bonus).toLocaleString()}`)}
          {num(d.overtime) > 0 && row("Overtime", `${cur} ${num(d.overtime).toLocaleString()}`)}
          {num(d.workingDays) > 0 && row("Working Days", d.workingDays ?? "")}
          {num(d.absentDays) > 0 && row("Absent Days", d.absentDays ?? "")}
          {num(d.perDaySalary) > 0 && row("Per Day Salary", `${cur} ${num(d.perDaySalary).toLocaleString()}`)}
          {num(d.absentDeduction) > 0 && row("Absent Deduction", `- ${cur} ${num(d.absentDeduction).toLocaleString()}`)}
          {row("Deductions", `- ${cur} ${num(d.deductions).toLocaleString()}`)}
          {num(d.loanInstallment) > 0 && row("Loan Installment", `- ${cur} ${num(d.loanInstallment).toLocaleString()}`)}
          {num(d.tax) > 0 && row("Income Tax", `- ${cur} ${num(d.tax).toLocaleString()}`)}
          {num(d.providentFund) > 0 && row("Provident Fund", `- ${cur} ${num(d.providentFund).toLocaleString()}`)}
          {num(d.loanBalance) > 0 && row("Loan Balance Remaining", `${cur} ${num(d.loanBalance).toLocaleString()}`)}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", fontSize: 17, fontWeight: 800, color }}>
            <span>Net Payable</span><span>{cur} {payrollNet(d).toLocaleString()}</span>
          </div>
          {row("Approval", payrollApproval(d))}{d.approvedBy ? row("Approved By", d.approvedBy) : null}
          {row("Status", d.status ?? "")}{row("Payment Method", d.method ?? "")}{row("Payment Date", d.paymentDate ?? "")}
          {d.paidBy ? row("Paid By", d.paidBy) : null}
        </>)}
      </div>
    </div>
  );
}


type AlertItem = { id: string; level: "urgent" | "warning" | "info"; title: string; detail: string; go: string; search?: string };
function computeAlerts(records: Rec[], settings: Record<string, string>, cur: string): AlertItem[] {
  const out: AlertItem[] = [];
  const t = today();
  const by = (m: string) => records.filter((r) => r.module === m);
  // Fee defaulters (overdue first)
  by("fees").filter((f) => f.d.status !== "Paid" && f.d.status !== "Waived" && feeTotal(f.d) - num(f.d.paidAmount) > 0)
    .sort((a, b) => (a.d.dueDate || "9999").localeCompare(b.d.dueDate || "9999")).slice(0, 12)
    .forEach((f) => out.push({
      id: `fee-${f.id}`, level: f.d.dueDate && f.d.dueDate < t ? "urgent" : "warning",
      title: `Fee pending: ${f.d.studentName}`, go: "fees", search: f.d.studentName,
      detail: `${portionDisplayName(settings, f.d.portion)} • ${f.d.className} • ${f.d.month} • ${cur} ${(feeTotal(f.d) - num(f.d.paidAmount)).toLocaleString()} balance${f.d.dueDate ? ` • due ${f.d.dueDate}` : ""}`,
    }));
  // Low attendance students
  const threshold = num(settings.lowAttendanceThreshold) || 75;
  const attByStudent = new Map<string, { total: number; present: number; cls: string }>();
  by("attendance").forEach((a) => {
    const k = a.d.studentName ?? "";
    const v = attByStudent.get(k) ?? { total: 0, present: 0, cls: a.d.className ?? "" };
    v.total += 1; if (a.d.status === "Present" || a.d.status === "Late") v.present += 1;
    attByStudent.set(k, v);
  });
  attByStudent.forEach((v, name) => {
    const pct = v.total ? Math.round((v.present / v.total) * 100) : 100;
    if (v.total >= 3 && pct < threshold) out.push({
      id: `att-${name}`, level: pct < 60 ? "urgent" : "warning", go: "attendance", search: name,
      title: `Low attendance: ${name}`, detail: `${v.cls} • ${pct}% present (${v.present}/${v.total} days) • target ${settings.attendanceTarget || 90}%`,
    });
  });
  // Pending leaves
  by("leaves").filter((l) => l.d.status === "Pending").forEach((l) => out.push({
    id: `leave-${l.id}`, level: "warning", go: "leaves", search: l.d.applicantName,
    title: `Leave approval pending: ${l.d.applicantName}`,
    detail: `${portionDisplayName(settings, l.d.portion)} • ${l.d.applicantType} • ${l.d.leaveType} • ${l.d.fromDate} to ${l.d.toDate}`,
  }));
  // Expiry alerts (documents, contracts, vehicle papers)
  const expiryCheck = (date: string | undefined, title: string, go: string, search?: string) => {
    if (!date) return;
    const days = daysBetween(t, date);
    if (days < 0) out.push({ id: `exp-${title}`, level: "urgent", go, search, title: `Expired: ${title}`, detail: `Expired on ${date} (${-days} day(s) ago)` });
    else if (days <= 30) out.push({ id: `exp-${title}`, level: "warning", go, search, title: `Expiring soon: ${title}`, detail: `Expires ${date} (in ${days} day(s))` });
  };
  by("teachers").forEach((x) => {
    expiryCheck(x.d.documentExpiry, `${x.d.name} document/CNIC`, "teachers", x.d.name);
    expiryCheck(x.d.contractExpiry, `${x.d.name} contract`, "teachers", x.d.name);
  });
  by("transport").forEach((x) => {
    expiryCheck(x.d.insuranceExpiry, `${x.d.routeName} insurance`, "transport", x.d.routeName);
    expiryCheck(x.d.fitnessExpiry, `${x.d.routeName} fitness certificate`, "transport", x.d.routeName);
    expiryCheck(x.d.permitExpiry, `${x.d.routeName} route permit`, "transport", x.d.routeName);
    expiryCheck(x.d.nextService, `${x.d.routeName} vehicle service`, "transport", x.d.routeName);
    if (num(x.d.capacity) > 0 && num(x.d.assignedStudents) > num(x.d.capacity)) out.push({
      id: `cap-${x.id}`, level: "urgent", go: "transport", search: x.d.routeName,
      title: `Over capacity: ${x.d.routeName}`, detail: `${x.d.assignedStudents} students assigned, capacity ${x.d.capacity}` });
  });
  // Birthdays today / next 7 days
  by("students").forEach((x) => {
    if (!x.d.dob || x.d.dob.length < 10) return;
    const md = x.d.dob.slice(5);
    for (let i = 0; i <= 7; i++) {
      const d = new Date(); d.setDate(d.getDate() + i);
      if (d.toISOString().slice(5, 10) === md) {
        out.push({ id: `bday-${x.id}`, level: "info", go: "students", search: x.d.name,
          title: i === 0 ? `Birthday today: ${x.d.name}` : `Birthday in ${i} day(s): ${x.d.name}`,
          detail: `${x.d.className} • ${x.d.dob}` });
        break;
      }
    }
  });
  // Staff attendance today: late / absent / not marked yet
  const staffToday = by("staffAttendance").filter((a) => a.d.date === t);
  staffToday.filter((a) => a.d.status === "Late").forEach((a) => out.push({
    id: `staff-late-${a.id}`, level: "warning", go: "staffAttendance", search: a.d.teacherName,
    title: `Teacher late today: ${a.d.teacherName}`,
    detail: `${portionDisplayName(settings, a.d.portion)} • checked in ${a.d.checkIn || "—"} • school starts ${settings.schoolStart || "08:00"} (+${settings.lateGraceMinutes || "10"} min grace)`,
  }));
  staffToday.filter((a) => a.d.status === "Absent").forEach((a) => out.push({
    id: `staff-absent-${a.id}`, level: "urgent", go: "staffAttendance", search: a.d.teacherName,
    title: `Teacher absent today: ${a.d.teacherName}`,
    detail: `${portionDisplayName(settings, a.d.portion)} • arrange a substitute from the Timetable planner`,
  }));
  const startMin = (minutesOf(settings.schoolStart) ?? 480) + (num(settings.lateGraceMinutes) || 0);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  if (nowMin > startMin && todayDayName() !== "Sunday") {
    by("teachers").filter((teacher) => teacher.d.status === "Active"
      && !staffToday.some((a) => staffRecordMatch(a, teacher))
      && !by("leaves").some((l) => l.d.status === "Approved"
        && l.d.applicantName === teacher.d.name && leaveCoversDate(l, t)))
      .slice(0, 10).forEach((teacher) => out.push({
        id: `staff-unmarked-${teacher.id}`, level: "warning", go: "staffAttendance", search: teacher.d.name,
        title: `Attendance not marked yet: ${teacher.d.name}`,
        detail: `${portionDisplayName(settings, teacher.d.portion)} • no check-in recorded today`,
      }));
  }
  // Pending payroll, inquiries follow-up, homework due, events soon, documents pending
  const pendingPay = by("payroll").filter((x) => x.d.status === "Pending");
  if (pendingPay.length) out.push({ id: "payroll-pending", level: "warning", go: "payroll",
    title: `${pendingPay.length} salary slip(s) pending`, detail: `Total ${cur} ${pendingPay.reduce((sum, x) => sum + payrollNet(x.d), 0).toLocaleString()} to pay` });
  by("inquiries").filter((x) => x.d.followUpDate && x.d.followUpDate <= t && x.d.status !== "Admitted" && x.d.status !== "Not Interested")
    .forEach((x) => out.push({ id: `inq-${x.id}`, level: "info", go: "inquiries", search: x.d.studentName,
      title: `Admission follow-up: ${x.d.studentName}`, detail: `${portionDisplayName(settings, x.d.portion)} • ${x.d.className} • ${x.d.phone} • follow-up ${x.d.followUpDate}` }));
  by("events").filter((x) => (x.d.date ?? "") >= t && daysBetween(t, x.d.date ?? t) <= 7 && x.d.status === "Scheduled")
    .forEach((x) => out.push({ id: `ev-${x.id}`, level: "info", go: "events", search: x.d.title,
      title: `Upcoming event: ${x.d.title}`, detail: `${x.d.eventType} • ${x.d.date}${x.d.venue ? ` • ${x.d.venue}` : ""}` }));
  const docPending = by("students").filter((x) => x.d.documents && x.d.documents !== "Complete" && x.d.status === "Active");
  if (docPending.length) out.push({ id: "docs-pending", level: "info", go: "students",
    title: `${docPending.length} student document checklist(s) pending`, detail: docPending.slice(0, 4).map((x) => x.d.name).join(", ") });
  const order = { urgent: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
function recordTitle(r: Rec): string {
  return r.d.name || r.d.studentName || r.d.teacherName || r.d.title || r.d.bookTitle || r.d.routeName || r.d.subject || `#${r.id}`;
}

/* Add/Edit Teacher account fields: in-charge classes multi-select
   (portion-aware), unique username with suggestion, password with
   show/generate. The password is sent once to the server, hashed
   there, and never shown again. */
function InChargeField(props: {
  form: Record<string, string>; setForm: (f: Record<string, string>) => void;
  settings: Record<string, string>; classOptions: string[]; allowedPortions: string[];
  schoolRecords: Rec[]; editingId: number | null;
  query: string; setQuery: (q: string) => void;
  confirm: boolean; setConfirm: (v: boolean) => void; inputCls: string;
}) {
  const { form, settings } = props;
  const selected = parseInCharge({ ...form, classTeacherOf: "" });
  const portion = normalizePortion(form.portion) || props.allowedPortions[0] || "boys";
  const toggle = (entry: string) => {
    const next = selected.includes(entry)
      ? selected.filter((e) => e !== entry) : [...selected, entry];
    props.setForm({ ...form, inChargeClasses: JSON.stringify(next) });
    props.setConfirm(false);
  };
  const conflicts = props.schoolRecords
    .filter((r) => r.module === "teachers" && r.id !== props.editingId)
    .flatMap((r) => parseInCharge(r.d)
      .filter((entry) => selected.some((a) => inChargeOverlap(a, entry)))
      .map((entry) => `${inChargeLabel(settings, entry)} — ${r.d.name}`));
  return (
    <div className="mt-1 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3">
      <p className="text-[11px] font-semibold normal-case mb-2">
        Tick the class(es) this teacher is in-charge of in the{" "}
        <strong>{portionDisplayName(settings, portion)}</strong>.
        After login the teacher will see ONLY these classes.
        Change the Portion field above to assign classes of another portion.
      </p>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {selected.map((entry) => (
            <span key={entry} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white"
              style={{ ...portionPillStyle(entry.split("|")[0]) }}>
              {inChargeLabel(settings, entry)}
              <button type="button" aria-label={`Remove in-charge ${inChargeLabel(settings, entry)}`}
                onClick={() => toggle(entry)} className="p-0.5"><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <input aria-label="Search in-charge classes" placeholder="Search class…"
        value={props.query} onChange={(e) => props.setQuery(e.target.value)}
        className={`${props.inputCls} mb-2 bg-[var(--surface)]`} />
      <div className="max-h-56 overflow-y-auto grid gap-1 pr-1">
        {props.classOptions
          .filter((c) => !props.query.trim() || c.toLowerCase().includes(props.query.trim().toLowerCase()))
          .map((className) => {
            const allEntry = `${portion}|${className}|`;
            return (
              <div key={className} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] px-2.5 py-2">
                <label className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--text)] flex-1 min-w-32">
                  <input type="checkbox"
                    aria-label={`In-charge of ${className} all sections ${portionDisplayName(settings, portion)}`}
                    checked={selected.includes(allEntry)}
                    onChange={() => toggle(allEntry)} />
                  {className} <span className="text-[10px] font-bold text-[var(--dim)]">ALL SECTIONS</span>
                </label>
                {["A", "B", "C", "D"].map((section) => {
                  const entry = `${portion}|${className}|${section}`;
                  const on = selected.includes(entry);
                  return (
                    <button key={section} type="button"
                      aria-label={`In-charge of ${className} section ${section} ${portionDisplayName(settings, portion)}`}
                      aria-pressed={on} onClick={() => toggle(entry)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold border ${on ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                      style={on ? portionPillStyle(portion) : undefined}>
                      {section}
                    </button>
                  );
                })}
              </div>
            );
          })}
      </div>
      {conflicts.length > 0 && (
        <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2.5">
          <p className="text-xs font-bold normal-case">
            Warning: {Array.from(new Set(conflicts)).join("; ")} already in-charge.
          </p>
          <label className="flex items-center gap-2 mt-1.5 text-xs font-extrabold normal-case">
            <input type="checkbox" aria-label="Allow co-incharge"
              checked={props.confirm} onChange={(e) => props.setConfirm(e.target.checked)} />
            Allow co-incharge (both teachers will see this class)
          </label>
        </div>
      )}
    </div>
  );
}

/* Add/Edit Teacher teaching assignments: class + subject pairs the
   teacher teaches (can differ from the in-charge class). Results in
   the teacher login are scoped to these. Timetable periods for this
   teacher are auto-included and shown read-only. */
function TeachingField(props: {
  form: Record<string, string>; setForm: (f: Record<string, string>) => void;
  settings: Record<string, string>; classOptions: string[]; subjectOptions: string[];
  allowedPortions: string[]; schoolRecords: Rec[]; inputCls: string;
}) {
  const { form, settings } = props;
  const selected = parseTeaching(form);
  const portion = normalizePortion(form.portion) || props.allowedPortions[0] || "boys";
  const [cls, setCls] = useState(props.classOptions[0] ?? "Class 1");
  const [section, setSection] = useState("");
  const [subject, setSubject] = useState(
    form.subject && props.subjectOptions.includes(form.subject)
      ? form.subject : (props.subjectOptions[0] ?? "English"));
  const entry = `${portion}|${cls}|${section}|${subject}`;
  const fromTimetable = Array.from(new Set(props.schoolRecords
    .filter((r) => r.module === "timetable"
      && (r.d.teacher ?? "").trim() === (form.name ?? "").trim() && (form.name ?? "").trim())
    .map((r) => `${normalizePortion(r.d.portion)}|${(r.d.className ?? "").trim()}|${(r.d.section ?? "").trim()}|${(r.d.subject ?? "").trim()}`)
    .filter((e) => parseTeaching({ teachingAssignments: JSON.stringify([e]) }).length > 0)));
  const add = () => {
    if (selected.includes(entry)) return;
    props.setForm({ ...form, teachingAssignments: JSON.stringify([...selected, entry]) });
  };
  const remove = (e: string) => props.setForm({
    ...form, teachingAssignments: JSON.stringify(selected.filter((x) => x !== e)),
  });
  return (
    <div className="mt-1 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3">
      <p className="text-[11px] font-semibold normal-case mb-2">
        Add every class + subject this teacher teaches in the{" "}
        <strong>{portionDisplayName(settings, portion)}</strong> — this can be different
        from the in-charge class. After login the teacher sees results ONLY for these
        classes/subjects. Change the Portion field above to add classes of another portion.
      </p>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {selected.map((e) => (
            <span key={e} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white"
              style={{ ...portionPillStyle(e.split("|")[0]) }}>
              {teachingLabel(settings, e)}
              <button type="button" aria-label={`Remove teaching ${teachingLabel(settings, e)}`}
                onClick={() => remove(e)} className="p-0.5"><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <select aria-label="Teaching class" className={`${props.inputCls} w-auto flex-1 min-w-28 bg-[var(--surface)]`}
          value={cls} onChange={(e) => setCls(e.target.value)}>
          {props.classOptions.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Teaching section" className={`${props.inputCls} w-auto bg-[var(--surface)]`}
          value={section} onChange={(e) => setSection(e.target.value)}>
          <option value="">All Sections</option>
          {["A", "B", "C", "D"].map((s) => <option key={s} value={s}>Section {s}</option>)}
        </select>
        <select aria-label="Teaching subject" className={`${props.inputCls} w-auto flex-1 min-w-28 bg-[var(--surface)]`}
          value={subject} onChange={(e) => setSubject(e.target.value)}>
          {props.subjectOptions.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button type="button" aria-label={`Add teaching assignment ${teachingLabel(settings, entry)}`}
          onClick={add} disabled={selected.includes(entry)}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-white text-xs font-extrabold disabled:opacity-50"
          style={{ background: settings.theme }}>
          <Plus size={14} />Add
        </button>
      </div>
      {fromTimetable.length > 0 && (
        <p className="text-[11px] font-semibold normal-case mt-2.5">
          Also auto-included from the timetable:{" "}
          {fromTimetable.map((e) => teachingLabel(settings, e)).join(", ")}.
          These update automatically when timetable periods change.
        </p>
      )}
      {selected.length === 0 && fromTimetable.length === 0 && (
        <p className="text-[11px] font-semibold normal-case mt-2">
          No teaching class yet — the teacher will not see any results until you add one
          here or assign them timetable periods.
        </p>
      )}
    </div>
  );
}

/* ---------- Permanent sign-in ----------
   The login never expires on this device: it is kept in
   localStorage (not sessionStorage), so closing the tab/browser or
   restarting the phone/computer does not sign the user out. Only
   tapping Logout (or the Principal disabling a teacher login)
   clears it. Values saved by older versions in sessionStorage are
   migrated automatically. */
function persistGet(key: string): string | null {
  try {
    const v = localStorage.getItem(key);
    if (v !== null) return v;
    const old = sessionStorage.getItem(key);
    if (old !== null) { localStorage.setItem(key, old); sessionStorage.removeItem(key); }
    return old;
  } catch { return null; }
}
function persistSet(key: string, value: string) {
  try { localStorage.setItem(key, value); sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
}
function persistRemove(key: string) {
  try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
}

export function App() {
  const queryClient = useQueryClient();
  // Poll so a timetable period / message saved by Admin/Principal
  // appears in the teacher account (and vice versa) without a reload.
  // Resilient loading: a brief network/server hiccup (for example right
  // after an update, or a weak connection) must never strand the user on
  // a dead "Could not load" screen. Both queries retry with backoff,
  // refetch as soon as the connection returns, and keep auto-retrying
  // every 5 seconds while in an error state until they succeed.
  const dataQ = useQuery({
    queryKey: ["school"], queryFn: () => api.load({}),
    retry: 8,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 15000),
    refetchOnReconnect: true, refetchOnWindowFocus: true,
    refetchInterval: (query) => (query.state.status === "error" ? 5000 : 20000),
  });
  // User tiles for the login screen (Office + Teachers with their
  // in-charge class labels), refreshed so a newly added teacher /
  // office user appears automatically.
  const directoryQ = useQuery({
    queryKey: ["login-directory"], queryFn: () => api.loginDirectory({}),
    retry: 8,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 15000),
    refetchOnReconnect: true, refetchOnWindowFocus: true,
    refetchInterval: (query) => (query.state.status === "error" ? 5000 : 20000),
  });
  const [role, setRole] = useState<string>(() => {
    const saved = persistGet("school-role") ?? "";
    // Legacy roles: three branch Coordinators became one Coordinator;
    // Head Teacher was removed, so that session signs out cleanly.
    if (["Coordinator Matric Branch", "Coordinator Junior Branch", "Coordinator Female Branch"].includes(saved)) return "Coordinator";
    if (saved === "Head Teacher") return "";
    return saved;
  });
  const [userName, setUserName] = useState<string>(() => persistGet("school-user-name") ?? "");
  // Portion assigned to this office user by Admin in Users
  // (e.g. Coordinator -> girls). Empty = both portions.
  const [userPortion, setUserPortion] = useState<string>(() => persistGet("school-user-portion") ?? "");
  // ONE login for everyone, shown as user tiles: click your tile
  // (Admin/Principal/… or your teacher tile with your in-charge
  // class), then enter only your password. A manual username fallback
  // is kept too.
  const [selectedLogin, setSelectedLogin] = useState<{
    kind: "office" | "teacher"; username: string; name: string; subtitle: string;
  } | null>(null);
  const [manualLogin, setManualLogin] = useState(false);
  const [loginSearch, setLoginSearch] = useState("");
  const [loginPortion, setLoginPortion] = useState("all");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  // Individual teacher account (own username/password). When set, the
  // whole system is scoped to that teacher's in-charge classes.
  const [teacherIdentity, setTeacherIdentity] = useState<{ teacherId: number; username: string } | null>(() => {
    try {
      const raw = persistGet("school-teacher");
      return raw ? JSON.parse(raw) as { teacherId: number; username: string } : null;
    } catch { return null; }
  });
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);
  const [coInchargeConfirm, setCoInchargeConfirm] = useState(false);
  const [inChargeQuery, setInChargeQuery] = useState("");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [conflictAck, setConflictAck] = useState("");
  const [messageTargetTeacherId, setMessageTargetTeacherId] = useState(0);
  const [teacherMoreOpen, setTeacherMoreOpen] = useState(false);
  const [timetableFocusTeacherId, setTimetableFocusTeacherId] = useState(0);
  const [createdLogins, setCreatedLogins] = useState<{ name: string; username: string; password: string }[]>([]);
  const [view, setView] = useState("dashboard");
  const [portionView, setPortionView] = useState<string>(() => {
    const saved = persistGet("school-portion") ?? "boys";
    return ["all", "boys", "girls"].includes(saved) ? saved : "boys";
  });
  const [bulkPortion, setBulkPortion] = useState("girls");
  const [assignPortion, setAssignPortion] = useState("girls");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [editing, setEditing] = useState<Rec | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Rec | null>(null);
  const [printState, setPrintState] = useState<{ kind: string; rec: Rec | null; format: number; printerId?: string } | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<Record<string, string> | null>(null);
  const [reportType, setReportType] = useState("fee-defaulters");
  const [attClass, setAttClass] = useState("Class 5");
  const [attDate, setAttDate] = useState(today());
  const [attMarks, setAttMarks] = useState<Record<string, string>>({});
  // "Add Class Attendance" sheet: clicking Add on Attendance opens the
  // whole class name list (never the old single-student manual form).
  const [attSheetOpen, setAttSheetOpen] = useState(false);
  const [attSheetError, setAttSheetError] = useState("");
  const [feeGen, setFeeGen] = useState({ scope: "class", className: "Class 5", portion: "boys", month: thisMonth(), year: String(new Date().getFullYear()), exam: "500", transport: "0", installments: "1" });
  const [busy, setBusy] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [sortBy, setSortBy] = useState("default");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  const [profile, setProfile] = useState<Rec | null>(null);
  const [payModal, setPayModal] = useState<{ rec: Rec; amount: string; method: string } | null>(null);
  const [undoDelete, setUndoDelete] = useState<{ id: number; label: string } | null>(null);
  const [savedViews, setSavedViews] = useState<{ name: string; module: string; search: string; filter: string; sort: string }[]>(
    () => { try { return (JSON.parse(localStorage.getItem("school-saved-views") ?? "[]") as { name: string; module: string; search: string; filter: string; sort: string }[]).filter((v) => v.module !== "inventory"); } catch { return []; } });
  const [recentViews, setRecentViews] = useState<string[]>(
    () => { try { return (JSON.parse(localStorage.getItem("school-recent") ?? "[]") as string[]).filter((v) => v !== "inventory"); } catch { return []; } });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setGlobalSearchOpen(false); setAttSheetOpen(false); setShortcutsOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const allRecords: Rec[] = useMemo(() => (dataQ.data?.records ?? []).map((r) => {
    try { return { id: r.id, module: r.module, d: JSON.parse(r.data) as Record<string, string> }; }
    catch { return { id: r.id, module: r.module, d: {} }; }
  }), [dataQ.data]);
  // Inventory module removed: any old inventory records stay in the
  // database untouched but are never shown anywhere (sidebar,
  // dashboard, search, alerts, reports, counts or backups).
  const schoolRecords = useMemo(() => allRecords.filter((r) => !r.module.startsWith("_") && r.module !== "inventory"), [allRecords]);
  const auditRecords = useMemo(() => allRecords.filter((r) => r.module === "_audit" && r.d.module !== "inventory").sort((a, b) => b.id - a.id), [allRecords]);
  const trashRecords = useMemo(() => allRecords.filter((r) => r.module === "_trash" && r.d.originalModule !== "inventory").sort((a, b) => b.id - a.id), [allRecords]);
  const settings: Record<string, string> = useMemo(() => {
    const merged: Record<string, string> = {
      ...DEFAULT_SETTINGS,
      ...Object.fromEntries((dataQ.data?.settings ?? []).map((s) => [s.key, s.value])),
    };
    // Migrate the old single-colour theme to a full named theme so the
    // new Emerald Gold look (or the colour previously picked) applies.
    const stored = Object.fromEntries((dataQ.data?.settings ?? []).map((s) => [s.key, s.value]));
    const storedCustom = (stored.themeName ?? "").startsWith("custom:")
      ? parseCustomThemes({ customThemes: stored.customThemes ?? "[]" })
        .find((t) => `custom:${t.id}` === stored.themeName)
      : undefined;
    if (storedCustom) {
      merged.themeName = stored.themeName as string;
      merged.theme = storedCustom.primary;
    } else if (!THEMES.some((t) => t.key === stored.themeName)) {
      const mapped = LEGACY_THEME_MAP[(stored.theme ?? "").toLowerCase()];
      if (mapped) {
        merged.themeName = mapped;
        merged.theme = THEMES.find((t) => t.key === mapped)?.primary ?? merged.theme ?? "#064e3b";
      } else if (stored.theme) {
        merged.themeName = "custom";
      } else {
        merged.themeName = "emerald-gold";
        merged.theme = "#064e3b";
      }
    } else {
      merged.theme = THEMES.find((t) => t.key === merged.themeName)?.primary ?? merged.theme ?? "#064e3b";
    }
    // New Expenses module: switch it on for systems saved before it
    // existed (until Settings is saved once with modulesVersion 2,
    // after which the Modules On/Off toggle controls it normally).
    // Islamic portion removed: drop its saved settings and never
    // default new records into it. Its records read as Unassigned.
    // Inventory module removed: drop it from saved module toggles,
    // pinned modules and the role permission matrix.
    merged.enabledModules = (merged.enabledModules || "").split(",").filter((k) => k && k !== "inventory" && k !== "library").join(",");
    merged.pinnedModules = (merged.pinnedModules || "").split(",").filter((k) => k && k !== "inventory" && k !== "library").join(",");
    try {
      const matrix = JSON.parse(merged.rolePermissions || "{}") as Record<string, string[]>;
      Object.keys(matrix).forEach((r) => { matrix[r] = (matrix[r] ?? []).filter((k) => k !== "inventory" && k !== "library"); });
      // Legacy roles: merge branch-Coordinator permissions into the
      // single Coordinator role and drop Head Teacher.
      const legacyCoords = ["Coordinator Matric Branch", "Coordinator Junior Branch", "Coordinator Female Branch"];
      const mergedCoord = Array.from(new Set(legacyCoords.flatMap((r) => matrix[r] ?? [])));
      if (mergedCoord.length && !matrix.Coordinator) matrix.Coordinator = mergedCoord;
      legacyCoords.forEach((r) => delete matrix[r]);
      delete matrix["Head Teacher"];
      merged.rolePermissions = JSON.stringify(matrix);
    } catch { merged.rolePermissions = "{}"; }
    try {
      const rp = JSON.parse(merged.rolePortions || "{}") as Record<string, string[]>;
      ["Coordinator Matric Branch", "Coordinator Junior Branch", "Coordinator Female Branch", "Head Teacher"].forEach((r) => delete rp[r]);
      merged.rolePortions = JSON.stringify(rp);
    } catch { merged.rolePortions = "{}"; }
    delete merged.matricClasses;
    delete merged.juniorClasses;
    delete merged.portionIslamicName;
    delete merged.portionIslamicEnabled;
    delete merged.logoIslamic;
    if (!["boys", "girls"].includes(merged.defaultPortion ?? "")) merged.defaultPortion = "boys";
    if (stored.modulesVersion !== "2") {
      const mods = (merged.enabledModules || "").split(",").filter(Boolean);
      if (!mods.includes("expenses")) merged.enabledModules = [...mods, "expenses"].join(",");
      merged.modulesVersion = "2";
    }
    return merged;
  }, [dataQ.data]);
  // Individual teacher identity, refreshed from their teacher record so
  // Principal reassigning classes takes effect on next refresh/login.
  const currentTeacher = teacherIdentity
    ? schoolRecords.find((r) => r.module === "teachers" && r.id === teacherIdentity.teacherId)
    : undefined;
  const isIndividualTeacher = role === "Teacher" && Boolean(teacherIdentity && currentTeacher);
  const assignedClasses = isIndividualTeacher && currentTeacher ? parseInCharge(currentTeacher.d) : [];
  // Teaching assignments = explicit class+subject pairs set by
  // Principal/Admin PLUS every timetable period assigned to this
  // teacher (auto-included, all sections).
  const teachingAssignments = isIndividualTeacher && currentTeacher
    ? Array.from(new Set([
        ...parseTeaching(currentTeacher.d),
        ...schoolRecords
          .filter((r) => r.module === "timetable" && teacherPeriodMatch(r, currentTeacher))
          .map((r) => `${normalizePortion(r.d.portion)}|${(r.d.className ?? "").trim()}|${(r.d.section ?? "").trim()}|${(r.d.subject ?? "").trim()}`)
          .filter((e) => parseTeaching({ teachingAssignments: JSON.stringify([e]) }).length > 0),
      ]))
    : [];
  const teachingPortions = Array.from(new Set(teachingAssignments.map((e) => e.split("|")[0] ?? "").filter(Boolean)));
  const teachingClassNames = Array.from(new Set(teachingAssignments.map((e) => e.split("|")[1] ?? "").filter(Boolean)));
  const teachingSubjects = Array.from(new Set(teachingAssignments.map((e) => e.split("|")[3] ?? "").filter(Boolean)));
  // Teacher fee/results permissions (Settings toggles, Admin-controlled):
  // fees are view/print by default; marks entry for own subject is on
  // by default. Both can be flipped in Settings.
  const teacherCanCollectFees = settings.teacherFeeCollect === "on";
  const teacherCanEnterMarks = settings.teacherMarksEntry !== "off";
  const assignedPortions = Array.from(new Set([
    ...assignedClasses.map((e) => e.split("|")[0] ?? ""),
    ...teachingPortions,
  ].filter(Boolean)));
  const assignedClassNames = Array.from(new Set(assignedClasses.map((e) => e.split("|")[1] ?? "").filter(Boolean)));

  // Module permissions (Admin can widen a role in the permission matrix).
  const enabled = (settings.enabledModules || "").split(",").filter(Boolean);
  const permissionMatrix: Record<string, string[]> = (() => {
    try { return JSON.parse(settings.rolePermissions || "{}") as Record<string, string[]>; } catch { return {}; }
  })();
  const allowedBase = !role ? [] : role === "Admin"
    ? (ROLES.Admin?.modules ?? [])
    : (permissionMatrix[role] ?? ROLES[role]?.modules ?? []);
  // An individual teacher always gets their Fees (in-charge students)
  // and Results (teaching classes) sections, strictly scoped below.
  const allowedRaw = isIndividualTeacher
    ? Array.from(new Set([...allowedBase, "fees", "exams", "messages", "timetable"]))
     : role === "Admin"
      ? Array.from(new Set([...allowedBase, "messages", "users"]))
      : OFFICE_ROLE_LIST.includes(role)
        ? Array.from(new Set([...allowedBase, "messages"]))
        : allowedBase;
  /* Hard rules that even the permission matrix cannot override:
     salaries are Principal-only until approved for the Accountant;
     expenses are run by the Accountant (Principal/Vice Principal/Admin
     view the report); Users is Admin only. */
  const allowed = allowedRaw.filter((k) => {
    if (k === "payroll") return role === "Principal" || role === "Accountant";
    if (k === "expenses") return ["Accountant", "Principal", "Vice Principal", "Admin"].includes(role);
    if (k === "users") return role === "Admin";
    return true;
  });

  // Portion access: enabled portions, further limited per login role.
  // An individual teacher only ever gets their in-charge portions.
  const enabledPortions = PORTIONS.filter((x) => settings[x.enabledKey] !== "off").map((x) => x.key);
  const rolePortionAccess: Record<string, string[]> = (() => {
    try { return JSON.parse(settings.rolePortions || "{}") as Record<string, string[]>; } catch { return {}; }
  })();
  const allowedPortions = (() => {
    const base = enabledPortions.length ? enabledPortions : PORTIONS.map((x) => x.key);
    if (isIndividualTeacher) {
      const mine = assignedPortions.filter((k) => base.includes(k));
      if (mine.length) return mine;
      const own = normalizePortion(currentTeacher?.d.portion);
      return own && base.includes(own) ? [own] : base.slice(0, 1);
    }
    if (!role || role === "Admin") return base;
    // The single Coordinator sees both portions unless Admin
    // assigned one portion in Users.
    const assigned = normalizePortion(userPortion);
    if (COORDINATOR_ROLES.includes(role) && assigned && base.includes(assigned)) {
      return [assigned];
    }
    const mine = rolePortionAccess[role];
    if (!mine || !mine.length) return base;
    const filtered = base.filter((k) => mine.includes(k));
    return filtered.length ? filtered : base;
  })();
  const portionRestricted = allowedPortions.length < PORTIONS.length;
  const effectivePortion = portionView !== "all" && allowedPortions.includes(portionView) ? portionView : "all";
  const portionLabel = effectivePortion === "all"
    ? (allowedPortions.length === 1 ? portionDisplayName(settings, allowedPortions[0]) : "All Portions")
    : portionDisplayName(settings, effectivePortion);
  const inPortionScope = (r: Rec): boolean => {
    const key = normalizePortion(r.d.portion);
    if (key === "shared") return true;
    if (effectivePortion !== "all") return key === effectivePortion;
    if (!key) return !portionRestricted || role === "Admin" || role === "Principal";
    return allowedPortions.includes(key);
  };
  // Teacher scoping: an individual teacher only sees their in-charge
  // classes' students/attendance/homework and FEES (only students of
  // the class(es) they are in-charge of), RESULTS only for the
  // class+subject pairs they teach, their timetable periods, and
  // their portion's notices/calendar. Payroll/accounts/Settings stay
  // hidden unless Admin grants the module in the permission matrix
  // (then still scoped to self/their portions).
  const inChargeStudents = schoolRecords
    .filter((r) => r.module === "students" && studentInAssigned(r, assignedClasses));
  const teachingStudents = schoolRecords
    .filter((r) => r.module === "students" && studentInTeaching(r, teachingAssignments));
  const assignedStudentKeys = new Set(inChargeStudents
    .map((r) => `${(r.d.name ?? "").trim().toLowerCase()}|${normalizePortion(r.d.portion)}`));
  const classEntryMatch = (r: Rec): boolean => assignedClasses.some((entry) => {
    const [portion = "", className = "", section = ""] = entry.split("|");
    return normalizePortion(r.d.portion) === portion
      && (r.d.className ?? "").trim() === className
      && (!section || !(r.d.section ?? "").trim() || (r.d.section ?? "").trim() === section);
  });
  const assignedStudentMatch = (r: Rec, nameKey: string): boolean =>
    assignedStudentKeys.has(`${(r.d[nameKey] ?? "").trim().toLowerCase()}|${normalizePortion(r.d.portion)}`)
    || classEntryMatch(r);
  const teacherScope = (r: Rec): boolean => {
    if (!isIndividualTeacher || !currentTeacher) return true;
    const portionKey = normalizePortion(r.d.portion);
    const inMyPortions = portionKey === "shared" || allowedPortions.includes(portionKey);
    switch (r.module) {
      case "students": return studentInAssigned(r, assignedClasses);
      case "teachers": return r.id === currentTeacher.id;
      case "attendance": return assignedStudentMatch(r, "studentName");
      // Results: only classes/subjects this teacher teaches.
      case "exams": return examInTeaching(r, teachingAssignments, teachingStudents);
      // Fees: only students of the class(es) this teacher is in-charge
      // of — matched by the actual student roster, never by class name
      // alone, so another section's fees can never leak in.
      case "fees": return assignedStudentKeys.has(
        `${(r.d.studentName ?? "").trim().toLowerCase()}|${normalizePortion(r.d.portion)}`);
      case "payroll": return allowed.includes("payroll")
        && (r.d.teacherName ?? "").trim() === (currentTeacher.d.name ?? "").trim();
      case "accounts": case "transport":
        return allowed.includes(r.module) && inMyPortions;
      case "timetable": return classEntryMatch(r) || teacherPeriodMatch(r, currentTeacher);
      case "homework": return classEntryMatch(r)
        || (r.d.teacher ?? "").trim() === (currentTeacher.d.name ?? "").trim();
      case "events": case "notices": case "library": return inMyPortions;
      case "leaves": return (r.d.applicantName ?? "").trim() === (currentTeacher.d.name ?? "").trim()
        || assignedStudentMatch(r, "applicantName");
      case "staffAttendance": return staffRecordMatch(r, currentTeacher);
      case "inquiries": return allowed.includes("inquiries") && inMyPortions;
      default: return allowed.includes(r.module) && inMyPortions;
    }
  };
  // `records` is portion-scoped (and teacher-scoped for individual
  // teachers): dashboard, modules, alerts, reports and search all read
  // it, so switching portion / signing in separates everything.
  /* Coordinator scope is portion-based (both portions, or the one
     portion Admin assigned in Users) — no branch-class restriction. */
  const branchClasses = branchClassesFor(role, settings);
  const branchScope = (r: Rec): boolean => {
    if (!branchClasses) return true;
    if (!["students", "fees", "attendance", "exams", "timetable", "homework", "inquiries", "events"].includes(r.module)) return true;
    const cls = (r.d.className ?? "").trim();
    return !cls || branchClasses.includes(cls);
  };
  /* Salary scope: Principal sees every salary; Accountant sees only
     Principal-approved salaries (to pay/issue them); nobody else —
     including Admin, coordinators and teachers — sees salaries. */
  const salaryScope = (r: Rec): boolean => {
    if (r.module !== "payroll") return true;
    if (role === "Principal") return true;
    if (role === "Accountant") return payrollApproval(r.d) === "Approved";
    return false;
  };
  const records = useMemo(() => schoolRecords.filter(inPortionScope).filter(teacherScope)
    .filter(branchScope).filter(salaryScope),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schoolRecords, effectivePortion, allowedPortions.join(","), role,
      isIndividualTeacher, assignedClasses.join(","), teachingAssignments.join(","), allowed.join(","),
      branchClasses?.join(","), userPortion]);
  const portionRecords = useMemo(() => schoolRecords.filter((r) => {
    const key = normalizePortion(r.d.portion);
    return (!key || allowedPortions.includes(key)) && teacherScope(r)
      && branchScope(r) && salaryScope(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [schoolRecords, allowedPortions.join(","), isIndividualTeacher, role,
    assignedClasses.join(","), teachingAssignments.join(","), allowed.join(","),
    branchClasses?.join(","), userPortion]);
  const unassignedCount = isIndividualTeacher
    ? 0 : schoolRecords.filter((r) => !normalizePortion(r.d.portion)).length;
  // If Principal disables/deletes this teacher's login, sign them out.
  useEffect(() => {
    if (role === "Teacher" && teacherIdentity && dataQ.data
      && (!currentTeacher || currentTeacher.d.loginActive === "No" || currentTeacher.d.status === "Left")) {
      setRole(""); setTeacherIdentity(null); setUserName(""); setUserPortion("");
      persistRemove("school-role");
      persistRemove("school-teacher");
      persistRemove("school-user-name");
      persistRemove("school-user-portion");
      setLoginError("Your teacher login has been disabled. Please contact the Principal/Admin.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, teacherIdentity, dataQ.data, currentTeacher?.id, currentTeacher?.d.loginActive, currentTeacher?.d.status]);
  useEffect(() => {
    if (isIndividualTeacher && assignedClassNames.length && !assignedClassNames.includes(attClass)) {
      setAttClass(assignedClassNames[0] ?? attClass);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isIndividualTeacher, assignedClassNames.join(",")]);
  const switchPortion = (next: string) => {
    setPortionView(next);
    persistSet("school-portion", next);
    setSelected(new Set()); setFilter("All"); setSearch("");
  };
  const defaultPortionFor = (moduleKey: string): string => {
    if (effectivePortion !== "all") return effectivePortion;
    if (SHARED_PORTION_MODULES.has(moduleKey)) return "shared";
    const def = normalizePortion(settings.defaultPortion);
    return def && allowedPortions.includes(def) ? def : (allowedPortions[0] ?? "girls");
  };
  const cur = settings.currency || "Rs";
  applyGradingScale(settings.gradingScale);
  const darkActive = settings.darkMode === "dark"
    || (settings.darkMode !== "light" && typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  const palette = darkActive ? activeTheme(settings).dark : activeTheme(settings).light;
  const darkVars = {
    ["--bg" as string]: palette.bg, ["--surface" as string]: palette.surface,
    ["--surface2" as string]: palette.surface2, ["--text" as string]: palette.text,
    ["--dim" as string]: palette.dim, ["--border" as string]: palette.border,
    ["--sidebar" as string]: palette.sidebar,
    ["--accent" as string]: settings.theme, ["--gold" as string]: activeTheme(settings).accent,
    ["--accent2" as string]: activeTheme(settings).accent,
    colorScheme: darkActive ? "dark" as const : "light" as const,
  };
  /* Linked teacher accounts: messages + notifications are scoped
     strictly — a teacher only ever sees their own thread/notifications;
     Admin/Principal see every teacher. Other roles see none. */
  const isOffice = role === "Admin" || role === "Principal";
  /* Everyone stays connected, each inside their allowed scope:
     Admin, Principal, Vice Principal and Coordinator
     share the full teacher inbox (portion-restricted roles only see
     their own portion's threads). Accountant and Reception can message
     teachers and see only the threads they started (with replies) —
     teacher requests to Admin/Principal stay private to leadership.
     A teacher only ever sees their own thread/notifications. */
  const fullInbox = isOffice || role === "Vice Principal"
    || COORDINATOR_ROLES.includes(role);
  const limitedInbox = role === "Accountant" || role === "Reception";
  const canMessageTeachers = fullInbox || limitedInbox;
  const myThreadIds = new Set(schoolRecords
    .filter((r) => r.module === "messages" && limitedInbox && r.d.fromRole === role)
    .map((r) => r.d.threadId || String(r.id)));
  const messageInMyPortions = (r: Rec) => {
    const key = normalizePortion(r.d.portion);
    return !key || allowedPortions.includes(key);
  };
  const messageRecords = schoolRecords.filter((r) => r.module === "messages")
    .filter((r) => (fullInbox && messageInMyPortions(r))
      || (limitedInbox && myThreadIds.has(r.d.threadId || String(r.id)))
      || (isIndividualTeacher && currentTeacher
        && ((r.d.teacherId && r.d.teacherId === String(currentTeacher.id))
          || (r.d.teacherName ?? "").trim() === (currentTeacher.d.name ?? "").trim()
          || (r.d.username ?? "").trim().toLowerCase() === (currentTeacher.d.username ?? "").trim().toLowerCase())));
  const notificationRecords = schoolRecords.filter((r) => r.module === "notifications")
    .filter((r) => (fullInbox && r.d.audience === "office" && messageInMyPortions(r))
      || (isIndividualTeacher && currentTeacher && r.d.audience === "teacher"
        && ((r.d.teacherId && r.d.teacherId === String(currentTeacher.id))
          || (r.d.teacherName ?? "").trim() === (currentTeacher.d.name ?? "").trim())));
  const pendingRequests = fullInbox ? messageRecords.filter((r) => r.d.requestStatus === "Pending") : [];
  const unreadForMe = canMessageTeachers
    ? messageRecords.filter((r) => r.d.direction === "teacher-to-office" && r.d.status === "Unread").length
      + pendingRequests.length
    : isIndividualTeacher
      ? messageRecords.filter((r) => r.d.direction === "office-to-teacher" && r.d.status === "Unread").length
        + notificationRecords.filter((r) => r.d.status === "Unread").length
      : 0;
  const alerts = useMemo(() => {
    const base = computeAlerts(records, settings, cur);
    const extra: AlertItem[] = [];
    if (canMessageTeachers) {
      pendingRequests.slice(0, 8).forEach((r) => extra.push({
        id: `req-${r.id}`, level: "warning", go: "messages", search: r.d.teacherName,
        title: `${r.d.category || "Request"} pending: ${r.d.teacherName}`,
        detail: `${r.d.title} • ${portionDisplayName(settings, r.d.portion)}${r.d.employeeId ? ` • ${r.d.employeeId}` : ""}`,
      }));
      messageRecords.filter((r) => r.d.direction === "teacher-to-office" && r.d.status === "Unread")
        .slice(0, 8).forEach((r) => extra.push({
          id: `msg-${r.id}`, level: "info", go: "messages", search: r.d.teacherName,
          title: `Message from ${r.d.teacherName}`,
          detail: r.d.title || r.d.body || "",
        }));
    }
    if (isIndividualTeacher) {
      notificationRecords.filter((r) => r.d.status === "Unread" && r.d.kind !== "message")
        .slice(0, 8).forEach((r) => extra.push({
          id: `notif-${r.id}`, level: "info", go: r.d.kind === "timetable" ? "timetable" : "messages",
          title: r.d.title || "Notification", detail: r.d.body || "",
        }));
      messageRecords.filter((r) => r.d.direction === "office-to-teacher" && r.d.status === "Unread")
        .slice(0, 8).forEach((r) => extra.push({
          id: `msg-${r.id}`, level: "info", go: "messages",
          title: `${r.d.category || "Message"} from ${r.d.fromRole || "Admin/Principal"}`,
          detail: r.d.title || r.d.body || "",
        }));
    }
    return [...extra, ...base];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, settings, cur, isOffice, isIndividualTeacher,
    messageRecords.map((r) => `${r.id}:${r.d.status}:${r.d.requestStatus}`).join(","),
    notificationRecords.map((r) => `${r.id}:${r.d.status}`).join(",")]);
  const pinned = (settings.pinnedModules || "").split(",").filter(Boolean);
  // Server value is authoritative (it knows the never-reuse counter);
  // the local estimate only covers a load that returned no value.
  const nextEmployeeId = dataQ.data?.nextEmployeeId || (() => {
    const prefix = (settings.employeePrefix || "EMP-").trim() || "EMP-";
    const start = Math.max(1, Number(settings.employeeStart) || 1);
    const maxExisting = schoolRecords.filter((r) => r.module === "teachers")
      .reduce((m, r) => Math.max(m, Number(/\d+$/.exec(r.d.employeeId ?? "")?.[0] ?? 0) || 0), 0);
    return `${prefix}${String(Math.max(start, maxExisting + 1)).padStart(3, "0")}`;
  })();
  const byModule = (m: string) => records.filter((r) => r.module === m);
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["school"] });
    void queryClient.invalidateQueries({ queryKey: ["login-directory"] });
    void queryClient.invalidateQueries({ queryKey: ["office-users"] });
  };
  const flash = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(""), 3500); };

  const saveMut = useMutation({
    mutationFn: (args: { id: number | null; module: string; data: string }) => api.saveRecord(args),
    onSuccess: (_data, args) => {
      invalidate(); setFormOpen(false);
      flash(args.module === "timetable"
        ? "Period saved — it has been delivered to the teacher's account with a notification."
        : "Saved successfully.");
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not save."),
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.deleteRecord({ id }),
    onSuccess: (_data, id) => {
      invalidate();
      const label = confirmDelete ? recordTitle(confirmDelete) : "Record";
      setConfirmDelete(null);
      if (view === "trash") flash("Permanently deleted.");
      else { setUndoDelete({ id, label }); window.setTimeout(() => setUndoDelete(null), 8000); }
    },
    onError: () => flash("Could not delete."),
  });

  const moduleNav = MODULES.filter((m) => enabled.includes(m.key)).map((m) => ({
    key: m.key, icon: m.icon,
    label: isIndividualTeacher && m.key === "fees" ? "Fees (My Class)"
      : isIndividualTeacher && m.key === "exams" ? "Results"
      : m.label,
  }));
  const navItems = [
    { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { key: "alerts", label: `Alerts${alerts.length ? ` (${alerts.length})` : ""}`, icon: Bell },
    { key: "messages", label: isIndividualTeacher ? "Messages" : "Messages & Requests", icon: MessageSquare },
    ...moduleNav.filter((n) => pinned.includes(n.key)),
    ...moduleNav.filter((n) => !pinned.includes(n.key)),
    { key: "reports", label: "Reports", icon: BarChart3 },
    { key: "users", label: "Users", icon: ShieldCheck },
    { key: "activity", label: "Activity Log", icon: History },
    { key: "trash", label: `Recycle Bin${trashRecords.length ? ` (${trashRecords.length})` : ""}`, icon: Trash },
    { key: "settings", label: "Settings", icon: Settings },
  ].filter((n) => allowed.includes(n.key));
  const goView = (v: string, searchTerm = "") => {
    setView(v); setSearch(searchTerm); setFilter("All"); setSelected(new Set());
    setTeacherMoreOpen(false);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    if (v === "attendance") {
      // Attendance opens straight on today's student name list: if the
      // remembered class has no students, jump to the first class that
      // does (a teacher's records are already scoped to their own
      // in-charge class, so only their students can appear).
      setAttDate(today()); setAttMarks({});
      const roster = records.filter((r) => r.module === "students"
        && r.d.status !== "Left" && r.d.status !== "Graduated");
      if (roster.length && !roster.some((r) => r.d.className === attClass)) {
        const firstClass = CLASSES.find((c) => roster.some((r) => r.d.className === c))
          ?? roster[0]?.d.className;
        if (firstClass) setAttClass(firstClass);
      }
    }
    if (v === "settings") setSettingsDraft({ ...settings });
    setRecentViews((prev) => {
      const next = [v, ...prev.filter((x) => x !== v)].slice(0, 6);
      localStorage.setItem("school-recent", JSON.stringify(next));
      return next;
    });
  };

  /* Keyboard shortcuts: keys come from Settings → Keyboard
     Shortcuts (saved in server settings), defaults Ctrl+K search,
     Ctrl+P print preview/report (same tab), Alt+letter module
     jumps, Alt+/ or ? help list. While typing in a field only
     Ctrl combos work, so normal typing never triggers a jump.
     Jumps respect role permissions. Changed keys work at once. */
  useEffect(() => {
    const keys = parseKeyboardShortcuts(settings);
    const onShortcut = (e: KeyboardEvent) => {
      if (!role) return;
      const combo = eventShortcutCombo(e);
      if (!combo) return;
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA"
        || target.tagName === "SELECT" || target.isContentEditable);
      if (typing && !combo.startsWith("ctrl+")) return;
      const hit = (Object.keys(keys) as ShortcutId[]).find((id) => keys[id] === combo);
      /* ? opens the list only while Help is still on its default. */
      const helpByQuestion = !hit && combo === "shift+/" && keys.help === "alt+/";
      if (!hit && !helpByQuestion) return;
      e.preventDefault();
      const id = hit ?? "help";
      if (id === "search") { setGlobalSearchOpen(true); return; }
      if (id === "help") { setShortcutsOpen(true); return; }
      if (id === "print") {
        const btn = document.querySelector<HTMLButtonElement>("[data-print-now]");
        if (btn) btn.click();
        else flash(`Print ke liye pehle koi challan / report / card preview kholein, phir ${formatShortcutCombo(keys.print)} dabayein.`);
        return;
      }
      const dest = id;
      if (dest === "dashboard" || dest === "messages" || allowed.includes(dest)) goView(dest);
      else flash("Ye module aap ke role ke liye allowed nahi hai.");
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, allowed.join(","), view, settings.keyboardShortcuts]);

  async function doLogin(e: FormEvent) {
    e.preventDefault();
    const loginUsername = selectedLogin ? selectedLogin.username : username.trim();
    if (!loginUsername || !password) {
      setLoginError(selectedLogin ? "Enter your password." : "Enter your username and password.");
      return;
    }
    setLoginBusy(true);
    try {
      const res = await api.unifiedLogin({ username: loginUsername, password });
      if (!res.ok) {
        setLoginError(res.error === "disabled"
          ? "This login is disabled. Please contact the Principal/Admin."
          : selectedLogin
            ? `Wrong password for ${selectedLogin.name}. Please try again.`
            : "Wrong username or password. Please try again.");
        return;
      }
      setLoginError(""); setPassword(""); setView("dashboard");
      setSelectedLogin(null); setManualLogin(false); setLoginSearch("");
      if (res.kind === "teacher") {
        // Teacher dashboard, scoped to the classes assigned when this
        // teacher was added (in-charge e.g. Class 7 + teaching classes).
        const identity = { teacherId: res.teacherId, username: res.username };
        setTeacherIdentity(identity);
        persistSet("school-teacher", JSON.stringify(identity));
        setUserPortion(""); persistRemove("school-user-portion");
        setRole("Teacher"); persistSet("school-role", "Teacher");
        setUserName(res.name); persistSet("school-user-name", res.name);
        let assigned: string[] = [];
        try { assigned = JSON.parse(res.inChargeClasses) as string[]; } catch { assigned = []; }
        const firstPortion = assigned[0]?.split("|")[0] || normalizePortion(res.portion) || "boys";
        switchPortion(firstPortion);
        flash(assigned.length
          ? `Welcome, ${res.name}. In-charge: ${assigned.map((x) => inChargeLabel(settings, x)).join(", ")}.`
          : `Welcome, ${res.name}. No in-charge class assigned yet — ask Admin/Principal to assign one.`);
      } else {
        setTeacherIdentity(null); persistRemove("school-teacher");
        setRole(res.role); persistSet("school-role", res.role);
        setUserName(res.name); persistSet("school-user-name", res.name);
        setUserPortion(res.portion || ""); persistSet("school-user-portion", res.portion || "");
        if (res.portion && normalizePortion(res.portion)) switchPortion(normalizePortion(res.portion));
        flash(`Welcome, ${res.name} (${res.role}).`);
      }
    } catch { setLoginError("Could not sign in. Please try again."); }
    finally { setLoginBusy(false); }
  }
  function logout() {
    setRole(""); setTeacherIdentity(null); setUserName(""); setUserPortion("");
    persistRemove("school-user-portion");
    setSelectedLogin(null); setManualLogin(false); setPassword(""); setLoginError("");
    persistRemove("school-role");
    persistRemove("school-teacher");
    persistRemove("school-user-name");
    void directoryQ.refetch();
  }

  const cfg = MODULES.find((m) => m.key === view);
  const allClassOptions = (settings.classes || "").split(",").map((s) => s.trim()).filter(Boolean);
  // An individual teacher only ever picks from their in-charge classes.
  const classOptions = isIndividualTeacher && assignedClassNames.length
    ? assignedClassNames
    : branchClasses?.length ? branchClasses.filter((c) => allClassOptions.includes(c))
    : allClassOptions;
  const subjectOptions = (settings.subjects || "").split(",").map((s) => s.trim()).filter(Boolean);

  function openAdd(prefill: Record<string, string> = {}) {
    if (!cfg) return;
    if (cfg.key === "staffAttendance" && !isIndividualTeacher) {
      // Add on Staff Attendance = the whole teacher list at once,
      // name-wise with Present/Absent/Leave/Late in front of each
      // name — exactly like student class attendance.
      document.getElementById("staff-attendance-sheet")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (cfg.key === "attendance") {
      // Add on Attendance = the whole class at once: every student of
      // the class appears name-wise with Present/Absent/Leave/Late in
      // front of each name. A teacher's in-charge class comes up
      // automatically (their records are already scoped to it); for
      // Admin/Principal the class already selected — or the first
      // class that actually has students — opens, and changing the
      // class in the sheet instantly lists that class's students.
      const roster = records.filter((r) => r.module === "students"
        && r.d.status !== "Left" && r.d.status !== "Graduated");
      const hasStudents = (c: string) => roster.some((r) => r.d.className === c);
      const chosen = hasStudents(attClass) && classOptions.includes(attClass)
        ? attClass
        : classOptions.find(hasStudents)
          ?? (classOptions.includes(attClass) ? attClass : classOptions[0] ?? attClass);
      if (chosen !== attClass) { setAttClass(chosen); setAttMarks({}); }
      setAttSheetError("");
      setAttSheetOpen(true);
      return;
    }
    const init: Record<string, string> = {};
    cfg.fields.forEach((f) => {
      init[f.key] = f.type === "select" ? (f.options?.[0] ?? "") : f.type === "date" ? today() : f.type === "number" ? "0" : "";
      if (f.key === "year") init[f.key] = String(new Date().getFullYear());
      if (f.key === "month") init[f.key] = thisMonth();
      if (f.key === "admissionNo") init[f.key] = `${settings.admissionPrefix}${1000 + schoolRecords.filter((r) => r.module === "students").length + 1}`;
      if (f.key === "employeeId" && cfg.key === "teachers") init[f.key] = nextEmployeeId;
      if (f.key === "status" && cfg.key === "students") init[f.key] = "Active";
      if (f.key === "status" && cfg.key === "fees") init[f.key] = "Unpaid";
      if (f.key === "status" && cfg.key === "leaves") init[f.key] = "Pending";
      if (f.key === "status" && cfg.key === "notices") init[f.key] = "Published";
      if (f.key === "status" && cfg.key === "events") init[f.key] = "Scheduled";
      if (f.key === "status" && cfg.key === "inquiries") init[f.key] = "New";
      if (f.key === "status" && cfg.key === "accounts") init[f.key] = "Cleared";
      if (f.key === "barcode") init[f.key] = `BK-${String(1000 + schoolRecords.filter((r) => r.module === "library").length + 1)}`;
      if (f.key === "voucherNo") init[f.key] = `VCH-${100 + schoolRecords.filter((r) => r.module === "accounts").length + 1}`;
      if (f.key === "leaveBalance") init[f.key] = "12";
    });
    init.portion = defaultPortionFor(cfg.key);
    if (cfg.key === "timetable") {
      init.period = "1"; init.startTime = "08:00"; init.endTime = "08:45";
      init.day = todayDayName() === "Sunday" ? "Monday" : todayDayName();
      init.teacher = ""; init.teacherId = ""; init.employeeId = ""; init.section = "";
    }
    Object.assign(init, prefill);
    if (cfg.key === "teachers") {
      init.inChargeClasses = "[]"; init.teachingAssignments = "[]";
      init.username = ""; init.loginPassword = ""; init.loginActive = "Yes";
    }
    setShowTeacherPassword(false); setCoInchargeConfirm(false); setInChargeQuery("");
    setTeacherSearch(""); setConflictAck("");
    setForm(init); setEditing(null); setFormError(""); setFormOpen(true);
  }
  function openEdit(rec: Rec) {
    const next: Record<string, string> = { ...rec.d, portion: normalizePortion(rec.d.portion) || defaultPortionFor(rec.module) };
    if (rec.module === "teachers") {
      next.inChargeClasses = JSON.stringify(parseInCharge(rec.d));
      next.teachingAssignments = JSON.stringify(parseTeaching(rec.d));
      next.loginPassword = "";
      next.loginActive = rec.d.loginActive ?? (rec.d.username ? "Yes" : "No");
      if (!next.username) {
        const taken = new Set(schoolRecords.filter((r) => r.module === "teachers" && r.id !== rec.id)
          .map((r) => (r.d.username ?? "").toLowerCase()).filter(Boolean));
        next.username = suggestUsername(rec.d.name ?? "", taken);
        if (rec.d.hasLogin !== "Yes") next.loginActive = "No";
      }
    }
    setShowTeacherPassword(false); setCoInchargeConfirm(false); setInChargeQuery("");
    setTeacherSearch(""); setConflictAck("");
    setForm(next); setEditing(rec); setFormError(""); setFormOpen(true);
  }
  function submitForm(e: FormEvent) {
    e.preventDefault();
    if (!cfg) return;
    const missing = cfg.fields.find((f) => f.required && !(form[f.key] ?? "").trim());
    if (missing) { setFormError(`${missing.label} is required.`); return; }
    const clean = { ...form };
    if (clean.photo && !studentPhotoOf(clean)) {
      setFormError("That student photo could not be read. Remove it and upload the photo again.");
      return;
    }
    if (JSON.stringify(clean).length > 19500) {
      setFormError("This record is too large to save — the student photo may be too big. Remove the photo and upload it again; it will be resized automatically.");
      return;
    }
    clean.portion = normalizePortion(clean.portion) || defaultPortionFor(cfg.key);
    // Related records inherit the person's portion so wings never mix.
    const studentPerson = schoolRecords.find((r) => r.module === "students"
      && [clean.studentName, clean.applicantName, clean.issuedTo].filter(Boolean).includes(r.d.name ?? ""));
    const teacherPerson = schoolRecords.find((r) => r.module === "teachers"
      && [clean.teacherName, clean.teacher, clean.applicantName].filter(Boolean).includes(r.d.name ?? ""));
    const inheritFromStudent = ["fees", "attendance", "exams", "leaves", "library"].includes(cfg.key);
    const inheritFromTeacher = ["payroll", "staffAttendance", "timetable", "homework", "leaves"].includes(cfg.key);
    if (inheritFromStudent && studentPerson && normalizePortion(studentPerson.d.portion)) {
      clean.portion = normalizePortion(studentPerson.d.portion);
    } else if (inheritFromTeacher && teacherPerson && normalizePortion(teacherPerson.d.portion)
      && !(isIndividualTeacher && assignedPortions.includes(clean.portion))) {
      clean.portion = normalizePortion(teacherPerson.d.portion);
    }
    if (cfg.key === "teachers") {
      const assigned = parseInCharge({ ...clean, classTeacherOf: "" });
      clean.inChargeClasses = JSON.stringify(assigned);
      clean.teachingAssignments = JSON.stringify(parseTeaching(clean));
      clean.classTeacherOf = assigned[0]?.split("|")[1] ?? "";
      clean.username = (clean.username ?? "").trim();
      clean.loginActive = clean.loginActive === "Yes" ? "Yes" : "No";
      if (clean.username && !/^[A-Za-z0-9._-]{3,40}$/.test(clean.username)) {
        setFormError("Login username must be 3-40 characters: letters, numbers, dot, dash or underscore.");
        return;
      }
      const duplicate = schoolRecords.some((r) => r.module === "teachers" && r.id !== editing?.id
        && clean.username
        && (r.d.username ?? "").trim().toLowerCase() === clean.username.toLowerCase())
        || (directoryQ.data?.office ?? []).some((u) => clean.username
          && u.username.toLowerCase() === clean.username.toLowerCase());
      if (duplicate) {
        setFormError(`Username "${clean.username}" is already taken. Choose a different username.`);
        return;
      }
      if (clean.loginPassword && clean.loginPassword.length < 6) {
        setFormError("Login password must be at least 6 characters.");
        return;
      }
      if (clean.loginActive === "Yes") {
        if (!clean.username) { setFormError("Set a login username for this teacher, or turn Login Active off."); return; }
        if (!clean.loginPassword && editing?.d.hasLogin !== "Yes") {
          setFormError("Set a login password for this teacher, or turn Login Active off.");
          return;
        }
      }
      const conflicts = schoolRecords
        .filter((r) => r.module === "teachers" && r.id !== editing?.id)
        .flatMap((r) => parseInCharge(r.d)
          .filter((entry) => assigned.some((a) => inChargeOverlap(a, entry)))
          .map((entry) => `${inChargeLabel(settings, entry)} is already in-charge of ${r.d.name}`));
      if (conflicts.length && !coInchargeConfirm) {
        setFormError(`Co-incharge warning: ${Array.from(new Set(conflicts)).join("; ")}. Tick "Allow co-incharge" below the In-charge Classes list to save anyway.`);
        return;
      }
    }
    if ((cfg.key === "students" || cfg.key === "teachers") && !allowedPortions.includes(clean.portion)) {
      setFormError(`Portion is required — choose ${allowedPortions.map((k) => portionDisplayName(settings, k)).join(", ")}.`);
      return;
    }
    if (cfg.key === "fees") {
      const total = feeTotal(clean);
      if (num(clean.paidAmount) >= total && total > 0) clean.status = "Paid";
      else if (num(clean.paidAmount) > 0) clean.status = "Partial";
    }
    if (cfg.key === "expenses") {
      if (!["Accountant", "Admin"].includes(role)) {
        setFormError("Expenses are run by the Accountant. Principal/Vice Principal can view the month-end report.");
        return;
      }
      if (!clean.status) clean.status = "Paid";
      if (!clean.date) clean.date = today();
    }
    if (cfg.key === "payroll") {
      if (role !== "Principal") {
        setFormError("Salaries are managed by the Principal. The Accountant pays approved salaries from the Salaries panel.");
        return;
      }
      if (!clean.approvalStatus) clean.approvalStatus = "Pending Principal Approval";
      if (teacherPerson) {
        if (!clean.employeeId) clean.employeeId = teacherPerson.d.employeeId ?? "";
        if (!clean.bankAccount) clean.bankAccount = teacherPerson.d.bankAccount ?? "";
        if (!num(clean.basic)) clean.basic = teacherPerson.d.salary ?? "0";
        const c = salaryCalc(teacherPerson, clean.month || thisMonth(),
          num(clean.year) || new Date().getFullYear(),
          schoolRecords.filter((r) => r.module === "staffAttendance"),
          schoolRecords.filter((r) => r.module === "leaves"), settings,
          schoolRecords.filter((r) => r.module === "events"));
        clean.workingDays = String(c.workingDays);
        clean.absentDays = String(c.absentDays);
        clean.perDaySalary = String(c.perDaySalary);
        clean.absentDeduction = String(c.absentDeduction);
      }
    }
    // Individual teacher guards: fees are view/print unless Admin
    // enabled collecting; marks entry only for own teaching
    // class+subject and only for students of that class.
    if (isIndividualTeacher && cfg.key === "fees") {
      if (!teacherCanCollectFees) {
        setFormError("Fee collecting is off for teachers. Ask Admin to enable it in Settings → Teacher Accounts.");
        return;
      }
      if (!assignedStudentKeys.has(`${(clean.studentName ?? "").trim().toLowerCase()}|${normalizePortion(clean.portion)}`)) {
        setFormError("You can only manage fees of students in your in-charge class.");
        return;
      }
    }
    if (isIndividualTeacher && cfg.key === "exams") {
      if (!teacherCanEnterMarks) {
        setFormError("Marks entry is off for teachers. Ask Admin to enable it in Settings → Teacher Accounts.");
        return;
      }
      const probe: Rec = { id: editing?.id ?? 0, module: "exams", d: clean };
      if (!examInTeaching(probe, teachingAssignments, teachingStudents)) {
        setFormError("You can only enter marks for your own teaching class and subject, for students of that class.");
        return;
      }
    }
    if (cfg.key === "timetable") {
      if (isIndividualTeacher) {
        setFormError("Only Admin/Principal can change the timetable. Send a Timetable Change Request from Messages.");
        return;
      }
      const teacherRec = schoolRecords.find((r) => r.module === "teachers"
        && ((clean.teacherId && String(r.id) === clean.teacherId)
          || (r.d.name ?? "").trim() === (clean.teacher ?? "").trim()));
      if (!teacherRec) {
        setFormError("Choose a teacher from the list — the period is delivered to that teacher's account.");
        return;
      }
      clean.teacher = teacherRec.d.name ?? clean.teacher ?? "";
      clean.teacherId = String(teacherRec.id);
      clean.employeeId = teacherRec.d.employeeId ?? "";
      clean.portion = normalizePortion(clean.portion) || normalizePortion(teacherRec.d.portion);
      const conflicts = timetableConflicts(settings, clean,
        schoolRecords.filter((r) => r.module === "timetable"), editing?.id ?? null);
      if (conflicts.length) {
        if (settings.timetableConflict !== "warn") {
          setFormError(`Timetable conflict — not saved. ${conflicts.join(" ")} Change the day, time, teacher, class or room, or set conflict handling to Warn in Settings.`);
          return;
        }
        const ackKey = JSON.stringify(clean);
        if (conflictAck !== ackKey) {
          setConflictAck(ackKey);
          setFormError(`Conflict warning: ${conflicts.join(" ")} Press Save again to save anyway.`);
          return;
        }
      }
    }
    if (cfg.key === "staffAttendance") {
      const teacherRec = schoolRecords.find((r) => r.module === "teachers"
        && ((clean.teacherId && String(r.id) === clean.teacherId)
          || (r.d.name ?? "").trim() === (clean.teacherName ?? "").trim()));
      if (teacherRec) {
        clean.teacherId = String(teacherRec.id);
        clean.teacherName = teacherRec.d.name ?? clean.teacherName ?? "";
        clean.employeeId = teacherRec.d.employeeId ?? "";
        clean.portion = normalizePortion(teacherRec.d.portion) || clean.portion;
      }
      if (isIndividualTeacher) {
        setFormError("Mark your own attendance from My Attendance Today on your dashboard. Corrections are done by Admin/Principal, or send them a correction request from Messages.");
        return;
      }
      if (!clean.source) clean.source = "Manual";
    }
    clean.updatedBy = isIndividualTeacher && currentTeacher
      ? (currentTeacher.d.name ?? "Teacher") : role;
    clean.updatedAt = new Date().toISOString();
    if (!editing) clean.createdBy = clean.updatedBy;
    saveMut.mutate({ id: editing?.id ?? null, module: cfg.key, data: JSON.stringify(clean) });
  }
  async function quickUpdate(rec: Rec, patch: Record<string, string>, msg: string) {
    setBusy(true);
    try {
      await api.saveRecord({ id: rec.id, module: rec.module, data: JSON.stringify({
        ...rec.d, ...patch,
        updatedBy: isIndividualTeacher && currentTeacher ? (currentTeacher.d.name ?? "Teacher") : role,
        updatedAt: new Date().toISOString(),
      }) });
      invalidate(); flash(msg);
    }
    catch { flash("Could not update."); } finally { setBusy(false); }
  }
  function whatsappFee(rec: Rec) {
    const student = schoolRecords.find((r) => r.module === "students"
      && (r.d.name ?? "").trim().toLowerCase() === (rec.d.studentName ?? "").trim().toLowerCase()
      && normalizePortion(r.d.portion) === normalizePortion(rec.d.portion))
      ?? schoolRecords.find((r) => r.module === "students"
        && (r.d.name ?? "").trim().toLowerCase() === (rec.d.studentName ?? "").trim().toLowerCase());
    const link = feeWhatsappLink(settings, cur, rec, student);
    if (!link) {
      flash(`No parent mobile number saved for ${rec.d.studentName}. Add Parent Phone in Students, then WhatsApp will open with the fee message ready.`);
      return;
    }
    window.open(link, "_blank", "noopener,noreferrer");
    flash(`WhatsApp opened for ${rec.d.studentName}'s parent (${student?.d.phone}) with the fee message ready — press Send in WhatsApp.`);
  }
  async function loadSample() {
    setBusy(true);
    try { await api.bulkInsert({ items: sampleData() }); invalidate(); flash("Sample data loaded. You can delete it anytime from Settings."); }
    catch (e) { flash(`Could not load sample data: ${e instanceof Error ? e.message : "please try again."}`); }
    finally { setBusy(false); }
  }

  const students = byModule("students").filter((r) => r.d.status !== "Left" && r.d.status !== "Graduated");
  const teachers = byModule("teachers");
  const fees = byModule("fees");
  const attendance = byModule("attendance");
  // Mark Class Attendance list: name-wise (A–Z), one row per student.
  // A student's shown status is the tap just made, else the status
  // already saved for the selected date, else Not Marked.
  const attStudents = students.filter((s) => s.d.className === attClass).sort(compareStudentNames);
  const attStatusOf = (s: Rec): string => attMarks[String(s.id)]
    ?? attendance.find((a) => a.d.studentName === s.d.name && a.d.date === attDate
      && normalizePortion(a.d.portion) === normalizePortion(s.d.portion))?.d.status
    ?? "";
  const attCounts: Record<string, number> = {};
  [...ATT_MARK_OPTIONS, "Not Marked"].forEach((st) => {
    attCounts[st] = attStudents.filter((s) => (attStatusOf(s) || "Not Marked") === st).length;
  });
  // One Save for the whole class list: every student's ticked status
  // is written together (updating that date's record if it already
  // exists). Returns an error message to show, or null on success.
  async function saveClassAttendance(): Promise<string | null> {
    if (!attDate) return "Select a date first, then save attendance.";
    if (!attStudents.length) {
      return `No students in ${attClass} yet. Add students first from Students, then mark attendance here.`;
    }
    const unmarked = attStudents.filter((s) => !attStatusOf(s));
    if (unmarked.length) {
      return `${unmarked.length} student(s) still Not Marked — tap Present, Absent, Leave or Late for every name, or use Mark All Present.`;
    }
    setBusy(true);
    try {
      for (const s of attStudents) {
        const status = attStatusOf(s);
        const existing = attendance.find((a) => a.d.studentName === s.d.name && a.d.date === attDate
          && normalizePortion(a.d.portion) === normalizePortion(s.d.portion));
        const who = isIndividualTeacher && currentTeacher ? (currentTeacher.d.name ?? "Teacher") : role;
        await api.saveRecord({
          id: existing?.id ?? null, module: "attendance",
          data: JSON.stringify({
            ...existing?.d,
            portion: normalizePortion(s.d.portion) || defaultPortionFor("attendance"),
            studentName: s.d.name, className: attClass, section: s.d.section ?? "",
            date: attDate, status, remarks: existing?.d.remarks ?? "",
            updatedBy: who, updatedAt: new Date().toISOString(),
            ...(existing ? {} : { createdBy: who }),
          }),
        });
      }
      invalidate();
      setAttMarks({});
      flash(`Attendance saved for ${attClass} (${attStudents.length} students) — Present ${attCounts.Present ?? 0}, Absent ${attCounts.Absent ?? 0}, Leave ${attCounts.Leave ?? 0}, Late ${attCounts.Late ?? 0}.`);
      return null;
    } catch {
      return "Could not save attendance. Please try again.";
    } finally { setBusy(false); }
  }
  const feeCollected = fees.reduce((s, r) => s + num(r.d.paidAmount), 0);
  const feePending = fees.reduce((s, r) => s + Math.max(0, feeTotal(r.d) - num(r.d.paidAmount)), 0);
  const todayAtt = attendance.filter((r) => r.d.date === today());
  const presentToday = todayAtt.filter((r) => r.d.status === "Present" || r.d.status === "Late").length;
  const attPct = todayAtt.length ? Math.round((presentToday / todayAtt.length) * 100) : 0;
  const payrollPending = byModule("payroll").filter((r) => r.d.status === "Pending")
    .reduce((s, r) => s + payrollNet(r.d), 0);

  if (dataQ.isPending) return <div className="min-h-screen grid place-items-center bg-[var(--bg)] text-[var(--dim)]">Loading school system…</div>;
  // A load failure never dead-ends the app. Before sign-in, the login
  // screen still opens (tiles come from the directory / built-in office
  // list, passwords are checked on the server) with a reconnecting
  // banner, while the data query keeps retrying in the background.
  // After sign-in, show a clear reconnecting screen with the real
  // reason, automatic retry, and manual Retry / Reload buttons.
  if (dataQ.error && role) return (
    <div className="min-h-screen grid place-items-center bg-[var(--bg)] px-4">
      <div className="text-center max-w-md">
        <p className="text-[var(--text)] font-display text-2xl font-extrabold mb-2">Reconnecting to the system…</p>
        <p className="text-[var(--dim)] text-sm mb-1">Your school data is safe. This is usually a brief connection or server hiccup — the system is trying again automatically every few seconds.</p>
        <p className="text-[var(--dim)] text-xs mb-5 break-words">{dataQ.error instanceof Error ? dataQ.error.message : "Connection problem."}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => dataQ.refetch()} className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] font-semibold">Retry Now</button>
          <button type="button" onClick={() => window.location.reload()} className="px-5 py-2.5 rounded-xl border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--text)] font-semibold">Reload Page</button>
        </div>
      </div>
    </div>
  );

  if (!role) {
    // User tiles: Office (Admin, Principal, Accountant, Reception +
    // extra office users) and Teachers (each labelled with the class
    // they are in-charge of). Directory comes from the server; the
    // local fallback keeps the four office tiles visible while it
    // loads and mirrors teacher tiles from the loaded records.
    const officeTiles = directoryQ.data?.office ?? OFFICE_ROLE_LIST
      .map((r) => ({
        id: `default-${r}`, name: r,
        username: r === "Vice Principal" ? "viceprincipal"
          : r === "Coordinator" ? "coordinator"
          : r.toLowerCase(),
        role: r, portion: "",
        active: true, isDefault: true,
      }));
    const teacherTiles = (directoryQ.data?.teachers ?? schoolRecords
      .filter((r) => r.module === "teachers" && r.d.username && r.d.hasLogin === "Yes"
        && r.d.loginActive !== "No" && r.d.status !== "Left")
      .map((r) => ({
        id: r.id, name: r.d.name ?? r.d.username ?? "", username: r.d.username ?? "",
        portion: r.d.portion ?? "", employeeId: r.d.employeeId ?? "",
        subject: r.d.subject ?? "",
        inChargeClasses: JSON.stringify(parseInCharge(r.d)),
        teachingAssignments: JSON.stringify(parseTeaching(r.d)),
      }))).map((t) => {
        let entries: string[] = [];
        try { entries = JSON.parse(t.inChargeClasses) as string[]; } catch { entries = []; }
        return { ...t, entries };
      });
    const loginQ = loginSearch.trim().toLowerCase();
    const shownOffice = officeTiles.filter((u) => !loginQ
      || `${u.name} ${u.username} ${u.role}`.toLowerCase().includes(loginQ));
    const shownTeachers = teacherTiles.filter((t) => {
      const portionKeys = Array.from(new Set([
        normalizePortion(t.portion),
        ...t.entries.map((e) => normalizePortion(e.split("|")[0])),
      ].filter(Boolean)));
      const matchPortion = loginPortion === "all" || portionKeys.includes(loginPortion);
      const matchQ = !loginQ || `${t.name} ${t.username} ${t.subject} ${t.entries.map(inChargeTileLabel).join(" ")} ${portionDisplayName(settings, t.portion)}`
        .toLowerCase().includes(loginQ);
      return matchPortion && matchQ;
    });
    const pickLogin = (kind: "office" | "teacher", username: string, name: string, subtitle: string) => {
      setSelectedLogin({ kind, username, name, subtitle });
      setManualLogin(false); setPassword(""); setLoginError("");
    };
    const backToUsers = () => {
      setSelectedLogin(null); setManualLogin(false); setPassword(""); setLoginError("");
    };
    return (
    <div className="min-h-screen bg-[var(--bg)]" style={darkVars}>
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-7xl px-3 sm:px-4 pt-3 pb-safe lg:pt-6">
        <div className="grid lg:grid-cols-2 gap-4 lg:gap-6 items-stretch">
        <div className="relative overflow-hidden rounded-[2.5rem] shadow-xl min-h-[26rem] sm:min-h-[30rem] lg:min-h-[calc(100vh-3rem)] flex">
          <img src={campusImg} alt="School campus with students walking in and the school bus" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 8%, ${settings.theme}99 48%, ${settings.theme}f2 86%)` }} aria-hidden="true" />
          <div className="relative mt-auto p-6 sm:p-9 text-white w-full">
            <div className="flex items-center gap-3 mb-2">
              <span className="rounded-3xl bg-white/95 p-1.5 shadow-lg"><SchoolLogo settings={settings} className="w-20 h-20" iconSize={42} /></span>
              <div className="min-w-0">
                <h1 className="font-display text-4xl sm:text-5xl font-extrabold leading-[1.05] drop-shadow-lg">{settings.schoolName}</h1>
                <p className="text-base sm:text-lg font-bold text-white drop-shadow mt-1">{settings.tagline} • Session {settings.session}</p>
              </div>
            </div>
            <p className="text-base sm:text-lg font-semibold text-white drop-shadow max-w-lg mt-2">School Management System — students, teachers, fees, attendance, exams and timetable in one place. Click your name to sign in; a teacher opens straight into their own in-charge class.</p>
            <div className="flex flex-wrap gap-1.5 mt-3">
              {PORTIONS.map((x) => (
                <span key={x.key} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white shadow" style={portionPillStyle(x.key)}>
                  <x.icon size={12} />{portionDisplayName(settings, x.key)}
                </span>
              ))}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white shadow" style={{ background: "var(--gold)" }}>
                <Sparkles size={12} />{activeTheme(settings).name} Theme
              </span>
            </div>
          </div>
        </div>
        <div className="min-w-0">
        <form onSubmit={doLogin} className="bg-[var(--surface)] border-2 rounded-[2rem] p-5 sm:p-7 shadow-lg" style={{ borderColor: settings.theme }}>
          {dataQ.error && (
            <div role="status" className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
              Connection hiccup — reconnecting automatically… You can still sign in; your data will appear as soon as the connection is back.
              <button type="button" onClick={() => { dataQ.refetch(); directoryQ.refetch(); }} className="ml-2 underline font-extrabold">Retry now</button>
            </div>
          )}
          {selectedLogin ? (
            <div>
              <button type="button" onClick={backToUsers} aria-label="Back to all users"
                className="inline-flex items-center gap-1.5 text-sm font-extrabold mb-4" style={{ color: settings.theme }}>
                <ArrowLeft size={16} />All Users
              </button>
              <div className="flex items-center gap-4 rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface2)] p-5 mb-5">
                <span className="w-20 h-20 rounded-full grid place-items-center text-white font-display text-2xl font-extrabold shadow-lg shrink-0"
                  style={{ background: `linear-gradient(135deg, ${settings.theme}, var(--gold))` }} aria-hidden="true">
                  {initialsOf(selectedLogin.name)}
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--text)] leading-tight">{selectedLogin.name}</h2>
                  <p className="text-sm sm:text-base font-extrabold mt-0.5" style={{ color: settings.theme }}>{selectedLogin.subtitle}</p>
                  <p className="text-xs font-bold text-[var(--dim)] mt-0.5">@{selectedLogin.username}</p>
                </div>
              </div>
              <label className="text-sm font-semibold text-[var(--text)]" htmlFor="login-pwd">Password</label>
              <input {...FIELDS.unifiedLogin.password} id="login-pwd" type="password" autoComplete="current-password" autoFocus value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={`Enter ${selectedLogin.name}'s password`} aria-label="Password"
                className="w-full mt-1.5 mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3.5 text-base" />
              {loginError && <p role="alert" className="text-sm font-semibold text-red-600 mb-3">{loginError}</p>}
              <button type="submit" disabled={loginBusy} aria-label={`Sign in as ${selectedLogin.name}`}
                className="w-full py-4 rounded-2xl text-white text-base font-extrabold shadow-md transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60" style={{ background: settings.theme }}>
                {loginBusy ? "Signing in…" : `Sign In as ${selectedLogin.name}`}
              </button>
              <p className="text-[11px] text-[var(--dim)] mt-3 leading-relaxed">
                {selectedLogin.kind === "teacher"
                  ? "Your dashboard opens according to your classes: in-charge attendance and fees, teaching-class results, your timetable, your own attendance and messages from Admin/Principal."
                  : "Your dashboard opens with your role's permissions."}
              </p>
            </div>
          ) : manualLogin ? (
            <div>
              <button type="button" onClick={backToUsers} aria-label="Back to all users"
                className="inline-flex items-center gap-1.5 text-sm font-extrabold mb-4" style={{ color: settings.theme }}>
                <ArrowLeft size={16} />All Users
              </button>
              <h2 className="font-display text-2xl font-extrabold flex items-center gap-2 text-[var(--text)] mb-4">
                <ShieldCheck size={22} style={{ color: settings.theme }} />Sign In Manually
              </h2>
              <label className="text-sm font-semibold text-[var(--text)]" htmlFor="login-username">Username</label>
              <input {...FIELDS.unifiedLogin.username} id="login-username" type="text" autoComplete="username" autoFocus value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. admin or muhammad" aria-label="Username"
                className="w-full mt-1.5 mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3 text-base" />
              <label className="text-sm font-semibold text-[var(--text)]" htmlFor="login-pwd">Password</label>
              <input {...FIELDS.unifiedLogin.password} id="login-pwd" type="password" autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password" aria-label="Password"
                className="w-full mt-1.5 mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3 text-base" />
              {loginError && <p role="alert" className="text-sm font-semibold text-red-600 mb-3">{loginError}</p>}
              <button type="submit" disabled={loginBusy} aria-label="Sign In"
                className="w-full py-4 rounded-2xl text-white text-base font-extrabold shadow-md transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60" style={{ background: settings.theme }}>
                {loginBusy ? "Signing in…" : "Sign In"}
              </button>
            </div>
          ) : (
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold flex items-center gap-2 text-[var(--text)]">
                <Users size={24} style={{ color: settings.theme }} />Who is signing in?
              </h2>
              <p className="text-sm text-[var(--dim)] mt-1.5 mb-4 leading-relaxed">
                Click your name, then enter your password. Teachers: your tile shows your
                in-charge class, and your dashboard opens for exactly those classes.
                <span className="block mt-1.5 font-semibold">Your login never expires on this device — you stay signed in until you tap Logout.</span>
              </p>
              <div className="relative mb-5">
                <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input type="search" aria-label="Search users" placeholder="Search by name, username or class (e.g. Class 7)…"
                  value={loginSearch} onChange={(e) => setLoginSearch(e.target.value)}
                  className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface2)] pl-10 pr-3 py-3 text-base" />
              </div>

              <h3 className="font-display text-base font-extrabold flex items-center gap-2 mb-2.5 text-[var(--text)]">
                <ShieldCheck size={18} style={{ color: settings.theme }} />Office
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--surface2)] text-[var(--dim)]">{shownOffice.length} user(s)</span>
              </h3>
              {shownOffice.length === 0 ? (
                <p className="text-sm text-[var(--dim)] mb-5">No office user matches your search.</p>
              ) : (
                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 mb-6">
                  {shownOffice.map((u) => (
                    <button key={u.id} type="button"
                      aria-label={`Sign in as ${u.name}, ${u.role}`}
                      onClick={() => pickLogin("office", u.username, u.name,
                        normalizePortion(u.portion) ? `${u.role} • ${portionDisplayName(settings, u.portion)}` : u.role)}
                      className="flex items-center gap-3 text-left rounded-[1.75rem] border-2 border-[var(--border)] bg-[var(--surface2)] p-5 shadow-sm transition hover:shadow-md active:scale-[0.99]">
                      <span className="w-14 h-14 rounded-full grid place-items-center text-white font-display text-lg font-extrabold shadow shrink-0"
                        style={{ background: `linear-gradient(135deg, ${OFFICE_ROLE_COLORS[u.role] ?? settings.theme}, var(--gold))` }} aria-hidden="true">
                        {initialsOf(u.name)}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-display font-extrabold text-[var(--text)] leading-snug break-words">{u.name}</span>
                        <span className="mt-1 inline-block px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white"
                          style={{ background: OFFICE_ROLE_COLORS[u.role] ?? settings.theme }}>{u.role}</span>
                        <span className="block text-[11px] font-bold text-[var(--dim)] mt-1 break-words">@{u.username}{normalizePortion(u.portion) ? ` • ${portionDisplayName(settings, u.portion)}` : ""}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <h3 className="font-display text-base font-extrabold flex items-center gap-2 mb-2.5 text-[var(--text)]">
                <GraduationCap size={18} style={{ color: settings.theme }} />Teachers
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--surface2)] text-[var(--dim)]">{shownTeachers.length} teacher(s)</span>
              </h3>
              <div className="flex flex-wrap gap-1.5 mb-3" role="group" aria-label="Filter teachers by portion">
                {[{ key: "all", label: "All" },
                  ...["boys", "girls"].map((k) => ({
                    key: k, label: portionDisplayName(settings, k),
                  }))].map((tab) => {
                  const active = loginPortion === tab.key;
                  const color = tab.key === "all" ? settings.theme : portionLight(tab.key);
                  return (
                    <button key={tab.key} type="button" aria-label={`Show ${tab.label} teachers`} aria-pressed={active}
                      onClick={() => setLoginPortion(tab.key)}
                      className={`px-3.5 py-2 rounded-full text-xs font-extrabold border ${active ? "text-white border-transparent shadow" : "bg-[var(--surface2)] border-[var(--border)] text-[var(--dim)]"}`}
                      style={active ? { background: color, color: tab.key === "all" ? "#fff" : portionColor(tab.key), border: `1px solid ${tab.key === "all" ? color : portionBorder(tab.key)}` } : undefined}>
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              {teacherTiles.length === 0 ? (
                <div className="rounded-[1.5rem] border border-dashed border-[var(--border)] bg-[var(--surface2)] p-4 mb-4">
                  <p className="text-sm font-bold text-[var(--text)]">No teacher logins yet</p>
                  <p className="text-xs text-[var(--dim)] mt-1 leading-relaxed">
                    When Admin/Principal adds a new teacher (Teachers → Add Teacher) with their
                    in-charge class, username and password, that teacher&apos;s tile appears here
                    automatically — for example &quot;Class 7 In-charge&quot;.
                  </p>
                </div>
              ) : shownTeachers.length === 0 ? (
                <p className="text-sm text-[var(--dim)] mb-4">No teacher matches your search in this portion.</p>
              ) : (
                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 mb-4 max-h-[30rem] overflow-y-auto pr-1 pb-1">
                  {shownTeachers.map((t) => {
                    const subtitle = t.entries.length
                      ? t.entries.map(inChargeTileLabel).join(" • ")
                      : "No in-charge class yet";
                    return (
                      <button key={t.id} type="button"
                        aria-label={`Sign in as ${t.name}, ${subtitle}`}
                        onClick={() => pickLogin("teacher", t.username, t.name,
                          `${subtitle} • ${portionDisplayName(settings, t.portion)}`)}
                        className="flex items-start gap-3 text-left rounded-[1.75rem] border-2 border-[var(--border)] bg-[var(--surface2)] p-5 shadow-sm transition hover:shadow-md active:scale-[0.99]">
                        <span className="w-14 h-14 rounded-full grid place-items-center text-white font-display text-lg font-extrabold shadow shrink-0"
                          style={{ background: portionLight(t.portion), color: portionColor(t.portion), border: `1px solid ${portionBorder(t.portion)}` }} aria-hidden="true">
                          {initialsOf(t.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-display font-extrabold text-[var(--text)] leading-tight">{t.name}</span>
                          <span className="flex flex-wrap gap-1 mt-1.5">
                            {t.entries.length ? t.entries.map((e) => (
                              <span key={e} className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white"
                                style={{ ...portionPillStyle(e.split("|")[0]) }}>
                                {inChargeTileLabel(e)}
                              </span>
                            )) : (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-900">
                                No in-charge class yet
                              </span>
                            )}
                          </span>
                          <span className="block text-[11px] font-bold text-[var(--dim)] mt-1.5">
                            @{t.username} • {portionDisplayName(settings, t.portion)}
                            {t.subject ? ` • ${t.subject}` : ""}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {loginError && <p role="alert" className="text-sm font-semibold text-red-600 mb-3">{loginError}</p>}
              <button type="button" onClick={() => { setManualLogin(true); setLoginError(""); }}
                aria-label="Type username manually"
                className="text-sm font-extrabold underline underline-offset-4" style={{ color: settings.theme }}>
                Type username manually
              </button>
              <p className="text-[11px] text-[var(--dim)] mt-3 leading-relaxed">
                Forgot your password? Ask Admin to reset it from Users (office users) or
                Teachers → Edit Teacher (teachers). Admin can also add more office users there —
                they appear here automatically.
              </p>
            </div>
          )}
        </form>
        <div className="mt-4 rounded-[2rem] border-2 border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 shadow-lg text-center">
          <p className="font-display text-lg font-extrabold text-[var(--text)] flex items-center justify-center gap-2">
            <Smartphone size={22} style={{ color: settings.theme }} />Android App
          </p>
          <p className="text-sm text-[var(--dim)] mt-1.5 mb-4 leading-relaxed">
            App aur website aik dusre se connected hain — dono aik hi server aur aik hi data use karte hain.
            Aik par change karo, dusre par foran dikhta hai.
          </p>
          <a href="/School-Management.apk" download="School-Management.apk"
            aria-label="Download Android App (APK)"
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-4 rounded-2xl text-white text-base font-extrabold shadow-md transition hover:brightness-110 active:scale-[0.99]"
            style={{ background: settings.theme }}>
            <Download size={20} />Download Android App (APK)
          </a>
          <p className="text-[11px] text-[var(--dim)] mt-3">Download karke file tap karo aur Install dabao. Agar Android permission mange to Allow kar do.</p>
        </div>
        </div>
        </div>
      </main>
    </div>
    );
  }

  const inputCls = "w-full rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-3 text-[15px]";
  const btnAccent = "inline-flex items-center gap-2 px-5 py-3 min-h-12 rounded-2xl text-white text-sm font-bold shadow-sm disabled:opacity-50";
  const btnGhost = "inline-flex items-center gap-2 px-4 py-3 min-h-12 rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] disabled:opacity-50";

  // The class attendance list, shared by the inline panel on the
  // Attendance page and the sheet that opens from Add — same class,
  // same date, same ticks in both places. Selecting a class instantly
  // lists every student of that class name-wise (A–Z), each with
  // Present / Absent / Leave / Late in front of their name.
  const renderAttendanceList = (sheet: boolean) => (
    <>
      <div className="flex flex-wrap gap-2 mb-3">
        <label className="text-xs font-bold text-[var(--dim)]">Class
          <select aria-label={sheet ? "Add attendance class" : "Attendance class"}
            className={inputCls + " mt-1 w-auto min-w-44"} value={attClass}
            onChange={(e) => { setAttClass(e.target.value); setAttMarks({}); setAttSheetError(""); }}>
            {(classOptions.includes(attClass) ? classOptions : [attClass, ...classOptions]).map((c) => (
              <option key={c} value={c}>
                {c} ({students.filter((s) => s.d.className === c).length} students)
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-[var(--dim)]">Date
          <input aria-label={sheet ? "Add attendance date" : "Attendance date"} type="date"
            className={inputCls + " mt-1 w-auto"} value={attDate}
            onChange={(e) => { setAttDate(e.target.value); setAttMarks({}); setAttSheetError(""); }} />
        </label>
        <span className="flex items-end gap-2 pb-0.5">
          <button type="button" className={btnGhost}
            aria-label={sheet ? "Use today in add attendance sheet" : "Use today for attendance"}
            onClick={() => { setAttDate(today()); setAttMarks({}); setAttSheetError(""); }}>Today</button>
          <button type="button" className={btnGhost}
            aria-label={sheet ? "Mark all students Present in add attendance sheet" : "Mark all students Present"}
            onClick={() => {
              const m: Record<string, string> = {};
              attStudents.forEach((s) => { m[String(s.id)] = "Present"; });
              setAttMarks(m); setAttSheetError("");
            }}>Mark All Present</button>
        </span>
      </div>
      {attStudents.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3"
          aria-label={sheet ? "Add attendance counts for selected class and date" : "Attendance counts for selected class and date"}>
          {[...ATT_MARK_OPTIONS, "Not Marked"].map((st) => (
            <span key={st} className="px-3 py-1.5 rounded-full text-xs font-extrabold text-white"
              style={{ background: ATT_MARK_COLORS[st] ?? "#64748b" }}>
              {st} ({attCounts[st] ?? 0})
            </span>
          ))}
          <span className="px-3 py-1.5 rounded-full text-xs font-extrabold bg-[var(--surface2)] border border-[var(--border)]">
            Total ({attStudents.length})
          </span>
        </div>
      )}
      {attStudents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface2)] p-5 text-center">
          <p className="font-display font-bold">No students in {attClass} yet</p>
          <p className="text-sm text-[var(--dim)] mt-1 mb-4">
            {isIndividualTeacher
              ? "Your in-charge class has no students added yet. Add the students first from Students, then come back — all their names will appear here for attendance."
              : "Add students to this class first from Students, then come back — all their names will appear here for attendance. Or select another class above."}
          </p>
          <button type="button" className={btnAccent} style={{ background: settings.theme }}
            aria-label={sheet ? "Add students first from add attendance sheet" : "Add students first"}
            onClick={() => { setAttSheetOpen(false); goView("students"); }}>
            <Plus size={16} />Add Students First
          </button>
        </div>
      ) : (
        <div className="grid xl:grid-cols-2 gap-4">
          {attStudents.map((s, idx) => {
            const current = attStatusOf(s);
            return (
              <div key={s.id} className="rounded-3xl bg-[var(--surface2)] px-5 py-4"
                style={current ? { background: `${ATT_MARK_COLORS[current]}14` } : undefined}>
                <div className="flex items-center gap-2.5 mb-2">
                  <StudentAvatar d={s.d} className="w-11 h-14" rounded="rounded-xl"
                    color={ATT_MARK_COLORS[current] ?? "#64748b"} />
                  <span className="flex-1 min-w-0">
                    <strong className="block leading-tight truncate">{idx + 1}. {s.d.name}</strong>
                    <span className="block text-xs text-[var(--dim)]">
                      Roll {s.d.roll || "—"}{s.d.section ? ` • Section ${s.d.section}` : ""}
                      {effectivePortion === "all" && normalizePortion(s.d.portion)
                        ? ` • ${portionDisplayName(settings, s.d.portion)}` : ""}
                      {current ? "" : " • Not Marked"}
                    </span>
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5" role="group"
                  aria-label={sheet ? `Mark attendance for ${s.d.name} in add attendance sheet` : `Mark attendance for ${s.d.name}`}>
                  {ATT_MARK_OPTIONS.map((st) => (
                    <button key={st} type="button" aria-pressed={current === st}
                      aria-label={sheet ? `Mark ${s.d.name} as ${st}` : `${s.d.name} ${st}`}
                      onClick={() => {
                        setAttMarks((p) => ({ ...p, [String(s.id)]: st }));
                        setAttSheetError("");
                      }}
                      className={`relative min-h-11 px-1 py-2 rounded-xl text-[13px] sm:text-sm font-extrabold border ${current === st ? "text-white border-transparent" : "bg-[var(--surface)]"}`}
                      style={current === st
                        ? { background: ATT_MARK_COLORS[st] }
                        : { color: ATT_MARK_COLORS[st], borderColor: ATT_MARK_COLORS[st] }}>
                      {current === st && (
                        <span className="absolute -top-2 -right-1 w-5 h-5 rounded-full bg-white grid place-items-center shadow border"
                          style={{ color: ATT_MARK_COLORS[st], borderColor: ATT_MARK_COLORS[st] }} aria-hidden="true">
                          <Check size={13} strokeWidth={3.5} />
                        </span>
                      )}
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  const filtered = cfg ? byModule(cfg.key).filter((r) => {
    const hay = `${Object.entries(r.d).filter(([k]) => k !== "photo").map(([, v]) => v).join(" ")} ${portionDisplayName(settings, r.d.portion)}`.toLowerCase();
    const matchSearch = !search || hay.includes(search.toLowerCase());
    const matchFilter = filter === "All" || r.d.status === filter || r.d.className === filter || r.d.month === filter || r.d.day === filter || r.d.examType === filter || r.d.type === filter || r.d.category === filter || r.d.audience === filter || portionDisplayName(settings, r.d.portion) === filter;
    return matchSearch && matchFilter;
  }).sort((a, b) => {
    if (sortBy === "name-asc") return recordTitle(a).localeCompare(recordTitle(b));
    if (sortBy === "name-desc") return recordTitle(b).localeCompare(recordTitle(a));
    if (sortBy === "newest") return b.id - a.id;
    if (sortBy === "oldest") return a.id - b.id;
    if (sortBy === "status") return (a.d.status ?? "").localeCompare(b.d.status ?? "");
    if (sortBy === "amount-desc") return (num(b.d.amount) || feeTotal(b.d) || payrollNet(b.d)) - (num(a.d.amount) || feeTotal(a.d) || payrollNet(a.d));
    return a.id - b.id;
  }) : [];
  const toggleSelect = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const filterOptions = cfg ? ["All", ...Array.from(new Set(byModule(cfg.key).flatMap((r) => [portionDisplayName(settings, r.d.portion), r.d.status, r.d.className, r.d.month, r.d.type, r.d.category].filter(Boolean) as string[])))] : ["All"];
  // Individual teacher gets dedicated scoped sections instead of the
  // generic Fees/Exams lists.
  // Logout sits at the BOTTOM (user request): bottom of the sidebar on
  // desktop, bottom of the page on phone — never at the top.
  const logoutWho = isIndividualTeacher && currentTeacher
    ? currentTeacher.d.name
    : userName && userName !== role ? `${userName} (${role})` : role;
  const teacherFeesView = isIndividualTeacher && cfg?.key === "fees";
  const teacherResultsView = isIndividualTeacher && cfg?.key === "exams";
  const teacherTimetableView = isIndividualTeacher && cfg?.key === "timetable";
  const teacherStaffView = isIndividualTeacher && cfg?.key === "staffAttendance";
  /* View-only modules for this role: Expenses are run by the
     Accountant (Principal/Vice Principal view the report); salaries
     are edited by the Principal, the Accountant only pays approved
     ones. */
  const readOnlyModule = Boolean(cfg) && (
    (cfg?.key === "expenses" && !["Accountant", "Admin"].includes(role))
    || (cfg?.key === "payroll" && role !== "Principal"));

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]" style={{ ["--accent" as string]: settings.theme, ...darkVars }}>
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <div className="lg:flex lg:items-start">
        {/* Sidebar / top nav */}
        <aside className="lg:w-[440px] lg:shrink-0 lg:py-5 lg:border-r lg:border-[var(--border)] lg:self-start lg:sticky lg:top-0 overflow-hidden lg:flex lg:flex-col lg:h-screen lg:overscroll-contain" style={{ background: `linear-gradient(180deg, var(--sidebar) 0%, var(--surface2) 100%)` }}>
          <div className="px-4 pt-4 lg:px-6 lg:pt-1 flex flex-wrap items-center gap-2 lg:shrink-0">
            <SchoolLogo settings={settings} portion={effectivePortion} />
            <div className="min-w-0 flex-1 basis-36">
              <p className="font-display text-xl font-extrabold leading-tight truncate">{settings.schoolName}</p>
              <p className="text-xs text-[var(--dim)]">
                Session {settings.session} • {isIndividualTeacher && currentTeacher
                  ? `${currentTeacher.d.name} (${currentTeacher.d.employeeId || teacherIdentity?.username})`
                  : userName && userName !== role ? `${userName} (${role})` : role} • {portionLabel}
              </p>
              {isIndividualTeacher && (
                <p className="mt-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white" style={{ background: settings.theme }}>
                    <Link2 size={11} />Linked with Admin & Principal
                  </span>
                </p>
              )}
              {isIndividualTeacher && (
                <p className="text-[11px] font-bold" style={{ color: settings.theme }}>
                  {assignedClasses.length
                    ? `In-charge: ${assignedClasses.map((e) => inChargeLabel(settings, e)).join(", ")}`
                    : "No in-charge class assigned yet"}
                  {teachingAssignments.length
                    ? ` • Teaches: ${teachingAssignments.map((e) => teachingLabel(settings, e)).join(", ")}`
                    : " • No teaching class assigned yet"}
                </p>
              )}
            </div>
            <button type="button" aria-label="Global search" onClick={() => setGlobalSearchOpen(true)} className={btnGhost}><Search size={16} /><span className="hidden sm:inline">Search</span></button>
            <button type="button" aria-label="Toggle dark mode" className={btnGhost}
              onClick={async () => {
                const next = darkActive ? "light" : "dark";
                try { await api.saveSettings({ entries: [{ key: "darkMode", value: next }] }); invalidate(); flash(next === "dark" ? "Dark mode on." : "Light mode on."); }
                catch { flash("Could not change theme mode."); }
              }}>{darkActive ? <Sun size={16} /> : <Moon size={16} />}</button>
          </div>
          <div className="px-4 pt-3 lg:px-6 lg:pt-4 lg:shrink-0" role="group" aria-label="Portion switcher">
            <p className="text-[11px] font-extrabold tracking-wide text-[var(--dim)] mb-1.5">PORTION / WING</p>
            <div className="grid grid-cols-3 gap-1.5">
              {allowedPortions.length > 1 && (
                <button type="button" aria-label="Show All Portions" aria-pressed={effectivePortion === "all"}
                  onClick={() => switchPortion("all")}
                  className={`flex items-center justify-center gap-1.5 px-2 py-2 min-h-11 rounded-xl text-[13px] font-bold border ${effectivePortion === "all" ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
                  style={effectivePortion === "all" ? { background: settings.theme } : undefined}>
                  <Layers size={16} />All Portions
                  <span className={`ml-auto text-[11px] px-1.5 rounded-full ${effectivePortion === "all" ? "bg-white/25" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                    {portionRecords.filter((r) => r.module === "students").length}
                  </span>
                </button>
              )}
              {PORTIONS.filter((x) => allowedPortions.includes(x.key)).map((x) => {
                const active = effectivePortion === x.key || (allowedPortions.length === 1 && effectivePortion === "all");
                const count = portionRecords.filter((r) => r.module === "students" && normalizePortion(r.d.portion) === x.key).length;
                return (
                  <button key={x.key} type="button" aria-label={`Show ${portionDisplayName(settings, x.key)}`} aria-pressed={active}
                    onClick={() => switchPortion(x.key)}
                    className={`flex items-center justify-center gap-1.5 px-2 py-2 min-h-11 rounded-xl text-[13px] font-bold border ${active ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
                    style={{ ...portionPillStyle(x.key), ...(active ? { boxShadow: `0 0 0 2px ${x.color}` } : { opacity: 0.75 }) }}>
                    <x.icon size={16} style={active ? undefined : { color: x.color }} />
                    <span className="truncate">{portionDisplayName(settings, x.key)}</span>
                    <span className={`ml-auto text-[11px] px-1.5 rounded-full shrink-0 ${active ? "bg-white/25" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{count}</span>
                  </button>
                );
              })}
            </div>
            {unassignedCount > 0 && !portionRestricted && (
              <p className="text-[11px] font-semibold text-amber-700 mt-1.5">
                {unassignedCount} record(s) have no portion yet — assign them from Settings or the module list.
              </p>
            )}
          </div>
          <nav aria-label="Modules" className={`${isIndividualTeacher ? "hidden lg:flex" : "grid grid-cols-2 sm:grid-cols-3"} lg:flex lg:flex-col gap-1.5 px-4 py-3 lg:px-5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain sidebar-scroll`}>
            {navItems.map((n, navIdx) => (
              <div key={n.key} className="flex items-center min-w-0 lg:w-full lg:flex-wrap">
                {(() => {
                  const groupOf = (k: string) =>
                    ["dashboard", "alerts", "messages"].includes(k) ? "Overview"
                    : ["students", "teachers", "attendance", "exams", "timetable", "homework", "leaves", "staffAttendance"].includes(k) ? "School"
                    : ["fees", "payroll", "accounts", "expenses"].includes(k) ? "Finance"
                    : ["library", "transport", "events", "notices", "inquiries"].includes(k) ? "Campus"
                    : "System";
                  const group = groupOf(n.key);
                  const firstOfGroup = navItems.findIndex((x) => groupOf(x.key) === group) === navIdx;
                  return firstOfGroup ? (
                    <span className="hidden lg:block w-full px-4 pt-4 pb-1 text-[11px] font-extrabold tracking-widest text-[var(--dim)] uppercase" aria-hidden="true">{group}</span>
                  ) : null;
                })()}
                <button type="button" aria-label={n.label}
                  onClick={() => goView(n.key)}
                  className={`flex items-center gap-3 px-5 py-4 lg:min-h-16 rounded-2xl text-[17px] font-semibold leading-tight text-left flex-1 min-w-0 ${view === n.key ? "text-white shadow-md" : "bg-[var(--surface)] border border-[var(--border)] lg:border-0 lg:bg-transparent hover:bg-[var(--surface2)]"}`}
                  style={view === n.key ? { background: settings.theme } : undefined}>
                  <n.icon size={20} />{n.label}
                  {pinned.includes(n.key) && <Star size={12} fill="currentColor" />}
                  {MODULES.some((m) => m.key === n.key) && (
                    <span className={`ml-auto text-[11px] px-1.5 rounded-full ${view === n.key ? "bg-white/25" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{byModule(n.key).length}</span>
                  )}
                  {n.key === "messages" && unreadForMe > 0 && (
                    <span aria-label={`${unreadForMe} unread`} className="ml-auto text-[11px] font-extrabold px-1.5 rounded-full bg-red-600 text-white">{unreadForMe}</span>
                  )}
                </button>
                {MODULES.some((m) => m.key === n.key) && (
                  <button type="button" aria-label={`${pinned.includes(n.key) ? "Unpin" : "Pin"} ${n.label}`}
                    title={pinned.includes(n.key) ? "Unpin module" : "Pin module to top"}
                    className="p-1.5 text-[var(--dim)] shrink-0"
                    onClick={async () => {
                      const next = pinned.includes(n.key) ? pinned.filter((x) => x !== n.key) : [...pinned, n.key];
                      try { await api.saveSettings({ entries: [{ key: "pinnedModules", value: next.join(",") }] }); invalidate(); }
                      catch { flash("Could not update pinned modules."); }
                    }}>
                    <Star size={14} fill={pinned.includes(n.key) ? "currentColor" : "none"} />
                  </button>
                )}
              </div>
            ))}
          </nav>
          {/* Desktop: Logout at the bottom of the sidebar. On phone the
              sidebar is the top bar, so Logout moves to the bottom of
              the page instead (see end of <main>). */}
          <div className="hidden lg:block px-5 pb-1 pt-2 lg:shrink-0 lg:sticky lg:bottom-0" style={{ background: "linear-gradient(180deg, transparent, var(--surface2) 35%)" }}>
            <button type="button" aria-label="Logout" onClick={logout}
              className="w-full flex items-center justify-center gap-2 px-4 py-4 min-h-14 rounded-2xl bg-red-600 text-white text-base font-extrabold shadow-md transition hover:bg-red-700 active:scale-[0.99]">
              <LogOut size={18} />Logout
              <span className="font-bold opacity-90">— {logoutWho}</span>
            </button>
          </div>
        </aside>

        <main className={`flex-1 min-w-0 px-5 sm:px-8 lg:py-8 lg:px-10 main-scroll ${isIndividualTeacher ? "pb-44 lg:pb-24" : "pb-24"}`}>
          {notice && <div role="status" className="mb-3 rounded-xl px-4 py-2.5 text-sm font-semibold text-white" style={{ background: settings.theme }}>{notice}</div>}

          {view === "dashboard" && (
            <Dashboard
              settings={settings} cur={cur} records={records} students={students.length} teachers={teachers.length}
              feeCollected={feeCollected} feePending={feePending} attPct={attPct} presentToday={presentToday}
              todayCount={todayAtt.length} payrollPending={payrollPending} busy={busy}
              onSample={loadSample} go={goView}
              allowed={allowed} alerts={alerts} recentViews={recentViews} pinned={pinned}
              portionRecords={portionRecords} portionView={effectivePortion} allowedPortions={allowedPortions}
              portionLabel={portionLabel} onPortion={switchPortion} totalRecords={schoolRecords.length}
              unassignedCount={portionRestricted ? 0 : unassignedCount}
              role={role} invalidate={invalidate}
              assignedClasses={isIndividualTeacher ? assignedClasses : null}
              teachingAssignments={isIndividualTeacher ? teachingAssignments : null}
              teacherName={currentTeacher?.d.name ?? ""}
              unreadMessages={unreadForMe}
              teacherPeriods={isIndividualTeacher && currentTeacher
                ? schoolRecords.filter((r) => r.module === "timetable" && teacherPeriodMatch(r, currentTeacher))
                : []}
              currentTeacher={currentTeacher ?? null}
              staffAttendance={records.filter((r) => r.module === "staffAttendance")}
              teacherLeaves={schoolRecords.filter((r) => r.module === "leaves")}
              flash={flash} setBusy={setBusy}
            />
          )}

          {cfg && (
            <section>
              <div className="flex flex-wrap items-center gap-3 mb-6">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex-1">{teacherFeesView ? "Fees (My Class)" : teacherResultsView ? "Results" : teacherTimetableView ? "My Timetable" : teacherStaffView ? "My Attendance" : cfg.label}
                  <span className="ml-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-bold text-white align-middle" style={effectivePortion === "all" ? { background: settings.theme, color: "#fff" } : portionPillStyle(effectivePortion)}>{portionLabel}</span>
                  <span className="text-sm font-semibold text-[var(--dim)] ml-2">{filtered.length} records</span></h2>
                <button type="button" className={btnGhost} aria-label={`Export ${cfg.label} CSV`}
                  onClick={() => download(`${cfg.key}.csv`, toCsv(byModule(cfg.key).map((r) => ({ ...r.d, photo: studentPhotoOf(r.d) ? "Yes" : "", portion: normalizePortion(r.d.portion) || "unassigned" }))), "text/csv")}>
                  <Download size={16} />CSV</button>
                <label className={btnGhost + " cursor-pointer"} aria-label={`Import ${cfg.label} CSV`}
                  style={teacherFeesView || teacherResultsView || teacherTimetableView || teacherStaffView || readOnlyModule ? { display: "none" } : undefined}>
                  <RefreshCw size={16} />Import CSV
                  <input aria-label={`Import ${cfg.label} CSV file`} type="file" accept=".csv" className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !cfg) return;
                      try {
                        const rows = parseCsv(await file.text());
                        const labelToKey = new Map(cfg.fields.map((f) => [f.label.toLowerCase(), f.key]));
                        const items = rows.map((row) => {
                          const d: Record<string, string> = {};
                          Object.entries(row).forEach(([h, v]) => {
                            const key = cfg.fields.some((f) => f.key === h) ? h : labelToKey.get(h.toLowerCase());
                            if (key) d[key] = v;
                          });
                          if (d.photo && !studentPhotoOf(d)) delete d.photo;
                          d.portion = normalizePortion(d.portion) || defaultPortionFor(cfg.key);
                          return { module: cfg.key, data: JSON.stringify(d) };
                        }).filter((it) => it.data.length > 2);
                        if (!items.length) { flash("No matching columns found. Export a CSV first to see the exact column names."); return; }
                        setBusy(true);
                        await api.bulkInsert({ items });
                        invalidate(); flash(`Imported ${items.length} ${cfg.label.toLowerCase()} from CSV.`);
                      } catch { flash("Could not import that CSV file."); } finally { setBusy(false); e.target.value = ""; }
                    }} />
                </label>
                <button type="button" className={btnAccent}
                  style={{ background: settings.theme, display: teacherFeesView || teacherResultsView || teacherTimetableView || teacherStaffView || readOnlyModule ? "none" : undefined }}
                  aria-label={cfg.key === "attendance" ? "Add Class Attendance" : cfg.key === "staffAttendance" ? "Add Teacher Attendance" : `Add ${cfg.singular}`}
                  onClick={() => openAdd()}>
                  <Plus size={16} />{cfg.key === "attendance" ? "Add Class Attendance" : cfg.key === "staffAttendance" ? "Add Teacher Attendance" : `Add ${cfg.singular}`}</button>
              </div>

              {MODULE_IMAGES[cfg.key] && cfg.key !== "attendance" && cfg.key !== "fees" && (
                <div className="relative overflow-hidden rounded-[2rem] mb-8 h-44 sm:h-56 lg:h-64 shadow-lg border border-[var(--border)]">
                  <img src={MODULE_IMAGES[cfg.key]?.src} alt={MODULE_IMAGES[cfg.key]?.alt ?? cfg.label}
                    className="absolute inset-0 h-full w-full object-cover"
                    style={{ objectPosition: MODULE_IMAGES[cfg.key]?.pos ?? "center" }} loading="lazy" />
                  <div className="absolute inset-0" style={{ background: `linear-gradient(0deg, ${settings.theme}f0 0%, ${settings.theme}59 45%, transparent 75%)` }} aria-hidden="true" />
                  <div className="relative h-full flex flex-col justify-end px-6 sm:px-8 pb-7 text-white">
                    <p className="font-display text-3xl sm:text-4xl font-extrabold drop-shadow-lg">{teacherFeesView ? "Fees (My Class)" : teacherResultsView ? "Results" : teacherTimetableView ? "My Timetable" : teacherStaffView ? "My Attendance" : cfg.label}</p>
                    <p className="text-sm sm:text-base font-bold text-white drop-shadow mt-1.5">{settings.schoolName} • {portionLabel} • {filtered.length} records</p>
                  </div>
                </div>
              )}
              {cfg.key === "students" && (
                <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Student portions">
                  {allowedPortions.length > 1 && (
                    <button type="button" role="tab" aria-selected={effectivePortion === "all"} aria-label="All Portions students"
                      onClick={() => switchPortion("all")}
                      className={`px-4 py-2.5 rounded-2xl text-sm font-extrabold border ${effectivePortion === "all" ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
                      style={effectivePortion === "all" ? { background: settings.theme } : undefined}>
                      All Portions ({portionRecords.filter((r) => r.module === "students").length})
                    </button>
                  )}
                  {PORTIONS.filter((x) => allowedPortions.includes(x.key)).map((x) => {
                    const active = effectivePortion === x.key;
                    const count = portionRecords.filter((r) => r.module === "students" && normalizePortion(r.d.portion) === x.key).length;
                    return (
                      <button key={x.key} type="button" role="tab" aria-selected={active}
                        aria-label={`${portionDisplayName(settings, x.key)} students`}
                        onClick={() => switchPortion(x.key)}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-extrabold border ${active ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
                        style={{ ...portionPillStyle(x.key), ...(active ? { boxShadow: `0 0 0 2px ${x.color}` } : { opacity: 0.75 }) }}>
                        <x.icon size={16} style={active ? undefined : { color: x.color }} />
                        {portionDisplayName(settings, x.key)} ({count})
                      </button>
                    );
                  })}
                  {!portionRestricted && schoolRecords.some((r) => r.module === "students" && !normalizePortion(r.d.portion)) && (
                    <span className="px-4 py-2.5 rounded-2xl text-sm font-extrabold bg-amber-100 text-amber-900">
                      Unassigned ({schoolRecords.filter((r) => r.module === "students" && !normalizePortion(r.d.portion)).length})
                    </span>
                  )}
                  <button type="button" aria-label="Print class ID cards sheet"
                    onClick={() => setPrintState({ kind: "idcards", rec: null, format: num(settings.idCardFormat) || 8 })}
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-11 rounded-2xl text-sm font-extrabold text-white shadow"
                    style={{ background: settings.theme }}>
                    <IdCard size={17} />Print Class ID Cards
                  </button>
                </div>
              )}

              {cfg.key === "teachers" && isOffice && (
                <TeacherAccountsPanel settings={settings}
                  teachers={schoolRecords.filter((r) => r.module === "teachers"
                    && (allowedPortions.includes(normalizePortion(r.d.portion)) || !normalizePortion(r.d.portion)))}
                  periods={schoolRecords.filter((r) => r.module === "timetable")}
                  messages={messageRecords} audit={auditRecords} records={schoolRecords}
                  onMessage={(id) => { setMessageTargetTeacherId(id); goView("messages"); }}
                  onTimetable={(id) => { setTimetableFocusTeacherId(id); goView("timetable"); }}
                  onEdit={openEdit} onProfile={setProfile} />
              )}
              {cfg.key === "teachers" && (role === "Admin" || role === "Principal") && (() => {
                const withoutLogin = teachers.filter((t) => t.d.hasLogin !== "Yes");
                const withoutClass = teachers.filter((t) => parseInCharge(t.d).length === 0);
                if (!withoutLogin.length && !withoutClass.length && !createdLogins.length) return null;
                return (
                  <div className="bg-[var(--surface)] border border-amber-300 rounded-2xl p-4 mb-4">
                    <h3 className="font-display font-bold mb-1 flex items-center gap-2">
                      <ShieldCheck size={18} className="text-amber-600" />Teacher Logins & In-charge Classes — {portionLabel}
                    </h3>
                    <p className="text-sm text-[var(--dim)] mb-3">
                      {withoutLogin.length} teacher(s) have no login yet • {withoutClass.length} have no in-charge class.
                      A teacher can only see the classes assigned to them, so assign every teacher their class
                      (Edit teacher → In-charge Classes) and give each their own username/password.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {withoutLogin.length > 0 && (
                        <button type="button" disabled={busy} aria-label="Create logins for teachers without accounts"
                          className={btnAccent} style={{ background: settings.theme }}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const taken = new Set(schoolRecords
                                .filter((r) => r.module === "teachers")
                                .map((r) => (r.d.username ?? "").toLowerCase()).filter(Boolean));
                              const created: { name: string; username: string; password: string }[] = [];
                              for (const t of withoutLogin) {
                                const username = (t.d.username ?? "").trim()
                                  || suggestUsername(t.d.name ?? "", taken);
                                taken.add(username.toLowerCase());
                                const pwd = generatePassword();
                                await api.saveRecord({
                                  id: t.id, module: "teachers",
                                  data: JSON.stringify({
                                    ...t.d, username, loginPassword: pwd, loginActive: "Yes",
                                    inChargeClasses: JSON.stringify(parseInCharge(t.d)),
                                  }),
                                });
                                created.push({ name: t.d.name ?? "", username, password: pwd });
                              }
                              setCreatedLogins(created);
                              invalidate();
                              flash(`Created ${created.length} teacher login(s). Note the passwords below — they are shown only once.`);
                            } catch { flash("Could not create teacher logins."); }
                            finally { setBusy(false); }
                          }}>
                          <UserPlus size={16} />Create Logins for {withoutLogin.length} Teacher(s)
                        </button>
                      )}
                      {withoutClass.slice(0, 8).map((t) => (
                        <button key={t.id} type="button" aria-label={`Assign in-charge class to ${t.d.name}`}
                          onClick={() => openEdit(t)} className={btnGhost}>
                          <GraduationCap size={15} />Assign class: {t.d.name}
                        </button>
                      ))}
                    </div>
                    {createdLogins.length > 0 && (
                      <div className="mt-3 rounded-xl bg-[var(--surface2)] border border-[var(--border)] p-3">
                        <p className="text-sm font-extrabold mb-1.5">New teacher logins — give these to the teachers now (shown only once):</p>
                        {createdLogins.map((c) => (
                          <p key={c.username} className="text-sm font-mono py-0.5">
                            {c.name} — username: <strong>{c.username}</strong> • password: <strong>{c.password}</strong>
                          </p>
                        ))}
                        <button type="button" aria-label="Hide created teacher passwords"
                          onClick={() => setCreatedLogins([])} className={btnGhost + " mt-2"}>
                          Hide Passwords
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {cfg.key === "attendance" && (
                <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
                  <h3 className="font-display font-bold mb-1 flex items-center gap-2"><CalendarCheck size={18} />Mark Class Attendance — Student Names (A–Z)</h3>
                  <p className="text-sm text-[var(--dim)] mb-3">Every student of the selected class is listed below. Put a tick (✓) on Present, Absent, Leave or Late in front of each name, then press Save Attendance. The Add button above opens this same class list.</p>
                  {renderAttendanceList(false)}
                  <div className="sticky bottom-3 z-20 mt-3">
                    <button type="button" disabled={busy || attStudents.length === 0}
                      className={btnAccent + " w-full justify-center py-3.5 text-base shadow-xl"}
                      style={{ background: settings.theme }}
                      aria-label="Save attendance"
                      onClick={async () => {
                        const err = await saveClassAttendance();
                        if (err) flash(err);
                      }}>
                      <CheckCircle2 size={18} />Save Attendance ({attStudents.length - (attCounts["Not Marked"] ?? 0)}/{attStudents.length} marked)
                    </button>
                  </div>
                </div>
              )}

              {cfg.key === "fees" && !isIndividualTeacher && (
                <FeeNameListPanel settings={settings} cur={cur} fees={fees} students={students}
                  title="Student Names — Tap a Name for Fee Details"
                  subtitle="Students are listed name-wise (A–Z). Click any name to open that student's fee details — total, paid, pending/balance, concession, late fine, due date, status and challan print."
                  canManage busy={busy} flash={flash}
                  onPrint={(rec) => setPrintState({ kind: "challan", rec, format: num(settings.challanFormat) || 1 })}
                  onPay={(rec) => setPayModal({ rec, amount: String(Math.max(0, feeTotal(rec.d) - num(rec.d.paidAmount))), method: "Cash" })}
                  onCollect={(rec) => void quickUpdate(rec,
                    { paidAmount: String(feeTotal(rec.d)), status: "Paid", paymentDate: today() },
                    `Fee collected from ${rec.d.studentName}.`)}
                  onEdit={openEdit}
                  onAdd={(student) => openAdd({ studentName: student.d.name ?? "", className: student.d.className ?? "", tuition: student.d.monthlyFee ?? "0", concession: student.d.scholarship ?? "0", portion: normalizePortion(student.d.portion) || defaultPortionFor("fees") })} />
              )}

              {cfg.key === "fees" && (!isIndividualTeacher || teacherCanCollectFees) && (
                <details className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8" open={role === "Accountant"}>
                  <summary className="font-display font-bold cursor-pointer flex items-center gap-2" aria-label="Auto generate monthly fee challans"><Receipt size={18} />Auto-Generate Monthly Fee Challans — Class / Portion / All</summary>
                  <p className="text-xs text-[var(--dim)] my-3">
                    Challans are generated automatically from each student&apos;s monthly fee (scholarship
                    concession applied, due date = day {settings.feeDueDay || "10"} of the month, changeable in
                    Settings). Students who already have a challan for this month are skipped. Generated
                    challans show here and in the Accountant&apos;s portal, print in the 5 challan formats
                    with the school logo, and each student has a WhatsApp to Parent button.
                  </p>
                  <div className="flex flex-wrap gap-2 items-end">
                    <label className="text-xs font-semibold">Generate For
                      <select aria-label="Generate challans scope" className={inputCls} value={feeGen.scope}
                        onChange={(e) => setFeeGen({ ...feeGen, scope: e.target.value })}>
                        <option value="class">One Class</option>
                        <option value="portion">Whole Portion</option>
                        <option value="all">All Portions (every student)</option>
                      </select></label>
                    {feeGen.scope === "class" && (
                      <label className="text-xs font-semibold">Class
                        <select aria-label="Generate fees class" className={inputCls} value={feeGen.className} onChange={(e) => setFeeGen({ ...feeGen, className: e.target.value })}>
                          {classOptions.map((c) => <option key={c}>{c}</option>)}
                        </select></label>
                    )}
                    {feeGen.scope === "portion" && (
                      <label className="text-xs font-semibold">Portion
                        <select aria-label="Generate fees portion" className={inputCls} value={feeGen.portion} onChange={(e) => setFeeGen({ ...feeGen, portion: e.target.value })}>
                          {allowedPortions.map((k) => <option key={k} value={k}>{portionDisplayName(settings, k)}</option>)}
                        </select></label>
                    )}
                    <label className="text-xs font-semibold">Month
                      <select aria-label="Generate fees month" className={inputCls} value={feeGen.month} onChange={(e) => setFeeGen({ ...feeGen, month: e.target.value })}>
                        {MONTHS.map((m) => <option key={m}>{m}</option>)}
                      </select></label>
                    <label className="text-xs font-semibold">Year
                      <input aria-label="Generate fees year" type="number" className={inputCls + " w-24"} value={feeGen.year} onChange={(e) => setFeeGen({ ...feeGen, year: e.target.value })} /></label>
                    <label className="text-xs font-semibold">Exam Fee
                      <input aria-label="Generate exam fee" type="number" className={inputCls + " w-28"} value={feeGen.exam} onChange={(e) => setFeeGen({ ...feeGen, exam: e.target.value })} /></label>
                    <label className="text-xs font-semibold">Transport Fee
                      <input aria-label="Generate transport fee" type="number" className={inputCls + " w-28"} value={feeGen.transport} onChange={(e) => setFeeGen({ ...feeGen, transport: e.target.value })} /></label>
                    <label className="text-xs font-semibold">Installments
                      <select aria-label="Generate installments" className={inputCls + " w-28"} value={feeGen.installments} onChange={(e) => setFeeGen({ ...feeGen, installments: e.target.value })}>
                        {["1", "2", "3", "4"].map((n) => <option key={n} value={n}>{n === "1" ? "Full (1)" : `${n} parts`}</option>)}
                      </select></label>
                    <button type="button" disabled={busy} className={btnAccent} style={{ background: settings.theme }} aria-label="Generate challans"
                      onClick={async () => {
                        const year = num(feeGen.year) || new Date().getFullYear();
                        const pool = schoolRecords.filter((r) => r.module === "students"
                          && r.d.status !== "Left" && r.d.status !== "Graduated"
                          && allowedPortions.includes(normalizePortion(r.d.portion))
                          && branchScope(r)
                          && (feeGen.scope === "all" ? true
                            : feeGen.scope === "portion" ? normalizePortion(r.d.portion) === feeGen.portion
                            : r.d.className === feeGen.className
                              && (effectivePortion === "all" || normalizePortion(r.d.portion) === effectivePortion)));
                        const allFees = schoolRecords.filter((r) => r.module === "fees");
                        const list = pool.filter((st) => !allFees.some((f) =>
                          (f.d.studentName ?? "").trim().toLowerCase() === (st.d.name ?? "").trim().toLowerCase()
                          && f.d.month === feeGen.month && num(f.d.year) === year
                          && normalizePortion(f.d.portion) === normalizePortion(st.d.portion)));
                        if (!pool.length) { flash("No students found for this selection. Add students first, then generate challans."); return; }
                        if (!list.length) { flash(`All ${pool.length} student(s) already have a ${feeGen.month} ${year} challan — nothing new to generate.`); return; }
                        setBusy(true);
                        try {
                          const parts = Math.max(1, num(feeGen.installments));
                          const monthIdx = Math.max(0, MONTHS.indexOf(feeGen.month));
                          const dueDay = Math.min(28, Math.max(1, num(settings.feeDueDay) || 10));
                          const dueDate = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(dueDay).padStart(2, "0")}`;
                          const items: { module: string; data: string }[] = [];
                          list.forEach((st) => {
                            const tuitionTotal = num(st.d.monthlyFee);
                            for (let part = 1; part <= parts; part++) {
                              const tuitionPart = part === parts ? tuitionTotal - Math.floor(tuitionTotal / parts) * (parts - 1) : Math.floor(tuitionTotal / parts);
                              items.push({ module: "fees", data: JSON.stringify({
                                portion: normalizePortion(st.d.portion) || defaultPortionFor("fees"),
                                studentName: st.d.name, className: st.d.className, month: feeGen.month, year: String(year),
                                tuition: String(tuitionPart), admission: "0", exam: part === 1 ? feeGen.exam : "0",
                                transport: part === 1 && st.d.transportRoute ? feeGen.transport : "0",
                                other: "0", discount: "0", concession: part === 1 ? (st.d.scholarship || "0") : "0", lateFee: "0",
                                installmentNo: String(part), totalInstallments: String(parts), advanceBalance: "0", fineWaived: "No",
                                dueDate, paidAmount: "0", paymentDate: "", method: "Cash", status: "Unpaid",
                                generatedBy: role, generatedAt: new Date().toISOString(),
                              }) });
                            }
                          });
                          await api.bulkInsert({ items });
                          invalidate();
                          const scopeLabel = feeGen.scope === "all" ? "all portions"
                            : feeGen.scope === "portion" ? portionDisplayName(settings, feeGen.portion)
                            : feeGen.className;
                          flash(`${items.length} challan(s) auto-generated for ${list.length} student(s) (${scopeLabel}) — ${feeGen.month} ${year}, due ${dueDate}. They now show in the Accountant portal; print or WhatsApp each parent from the name list above.`);
                        } catch { flash("Could not generate challans."); } finally { setBusy(false); }
                      }}>
                      <Plus size={16} />Generate Challans</button>
                    <button type="button" className={btnGhost} aria-label="Print all challans for selected month"
                      onClick={() => {
                        const year = num(feeGen.year) || new Date().getFullYear();
                        const list = schoolRecords.filter((r) => r.module === "fees"
                          && r.d.month === feeGen.month && num(r.d.year) === year
                          && allowedPortions.includes(normalizePortion(r.d.portion))
                          && branchScope(r)
                          && (feeGen.scope === "all" ? true
                            : feeGen.scope === "portion" ? normalizePortion(r.d.portion) === feeGen.portion
                            : r.d.className === feeGen.className))
                          .sort((a, b) => (a.d.className ?? "").localeCompare(b.d.className ?? "")
                            || (a.d.studentName ?? "").localeCompare(b.d.studentName ?? ""));
                        if (!list.length) { flash(`No ${feeGen.month} ${year} challans to print yet — generate them first.`); return; }
                        const html = challansPrintHtml(settings, cur, list);
                        if (openPrintDialog(html)) {
                          flash(`${list.length} challan(s) — print dialog opening. Each student gets one A4 page with 3 copies (School, Parent, Record). Your connected printer will appear there, just press Print.`);
                        } else {
                          download(`fee-challans-${feeGen.month}-${year}.html`, html, "text/html");
                          flash("The browser blocked the print dialog, so the challans file was downloaded — open it to print.");
                        }
                      }}>
                      <Printer size={16} />Print All Challans ({feeGen.month})</button>
                  </div>
                </details>
              )}

              {cfg.key === "timetable" && (
                <TimetablePanel settings={settings}
                  periods={schoolRecords.filter((r) => r.module === "timetable"
                    && (isIndividualTeacher
                      ? Boolean(currentTeacher && teacherPeriodMatch(r, currentTeacher))
                      : allowedPortions.includes(normalizePortion(r.d.portion)) || !normalizePortion(r.d.portion)))}
                  teachers={schoolRecords.filter((r) => r.module === "teachers"
                    && (allowedPortions.includes(normalizePortion(r.d.portion)) || !normalizePortion(r.d.portion)))}
                  role={role} isIndividualTeacher={isIndividualTeacher}
                  currentTeacher={currentTeacher ?? null}
                  classOptions={allClassOptions} allowedPortions={allowedPortions}
                  effectivePortion={effectivePortion} busy={busy} setBusy={setBusy}
                  flash={flash} invalidate={invalidate}
                  focusTeacherId={timetableFocusTeacherId} search={search}
                  onAdd={(prefill) => openAdd(prefill)}
                  onEdit={openEdit} onDelete={setConfirmDelete}
                  onMessageTeacher={(id) => { setMessageTargetTeacherId(id); goView("messages"); }}
                  onPrint={(title, subtitle, portion, mode, rows) => setPrintState({
                    kind: "timetable", format: num(settings.printFormat) || 1,
                    rec: { id: 0, module: "timetable", d: {
                      title, subtitle, portion, mode,
                      rowsJson: JSON.stringify(rows.map((r) => r.d)),
                    } },
                  })} />
              )}

              {effectivePortion === "all" && !portionRestricted && byModule(cfg.key).some((r) => !normalizePortion(r.d.portion)) && (
                <div className="flex flex-wrap items-center gap-2 mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-amber-900">
                  <AlertTriangle size={18} className="shrink-0" />
                  <span className="text-sm font-semibold flex-1 min-w-44">
                    {byModule(cfg.key).filter((r) => !normalizePortion(r.d.portion)).length} {cfg.label.toLowerCase()} have no portion yet (old data). Assign them to a wing:
                  </span>
                  <select aria-label="Assign unassigned to portion" className={inputCls + " w-auto bg-white"} value={assignPortion} onChange={(e) => setAssignPortion(e.target.value)}>
                    {allowedPortions.map((k) => <option key={k} value={k}>{portionDisplayName(settings, k)}</option>)}
                    {SHARED_PORTION_MODULES.has(cfg.key) && <option value="shared">Shared (All Portions)</option>}
                  </select>
                  <button type="button" disabled={busy} aria-label="Assign all unassigned records"
                    className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold disabled:opacity-50"
                    onClick={async () => {
                      const list = byModule(cfg.key).filter((r) => !normalizePortion(r.d.portion));
                      setBusy(true);
                      try {
                        for (const rec of list) {
                          await api.saveRecord({ id: rec.id, module: rec.module, data: JSON.stringify({ ...rec.d, portion: assignPortion }) });
                        }
                        invalidate(); flash(`${list.length} record(s) assigned to ${portionDisplayName(settings, assignPortion)}.`);
                      } catch { flash("Could not assign portions."); } finally { setBusy(false); }
                    }}>Assign All Unassigned</button>
                </div>
              )}

              {teacherFeesView && (
                <TeacherFeesPanel settings={settings} cur={cur} fees={byModule("fees")}
                  students={inChargeStudents} assignedClasses={assignedClasses}
                  canCollect={teacherCanCollectFees} busy={busy} flash={flash}
                  onPrint={(rec) => setPrintState({ kind: "challan", rec, format: num(settings.challanFormat) || 1 })}
                  onPay={(rec) => setPayModal({ rec, amount: String(Math.max(0, feeTotal(rec.d) - num(rec.d.paidAmount))), method: "Cash" })}
                  onCollect={(rec) => void quickUpdate(rec,
                    { paidAmount: String(feeTotal(rec.d)), status: "Paid", paymentDate: today() },
                    `Fee collected from ${rec.d.studentName}.`)}
                  onEdit={openEdit} onAdd={() => openAdd()} />
              )}
              {teacherResultsView && (
                <TeacherResultsPanel settings={settings} exams={byModule("exams")}
                  students={teachingStudents} teachingAssignments={teachingAssignments}
                  canEnterMarks={teacherCanEnterMarks} busy={busy}
                  onPrint={(rec) => setPrintState({ kind: "reportcard", rec, format: num(settings.reportCardFormat) || 1 })}
                  onEdit={openEdit} onAdd={() => openAdd()} />
              )}
              {teacherStaffView && currentTeacher && (
                <MyAttendancePanel settings={settings} teacher={currentTeacher}
                  records={schoolRecords.filter((r) => r.module === "staffAttendance" && staffRecordMatch(r, currentTeacher))}
                  leaves={schoolRecords.filter((r) => r.module === "leaves"
                    && (r.d.applicantName ?? "").trim() === (currentTeacher.d.name ?? "").trim())}
                  busy={busy} setBusy={setBusy} flash={flash} invalidate={invalidate} go={goView} />
              )}
              {cfg.key === "staffAttendance" && ["Principal", "Vice Principal", "Admin", "Coordinator"].includes(role) && (
                <StaffAttendanceLivePanel settings={settings} role={role}
                  teachers={schoolRecords.filter((r) => r.module === "teachers"
                    && (allowedPortions.includes(normalizePortion(r.d.portion)) || !normalizePortion(r.d.portion)))}
                  records={schoolRecords.filter((r) => r.module === "staffAttendance")}
                  leaves={schoolRecords.filter((r) => r.module === "leaves")}
                  events={schoolRecords.filter((r) => r.module === "events")}
                  allowedPortions={allowedPortions} busy={busy} setBusy={setBusy}
                  flash={flash} invalidate={invalidate}
                  onEdit={openEdit} onAdd={(prefill) => openAdd(prefill)} />
              )}
              {!(teacherFeesView || teacherResultsView || teacherTimetableView || teacherStaffView) && (<>
              <ModulePanels cfgKey={cfg.key} records={records} settings={settings} cur={cur} busy={busy} setBusy={setBusy}
                flash={flash} invalidate={invalidate} go={goView} classOptions={classOptions} role={role}
                onPrint={(rec) => setPrintState({ kind: "salary", rec, format: num(settings.salaryFormat) || 1 })} />
              <div className="flex flex-wrap gap-2 mb-3">
                <div className="relative flex-1 min-w-44">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                  <input aria-label={`Search ${cfg.label}`} placeholder={cfg.key === "teachers" ? "Search by name or Employee ID…" : cfg.key === "payroll" ? "Search by name or Employee ID…" : `Search ${cfg.label.toLowerCase()}…`} value={search}
                    onChange={(e) => setSearch(e.target.value)} className={inputCls + " pl-9"} />
                </div>
                <select aria-label="Filter records" className={inputCls + " w-auto"} value={filter} onChange={(e) => setFilter(e.target.value)}>
                  {filterOptions.map((o) => <option key={o}>{o}</option>)}
                </select>
                <select aria-label="Sort records" className={inputCls + " w-auto"} value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                  <option value="default">Sort: Default</option>
                  <option value="name-asc">Name A–Z</option>
                  <option value="name-desc">Name Z–A</option>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="status">By status</option>
                  <option value="amount-desc">Amount high–low</option>
                </select>
                <button type="button" className={btnGhost} aria-label="Save current filter view"
                  onClick={() => {
                    const name = `${cfg.label}: ${filter}${search ? ` / "${search}"` : ""}`;
                    const next = [...savedViews.filter((v) => v.name !== name), { name, module: cfg.key, search, filter, sort: sortBy }];
                    setSavedViews(next); localStorage.setItem("school-saved-views", JSON.stringify(next));
                    flash("Filter view saved.");
                  }}><Filter size={15} />Save View</button>
              </div>
              {savedViews.filter((v) => v.module === cfg.key).length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {savedViews.filter((v) => v.module === cfg.key).map((v) => (
                    <span key={v.name} className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] border border-[var(--border)] pl-3 pr-1 py-1 text-xs font-bold">
                      <button type="button" aria-label={`Apply view ${v.name}`}
                        onClick={() => { setSearch(v.search); setFilter(v.filter); setSortBy(v.sort); }}>{v.name}</button>
                      <button type="button" aria-label={`Delete view ${v.name}`} className="p-1 text-[var(--dim)]"
                        onClick={() => {
                          const next = savedViews.filter((x) => x.name !== v.name);
                          setSavedViews(next); localStorage.setItem("school-saved-views", JSON.stringify(next));
                        }}><X size={12} /></button>
                    </span>
                  ))}
                </div>
              )}
              {selected.size > 0 && !readOnlyModule && (
                <div className="flex flex-wrap items-center gap-2 mb-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-sm font-extrabold">{selected.size} selected</span>
                  <select aria-label="Bulk status" className={inputCls + " w-auto"} value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)}>
                    <option value="">Set status…</option>
                    {(cfg.fields.find((f) => f.key === "status")?.options ?? []).map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <button type="button" disabled={busy || !bulkStatus} className={btnGhost} aria-label="Apply bulk status"
                    onClick={async () => {
                      setBusy(true);
                      try {
                        for (const rec of filtered.filter((r) => selected.has(r.id))) {
                          await api.saveRecord({ id: rec.id, module: rec.module, data: JSON.stringify({ ...rec.d, status: bulkStatus }) });
                        }
                        invalidate(); flash(`Status updated for ${selected.size} record(s).`); setSelected(new Set());
                      } catch { flash("Could not update selected records."); } finally { setBusy(false); }
                    }}>Apply Status</button>
                  <button type="button" className={btnGhost} aria-label="Export selected CSV"
                    onClick={() => download(`${cfg.key}-selected.csv`, toCsv(filtered.filter((r) => selected.has(r.id)).map((r) => ({ ...r.d, photo: studentPhotoOf(r.d) ? "Yes" : "", portion: normalizePortion(r.d.portion) || "unassigned" }))), "text/csv")}>
                    <Download size={15} />Export Selected</button>
                  <button type="button" disabled={busy} className={btnGhost + " text-red-600"} aria-label="Delete selected records"
                    onClick={async () => {
                      setBusy(true);
                      try {
                        for (const id of Array.from(selected)) await api.deleteRecord({ id });
                        invalidate(); flash(`${selected.size} record(s) moved to Recycle Bin.`); setSelected(new Set());
                      } catch { flash("Could not delete selected records."); } finally { setBusy(false); }
                    }}><Trash2 size={15} />Delete Selected</button>
                  <select aria-label="Bulk portion" className={inputCls + " w-auto"} value={bulkPortion} onChange={(e) => setBulkPortion(e.target.value)}>
                    {allowedPortions.map((k) => <option key={k} value={k}>{portionDisplayName(settings, k)}</option>)}
                    {SHARED_PORTION_MODULES.has(cfg.key) && <option value="shared">Shared (All Portions)</option>}
                  </select>
                  <button type="button" disabled={busy} className={btnGhost} aria-label="Assign portion to selected"
                    onClick={async () => {
                      setBusy(true);
                      try {
                        for (const rec of filtered.filter((r) => selected.has(r.id))) {
                          await api.saveRecord({ id: rec.id, module: rec.module, data: JSON.stringify({ ...rec.d, portion: bulkPortion }) });
                        }
                        invalidate(); flash(`${selected.size} record(s) moved to ${portionDisplayName(settings, bulkPortion)}.`); setSelected(new Set());
                      } catch { flash("Could not assign portion."); } finally { setBusy(false); }
                    }}>Assign Portion</button>
                  <button type="button" className={btnGhost} aria-label="Clear selection" onClick={() => setSelected(new Set())}>Clear</button>
                </div>
              )}

              {filtered.length === 0 ? (
                <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-6 sm:p-8 text-center overflow-hidden">
                  <img src={MODULE_IMAGES[cfg.key]?.src ?? libraryImg} alt={MODULE_IMAGES[cfg.key]?.alt ?? "Students reading in the school library"}
                    className="mx-auto mb-5 h-72 sm:h-96 w-full max-w-3xl object-cover rounded-[2rem] border border-[var(--border)] shadow-lg" loading="lazy" />
                  <p className="font-display font-bold">No {cfg.label.toLowerCase()} in {portionLabel} yet</p>
                  <p className="text-sm text-[var(--dim)] mb-4">{cfg.key === "attendance"
                    ? "Press Add Class Attendance — every student of the class will appear name-wise with Present, Absent, Leave and Late in front of each name."
                    : `Add your first ${cfg.singular.toLowerCase()}, or load sample data from the Dashboard to explore.`}</p>
                  {!readOnlyModule && (
                  <button type="button" className={btnAccent} style={{ background: settings.theme }}
                    aria-label={cfg.key === "attendance" ? "Add Class Attendance from empty list" : `Add ${cfg.singular}`}
                    onClick={() => openAdd()}>
                    <Plus size={16} />{cfg.key === "attendance" ? "Add Class Attendance" : `Add ${cfg.singular}`}
                  </button>
                  )}
                </div>
              ) : (
                <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
                  <div className="wide-table-scroll wide-table-actions overflow-x-auto hidden md:block">
                    <table className="w-full text-sm">
                      <thead><tr className="bg-[var(--surface2)] text-left">
                        <th className="px-3 py-2.5"><input type="checkbox" aria-label="Select all visible records"
                          checked={filtered.length > 0 && filtered.every((r) => selected.has(r.id))}
                          onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((r) => r.id)) : new Set())} /></th>
                        {cfg.cols.map((c) => <th key={c} className="px-3 py-2.5 font-bold capitalize whitespace-nowrap">{c.replace(/([A-Z])/g, " $1")}</th>)}
                        <th className="px-3 py-2.5 font-bold">Actions</th>
                      </tr></thead>
                      <tbody>
                        {filtered.map((rec) => (
                          <tr key={rec.id} className="border-t border-[var(--border)]">
                            <td className="px-3 py-2.5"><input type="checkbox" aria-label={`Select ${recordTitle(rec)}`}
                              checked={selected.has(rec.id)} onChange={() => toggleSelect(rec.id)} /></td>
                            {cfg.cols.map((c) => (
                              <td key={c} className="px-3 py-2.5 whitespace-nowrap">
                                {c === "status" ? <StatusPill value={rec.d.status ?? ""} />
                                  : c === "gender" ? <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap" style={portionPillStyle(rec.d.gender)}>{rec.d.gender || "—"}</span>
                                  : c === "portion" ? <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold text-white whitespace-nowrap" style={{ ...portionPillStyle(rec.d.portion) }}>{portionDisplayName(settings, rec.d.portion)}</span>
                                  : (cfg.key === "students" || cfg.key === "inquiries") && c === cfg.titleKey ? (
                                    <span className="inline-flex items-center gap-2.5 font-bold">
                                      <StudentAvatar d={rec.d} className="w-10 h-12" rounded="rounded-lg" />
                                      {cellValue(rec, c, cur, settings)}
                                    </span>
                                  )
                                  : cellValue(rec, c, cur, settings)}
                              </td>
                            ))}
                            <td className="px-3 py-2"><RowActions cfgKey={cfg.key} rec={rec} settings={settings} busy={busy} role={role} readOnly={readOnlyModule}
                              onEdit={() => openEdit(rec)} onDelete={() => setConfirmDelete(rec)}
                              onPrint={(kind, format) => setPrintState({ kind, rec, format })}
                              onQuick={quickUpdate} onProfile={() => setProfile(rec)} onWhatsApp={whatsappFee}
                              onPay={() => setPayModal({ rec, amount: String(Math.max(0, feeTotal(rec.d) - num(rec.d.paidAmount))), method: "Cash" })} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="md:hidden divide-y divide-[var(--border)]">
                    {filtered.map((rec) => (
                      <div key={rec.id} className="p-3.5">
                        <div className="flex items-start gap-2">
                          <input type="checkbox" aria-label={`Select ${recordTitle(rec)}`} className="mt-1"
                            checked={selected.has(rec.id)} onChange={() => toggleSelect(rec.id)} />
                          {(cfg.key === "students" || cfg.key === "inquiries") && (
                            <StudentAvatar d={rec.d} className="w-11 h-14" rounded="rounded-xl" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="font-bold truncate">{rec.d[cfg.titleKey] || "—"}
                              <span className="ml-2 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold text-white align-middle" style={{ ...portionPillStyle(rec.d.portion) }}>{portionDisplayName(settings, rec.d.portion)}</span>
                            </p>
                            <p className="text-xs text-[var(--dim)]">{cfg.subKeys.map((k) => rec.d[k]).filter(Boolean).join(" • ")}</p>
                          </div>
                          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold text-white mr-1.5" style={{ ...portionPillStyle(rec.d.portion) }}>{portionDisplayName(settings, rec.d.portion)}</span>
            {rec.d.status && <StatusPill value={rec.d.status} />}
                        </div>
                        <p className="text-xs text-[var(--dim)] mt-1.5">
                          {cfg.cols.slice(3, 7).map((c) => `${c.replace(/([A-Z])/g, " $1")}: ${cellValue(rec, c, cur, settings)}`).join("  •  ")}
                        </p>
                        <div className="mt-2"><RowActions cfgKey={cfg.key} rec={rec} settings={settings} busy={busy} role={role} readOnly={readOnlyModule}
                          onEdit={() => openEdit(rec)} onDelete={() => setConfirmDelete(rec)}
                          onPrint={(kind, format) => setPrintState({ kind, rec, format })}
                          onQuick={quickUpdate} onProfile={() => setProfile(rec)} onWhatsApp={whatsappFee}
                          onPay={() => setPayModal({ rec, amount: String(Math.max(0, feeTotal(rec.d) - num(rec.d.paidAmount))), method: "Cash" })} /></div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              </>)}
            </section>
          )}

          {view === "users" && role === "Admin" && (
            <OfficeUsersPanel settings={settings} busy={busy} setBusy={setBusy}
              flash={flash} invalidate={invalidate}
              teachers={schoolRecords.filter((r) => r.module === "teachers")}
              go={goView} onProfile={setProfile} />
          )}
          {view === "messages" && allowed.includes("messages") && (
            <MessagesPanel settings={settings} role={role}
              isIndividualTeacher={isIndividualTeacher}
              currentTeacher={currentTeacher ?? null}
              teachers={schoolRecords.filter((r) => r.module === "teachers")}
              messages={messageRecords} notifications={notificationRecords}
              busy={busy} setBusy={setBusy} flash={flash} invalidate={invalidate}
              initialTeacherId={messageTargetTeacherId} search={search}
              go={goView} />
          )}
          {view === "reports" && (
            <Reports records={records} settings={settings} cur={cur} reportType={reportType} setReportType={setReportType} portionLabel={portionLabel} portionView={effectivePortion} allowed={allowed} />
          )}
          {view === "alerts" && (
            <AlertsPanel alerts={alerts} settings={settings} go={goView} />
          )}
          {view === "activity" && (
            <ActivityPanel audit={auditRecords} settings={settings} busy={busy} setBusy={setBusy} flash={flash} invalidate={invalidate} />
          )}
          {view === "trash" && (
            <TrashPanel trash={trashRecords} settings={settings} busy={busy} setBusy={setBusy} flash={flash} invalidate={invalidate}
              onPermanent={(rec: Rec) => setConfirmDelete(rec)} />
          )}
          {view === "settings" && settingsDraft && (
            <SettingsPanel draft={settingsDraft} setDraft={setSettingsDraft} records={schoolRecords} busy={busy} setBusy={setBusy}
              flash={flash} invalidate={invalidate} onSample={loadSample} role={role} nextEmployeeId={nextEmployeeId} />
          )}

          {/* Phone: Logout at the very bottom of the page, not the top. */}
          <div className="lg:hidden mt-10 pb-safe">
            <button type="button" aria-label="Logout" onClick={logout}
              className="w-full flex items-center justify-center gap-2 px-4 py-4 rounded-2xl bg-red-600 text-white text-base font-extrabold shadow-md transition hover:bg-red-700 active:scale-[0.99]">
              <LogOut size={19} />Logout
              <span className="font-bold opacity-90">— {logoutWho}</span>
            </button>
          </div>
        </main>
      </div>


      {/* Teacher phone portal: fixed bottom navigation with big tap
          targets — Dashboard, Attendance, Fees, Timetable, Messages
          (unread badge) and More (every other section + Logout).
          The horizontal top module bar is hidden for teachers on
          phone, so nothing needs sideways scrolling. */}
      {isIndividualTeacher && (
        <>
          <nav aria-label="Teacher bottom navigation"
            className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface)] border-t-2 border-[var(--border)] shadow-[0_-6px_24px_rgba(0,0,0,0.12)] pb-safe">
            <div className="grid grid-cols-6">
              {[
                { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
                { key: "attendance", label: "Attendance", icon: CalendarCheck },
                { key: "fees", label: "Fees", icon: Wallet },
                { key: "timetable", label: "Timetable", icon: Clock },
                { key: "messages", label: "Messages", icon: MessageSquare },
              ].filter((n) => allowed.includes(n.key)).map((n) => {
                const active = view === n.key && !teacherMoreOpen;
                return (
                  <button key={n.key} type="button" aria-label={n.label} aria-pressed={active}
                    onClick={() => goView(n.key)}
                    className={`relative flex flex-col items-center justify-center gap-0.5 min-h-16 px-0.5 py-2 text-[11px] font-extrabold ${active ? "text-white" : "text-[var(--dim)]"}`}
                    style={active ? { background: settings.theme } : undefined}>
                    <n.icon size={23} />
                    <span className="leading-none">{n.label}</span>
                    {n.key === "messages" && unreadForMe > 0 && (
                      <span aria-label={`${unreadForMe} unread messages`}
                        className="absolute top-1.5 right-1/2 translate-x-6 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-extrabold grid place-items-center">
                        {unreadForMe}
                      </span>
                    )}
                  </button>
                );
              })}
              <button type="button" aria-label="More sections" aria-pressed={teacherMoreOpen}
                onClick={() => setTeacherMoreOpen((v) => !v)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-16 px-0.5 py-2 text-[11px] font-extrabold ${teacherMoreOpen ? "text-white" : "text-[var(--dim)]"}`}
                style={teacherMoreOpen ? { background: settings.theme } : undefined}>
                <Menu size={23} />
                <span className="leading-none">More</span>
                {alerts.length > 0 && (
                  <span aria-label={`${alerts.length} alerts`}
                    className="absolute top-1.5 right-1/2 translate-x-6 min-w-5 h-5 px-1 rounded-full bg-amber-500 text-white text-[11px] font-extrabold grid place-items-center">
                    {alerts.length}
                  </span>
                )}
              </button>
            </div>
          </nav>
          {teacherMoreOpen && (
            <div className="lg:hidden fixed inset-0 z-50 bg-black/55" role="dialog" aria-modal="true"
              aria-label="More teacher sections"
              onClick={(e) => { if (e.target === e.currentTarget) setTeacherMoreOpen(false); }}>
              <div className="absolute bottom-0 inset-x-0 bg-[var(--surface)] text-[var(--text)] rounded-t-[2rem] p-4 pb-safe max-h-[86vh] overflow-y-auto">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="font-display text-lg font-extrabold flex-1">More Sections</h3>
                  <button type="button" aria-label="Close more sections" onClick={() => setTeacherMoreOpen(false)}
                    className="w-11 h-11 grid place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface2)]">
                    <X size={20} />
                  </button>
                </div>
                <p className="text-xs font-bold mb-3" style={{ color: settings.theme }}>
                  <Link2 size={12} className="inline -mt-0.5" /> Linked with Admin &amp; Principal — your attendance, fees and requests update live for them.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {navItems
                    .filter((n) => !["dashboard", "attendance", "fees", "timetable", "messages"].includes(n.key))
                    .map((n) => {
                      const active = view === n.key;
                      const label = n.key === "staffAttendance" ? "My Attendance"
                        : n.key === "exams" ? "Results" : n.label;
                      return (
                        <button key={n.key} type="button" aria-label={label} aria-pressed={active}
                          onClick={() => goView(n.key)}
                          className={`relative flex flex-col items-center justify-center gap-1.5 min-h-20 px-1 py-3 rounded-2xl border text-[12px] font-extrabold text-center ${active ? "text-white border-transparent" : "bg-[var(--surface2)] border-[var(--border)]"}`}
                          style={active ? { background: settings.theme } : undefined}>
                          <n.icon size={24} />
                          <span className="leading-tight">{label}</span>
                          {n.key === "alerts" && alerts.length > 0 && (
                            <span className="absolute top-1.5 right-1.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-extrabold grid place-items-center">
                              {alerts.length}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
                <button type="button" aria-label="Logout" onClick={logout}
                  className="w-full mt-3 flex items-center justify-center gap-2 px-4 py-4 min-h-14 rounded-2xl bg-red-600 text-white text-base font-extrabold shadow-md active:scale-[0.99]">
                  <LogOut size={19} />Logout
                  <span className="font-bold opacity-90">— {logoutWho}</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Add Class Attendance sheet: Add on Attendance opens the whole
          class name list here — never a single-student manual form.
          Teacher: their in-charge class students auto-appear. Admin/
          Principal: pick a class and all its students appear. */}
      {attSheetOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 overflow-y-auto p-3 pb-safe"
          role="dialog" aria-modal="true" aria-label="Add Class Attendance"
          onClick={(e) => { if (e.target === e.currentTarget) setAttSheetOpen(false); }}>
          <div className="mx-auto max-w-3xl bg-[var(--surface)] text-[var(--text)] rounded-3xl p-4 sm:p-5 my-4 shadow-2xl">
            <div className="flex items-start gap-2 mb-1">
              <h3 className="font-display text-lg sm:text-xl font-extrabold flex-1">
                Add Attendance — {attClass}
                <span className="ml-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-bold text-white align-middle"
                  style={effectivePortion === "all" ? { background: settings.theme, color: "#fff" } : portionPillStyle(effectivePortion)}>
                  {portionLabel}
                </span>
              </h3>
              <button type="button" aria-label="Close add attendance sheet"
                onClick={() => setAttSheetOpen(false)} className={btnGhost}><X size={16} /></button>
            </div>
            <p className="text-sm text-[var(--dim)] mb-4">
              {isIndividualTeacher
                ? "All students of your in-charge class are listed name-wise (A–Z). Tap Present, Absent, Leave or Late in front of each name, then press Save Attendance — the whole class saves together."
                : "All students of the selected class are listed name-wise (A–Z). Tap Present, Absent, Leave or Late in front of each name, then press Save Attendance — the whole class saves together."}
              {attendance.some((a) => a.d.date === attDate && a.d.className === attClass)
                ? " Marks already saved for this date are shown ticked — change any tick and Save again to update."
                : ""}
            </p>
            {renderAttendanceList(true)}
            {attSheetError && (
              <p role="alert" className="mt-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm font-bold text-red-700">
                {attSheetError}
              </p>
            )}
            <div className="sticky bottom-3 z-20 mt-4 flex gap-2">
              <button type="button" disabled={busy || attStudents.length === 0}
                className={btnAccent + " flex-1 justify-center py-3.5 text-base shadow-xl"}
                style={{ background: settings.theme }}
                aria-label="Save class attendance"
                onClick={async () => {
                  const err = await saveClassAttendance();
                  if (err) { setAttSheetError(err); return; }
                  setAttSheetError("");
                  setAttSheetOpen(false);
                }}>
                <CheckCircle2 size={18} />
                {busy ? "Saving…" : `Save Attendance (${attStudents.length - (attCounts["Not Marked"] ?? 0)}/${attStudents.length} marked)`}
              </button>
              <button type="button" disabled={busy} className={btnGhost + " px-5 shadow-xl"}
                aria-label="Cancel add class attendance"
                onClick={() => setAttSheetOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit modal */}
      {formOpen && cfg && (
        <div className="fixed inset-0 z-40 bg-black/50 overflow-y-auto p-3 pb-safe" role="dialog" aria-label={`${editing ? "Edit" : "Add"} ${cfg.singular}`}>
          <form onSubmit={submitForm} className="mx-auto max-w-2xl bg-[var(--surface)] rounded-3xl p-5 my-6">
            <div className="flex items-center mb-4">
              <h3 className="font-display text-lg font-extrabold flex-1">{editing ? "Edit" : "Add"} {cfg.singular}
                <span className="ml-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-bold text-white align-middle" style={{ ...portionPillStyle(form.portion) }}>{portionDisplayName(settings, form.portion)}</span>
              </h3>
              <button type="button" aria-label="Close form" onClick={() => setFormOpen(false)} className={btnGhost}><X size={16} /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-5">
              {cfg.fields.map((f) => {
                const options = f.key === "portion"
                  ? Array.from(new Set([
                      ...allowedPortions,
                      ...(SHARED_PORTION_MODULES.has(cfg.key) ? ["shared"] : []),
                      ...(form.portion ? [form.portion] : []),
                    ]))
                  : f.key === "className" || f.key === "classTeacherOf"
                    ? (f.key === "classTeacherOf" ? ["", ...classOptions]
                      : isIndividualTeacher && cfg.key === "exams" && teachingClassNames.length
                        ? teachingClassNames : classOptions)
                  : f.key === "subject"
                    ? (isIndividualTeacher && cfg.key === "exams" && teachingSubjects.length
                      ? teachingSubjects : subjectOptions)
                    : f.options;
                return (
                  <div key={f.key} className={`text-xs font-bold text-[var(--dim)] ${f.type === "textarea" || f.type === "incharge" || f.type === "teaching" || f.type === "photo" ? "sm:col-span-2" : ""}`}>
                    <span>{f.label}{f.required ? " *" : ""}</span>
                    {f.type === "photo" ? (
                      <StudentPhotoField form={form} setForm={setForm} editing={Boolean(editing)} />
                    ) : f.type === "incharge" ? (
                      <InChargeField form={form} setForm={setForm} settings={settings}
                        classOptions={allClassOptions} allowedPortions={allowedPortions}
                        schoolRecords={schoolRecords} editingId={editing?.id ?? null}
                        query={inChargeQuery} setQuery={setInChargeQuery}
                        confirm={coInchargeConfirm} setConfirm={setCoInchargeConfirm}
                        inputCls={inputCls} />
                    ) : f.type === "teaching" ? (
                      <TeachingField form={form} setForm={setForm} settings={settings}
                        classOptions={allClassOptions} subjectOptions={subjectOptions}
                        allowedPortions={allowedPortions}
                        schoolRecords={schoolRecords} inputCls={inputCls} />
                    ) : f.type === "teacherSelect" ? (() => {
                      const portionTeachers = schoolRecords.filter((r) => r.module === "teachers"
                        && r.d.status !== "Left"
                        && normalizePortion(r.d.portion) === normalizePortion(form.portion));
                      const q = teacherSearch.trim().toLowerCase();
                      const shown = portionTeachers.filter((r) => !q
                        || `${r.d.name} ${r.d.employeeId} ${r.d.username}`.toLowerCase().includes(q));
                      return (<>
                        <input aria-label="Search teacher by name or Employee ID" type="text"
                          className={inputCls + " mt-1"} value={teacherSearch}
                          placeholder="Search teacher by name or Employee ID…"
                          onChange={(e) => setTeacherSearch(e.target.value)} />
                        <select aria-label={f.label} className={inputCls + " mt-1.5"} value={form.teacher ?? ""}
                          onChange={(e) => {
                            const t = portionTeachers.find((r) => r.d.name === e.target.value);
                            setForm({ ...form, teacher: e.target.value,
                              teacherId: t ? String(t.id) : "", employeeId: t?.d.employeeId ?? "" });
                            setConflictAck("");
                          }}>
                          <option value="">— Select teacher ({portionDisplayName(settings, form.portion)}) —</option>
                          {form.teacher && !shown.some((r) => r.d.name === form.teacher) && (
                            <option value={form.teacher}>{form.teacher}{form.employeeId ? ` (${form.employeeId})` : ""}</option>
                          )}
                          {shown.map((r) => (
                            <option key={r.id} value={r.d.name}>
                              {r.d.name} — {r.d.employeeId || "No ID"}{r.d.subject ? ` • ${r.d.subject}` : ""}{r.d.hasLogin === "Yes" ? "" : " • No login yet"}
                            </option>
                          ))}
                        </select>
                        <span className="block text-[11px] font-semibold normal-case mt-1">
                          {portionTeachers.length === 0
                            ? `No teachers in ${portionDisplayName(settings, form.portion)} yet — add the teacher first, then assign periods.`
                            : form.teacher
                              ? `On save, this period will automatically appear in ${form.teacher}'s account (Today's Periods + My Timetable) with a notification.`
                              : "Only teachers of the selected portion are listed. The period is delivered to the chosen teacher's account."}
                        </span>
                      </>);
                    })() : f.type === "teacherPassword" ? (
                      <>
                        <span className="flex gap-1.5 mt-1">
                          <input aria-label={f.label} type={showTeacherPassword ? "text" : "password"}
                            autoComplete="new-password" className={inputCls} value={form[f.key] ?? ""}
                            placeholder={editing?.d.hasLogin === "Yes" ? "Leave blank to keep current password" : "Set teacher password"}
                            onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                          <button type="button" aria-label={showTeacherPassword ? "Hide teacher password" : "Show teacher password"}
                            onClick={() => setShowTeacherPassword(!showTeacherPassword)}
                            className="px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold shrink-0">
                            {showTeacherPassword ? "Hide" : "Show"}
                          </button>
                          <button type="button" aria-label="Generate teacher password"
                            onClick={() => { setForm({ ...form, loginPassword: generatePassword() }); setShowTeacherPassword(true); }}
                            className="px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold shrink-0">
                            Generate
                          </button>
                        </span>
                        <span className="block text-[11px] font-semibold normal-case mt-1">
                          {editing?.d.hasLogin === "Yes"
                            ? "A login already exists. Type a new password only to reset it; blank keeps the current one."
                            : "Give this password to the teacher. It is stored hashed and never shown again."}
                        </span>
                      </>
                    ) : f.key === "username" && cfg.key === "teachers" ? (
                      <>
                        <span className="flex gap-1.5 mt-1">
                          <input aria-label={f.label} type="text" autoComplete="off" className={inputCls}
                            value={form[f.key] ?? ""} placeholder="e.g. imran.shahid"
                            onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                          <button type="button" aria-label="Suggest username"
                            onClick={() => {
                              const taken = new Set(schoolRecords
                                .filter((r) => r.module === "teachers" && r.id !== editing?.id)
                                .map((r) => (r.d.username ?? "").toLowerCase()).filter(Boolean));
                              setForm({ ...form, username: suggestUsername(form.name ?? "", taken) });
                            }}
                            className="px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold shrink-0">
                            Suggest
                          </button>
                        </span>
                        <span className="block text-[11px] font-semibold normal-case mt-1">
                          Unique for every teacher. The teacher signs in with this username from the
                          same single login as Admin — their dashboard opens according to the in-charge
                          class assigned above (e.g. Class 7). Office usernames (admin, principal,
                          accountant, reception) cannot be used for a teacher.
                        </span>
                      </>
                    ) : f.type === "auto" ? (
                      <>
                        <input aria-label={f.label} type="text" readOnly className={inputCls + " mt-1 font-bold opacity-80"} value={form[f.key] ?? ""}
                          placeholder={cfg.key === "payroll" ? "Auto-filled from teacher/staff" : "Auto-generated"} />
                        <span className="block text-[11px] font-semibold normal-case mt-1">
                          {cfg.key === "payroll"
                            ? "Filled automatically when you pick a teacher/staff name above."
                            : editing
                              ? "Auto-generated ID — it never changes and is never reused."
                              : "This ID will be assigned automatically when you save. No need to type it."}
                        </span>
                      </>
                    ) : f.type === "select" ? (
                      <select aria-label={f.label} className={inputCls + " mt-1"} value={form[f.key] ?? ""}
                        onChange={(e) => {
                          const next = { ...form, [f.key]: e.target.value };
                          if (cfg.key === "timetable" && f.key === "period") {
                            const n = Math.max(1, Math.min(12, num(e.target.value) || 1));
                            next.startTime = `${String(7 + n).padStart(2, "0")}:00`;
                            next.endTime = `${String(7 + n).padStart(2, "0")}:45`;
                          }
                          setConflictAck("");
                          if (cfg.key === "timetable" && f.key === "portion") {
                            const t = schoolRecords.find((r) => r.module === "teachers"
                              && ((next.teacherId && String(r.id) === next.teacherId)
                                || (r.d.name ?? "") === (next.teacher ?? "")));
                            if (t && normalizePortion(t.d.portion) !== normalizePortion(e.target.value)) {
                              next.teacher = ""; next.teacherId = ""; next.employeeId = "";
                            }
                          }
                          setConflictAck("");
                          setForm(next);
                        }}>
                        {(options ?? []).map((o) => <option key={o} value={o}>{f.key === "portion" ? portionDisplayName(settings, o) : o || "— None —"}</option>)}
                      </select>
                    ) : f.type === "textarea" ? (
                      <textarea aria-label={f.label} className={inputCls + " mt-1"} rows={2} value={form[f.key] ?? ""}
                        onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                    ) : (
                      <input aria-label={f.label} type={f.type ?? "text"} className={inputCls + " mt-1"} value={form[f.key] ?? ""}
                        list={f.key === "studentName" || f.key === "applicantName" || f.key === "issuedTo" || f.key === "reservedBy" ? "student-names" : f.key === "teacherName" || f.key === "teacher" ? "teacher-names" : undefined}
                        onChange={(e) => {
                          const next = { ...form, [f.key]: e.target.value };
                          if (cfg.key === "teachers" && f.key === "name" && !(form.username ?? "").trim()) {
                            const taken = new Set(schoolRecords
                              .filter((r) => r.module === "teachers" && r.id !== editing?.id)
                              .map((r) => (r.d.username ?? "").toLowerCase()).filter(Boolean));
                            next.username = suggestUsername(e.target.value, taken);
                          }
                          if (f.key === "studentName") {
                            const s = (isIndividualTeacher && cfg.key === "exams" ? teachingStudents : students)
                              .find((x) => x.d.name === e.target.value);
                            if (s && normalizePortion(s.d.portion)) next.portion = normalizePortion(s.d.portion);
                            if (s) { next.className = s.d.className ?? next.className ?? ""; if (cfg.key === "fees" && !num(next.tuition)) { next.tuition = s.d.monthlyFee ?? "0"; if (num(s.d.scholarship)) next.concession = s.d.scholarship ?? "0"; } }
                          }
                          if (f.key === "teacherName") {
                            const t = teachers.find((x) => x.d.name === e.target.value);
                            if (t && normalizePortion(t.d.portion)) next.portion = normalizePortion(t.d.portion);
                            if (cfg.key === "payroll") {
                              next.employeeId = t?.d.employeeId ?? "";
                              if (t && !num(next.basic)) {
                                next.basic = t.d.salary ?? "0";
                                const basic = num(t.d.salary);
                                if (num(settings.taxPercent)) next.tax = String(Math.round((basic * num(settings.taxPercent)) / 100));
                                if (num(settings.providentPercent)) next.providentFund = String(Math.round((basic * num(settings.providentPercent)) / 100));
                              }
                              if (t?.d.bankAccount && !next.bankAccount) next.bankAccount = t.d.bankAccount;
                            }
                            if (cfg.key === "staffAttendance") {
                              next.employeeId = t?.d.employeeId ?? "";
                              next.teacherId = t ? String(t.id) : "";
                              if (t && normalizePortion(t.d.portion)) next.portion = normalizePortion(t.d.portion);
                            }
                          }
                          if (f.key === "applicantName" && cfg.key === "leaves") {
                            const st = students.find((x) => x.d.name === e.target.value);
                            if (st) { next.applicantType = "Student"; next.className = st.d.className ?? ""; if (normalizePortion(st.d.portion)) next.portion = normalizePortion(st.d.portion); }
                            else if (teachers.some((x) => x.d.name === e.target.value)) {
                              next.applicantType = "Teacher";
                              const tp = teachers.find((x) => x.d.name === e.target.value);
                              if (tp && normalizePortion(tp.d.portion)) next.portion = normalizePortion(tp.d.portion);
                            }
                          }
                          setForm(next);
                        }} />
                    )}
                  </div>
                );
              })}
            </div>
            {cfg.key === "timetable" && form.teacher && (() => {
              const conflicts = timetableConflicts(settings, form,
                schoolRecords.filter((r) => r.module === "timetable"), editing?.id ?? null);
              if (!conflicts.length) return (
                <p className="text-sm font-bold mt-3" style={{ color: settings.theme }}>
                  ✓ No conflict — {form.teacher} is free at this time.
                </p>
              );
              return (
                <div role="alert" className="mt-3 rounded-2xl border border-red-300 bg-red-50 text-red-800 px-3.5 py-3">
                  <p className="text-sm font-extrabold flex items-center gap-1.5"><AlertTriangle size={16} />Timetable conflict</p>
                  {conflicts.map((c) => <p key={c} className="text-sm mt-1">{c}</p>)}
                  <p className="text-xs font-bold mt-1.5">
                    {settings.timetableConflict === "warn"
                      ? "Conflict handling is set to Warn — you can save anyway after the warning."
                      : "Conflict handling is set to Block (Settings) — change the day, time, teacher, class or room to save."}
                  </p>
                </div>
              );
            })()}
            <datalist id="student-names">{(isIndividualTeacher && cfg.key === "exams" ? teachingStudents : students).map((s) => <option key={s.id} value={s.d.name} />)}</datalist>
            <datalist id="teacher-names">{teachers.map((t) => <option key={t.id} value={t.d.name} />)}</datalist>
            {cfg.key === "fees" && <p className="text-sm font-bold mt-3">Total Payable: {cur} {feeTotal(form).toLocaleString()} • Balance: {cur} {Math.max(0, feeTotal(form) - num(form.paidAmount)).toLocaleString()}</p>}
            {cfg.key === "exams" && num(form.totalMarks) > 0 && <p className="text-sm font-bold mt-3">Percentage: {Math.round((num(form.obtained) / num(form.totalMarks)) * 100)}% • Grade: {gradeOf((num(form.obtained) / num(form.totalMarks)) * 100)}</p>}
            {cfg.key === "payroll" && <p className="text-sm font-bold mt-3">Net Payable: {cur} {payrollNet(form).toLocaleString()}</p>}
            {formError && <p role="alert" className="text-sm text-red-600 mt-3">{formError}</p>}
            <div className="flex gap-2 mt-5">
              <button type="submit" disabled={saveMut.isPending} className={btnAccent + " flex-1 justify-center py-3"} style={{ background: settings.theme }}>
                {saveMut.isPending ? "Saving…" : editing ? "Save Changes" : `Add ${cfg.singular}`}
              </button>
              <button type="button" className={btnGhost} onClick={() => setFormOpen(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete confirm */}
      {confirmDelete && (
        <div className="fixed inset-0 z-40 bg-black/50 grid place-items-center p-4" role="dialog" aria-label="Confirm delete">
          <div className="bg-[var(--surface)] rounded-3xl p-5 max-w-sm w-full text-center">
            <AlertTriangle size={32} className="mx-auto text-red-600 mb-2" />
            <p className="font-display font-bold mb-1">Delete this record?</p>
            <p className="text-sm text-[var(--dim)] mb-4">{Object.entries(confirmDelete.d).filter(([k, v]) => k !== "photo" && v).map(([, v]) => v).slice(0, 3).join(" • ")}</p>
            <div className="flex gap-2">
              <button type="button" className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-bold" aria-label="Confirm delete"
                onClick={() => deleteMut.mutate(confirmDelete.id)}>Yes, Delete</button>
              <button type="button" className={btnGhost + " flex-1 justify-center"} onClick={() => setConfirmDelete(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Print preview — printer profile (Settings → Printers) is
          pre-selected per document and can be changed here; paper
          size, copies and margins apply to the print file. */}
      {printState && (() => {
        const printers = parsePrinters(settings);
        const docKind = printState.kind === "idcards" ? "idcard"
          : printState.kind === "timetable" ? "report" : printState.kind;
        const docLabel = PRINT_DOCS.find((x) => x.kind === docKind)?.label ?? "Document";
        const selectedPrinter = printers.find((x) => x.id === printState.printerId)
          ?? printerForDoc(settings, printState.kind);
        /* Only the format selected in Settings is shown/printed here;
           other formats never appear in the preview. */
        const formatKey = FORMAT_SETTING_KEY[printState.kind];
        const selectedFormat = formatKey
          ? (num(settings[formatKey]) || printState.format) : printState.format;
        const selectedFormatName = (printState.kind === "idcard" || printState.kind === "idcards"
          ? ID_FORMAT_NAMES : FORMAT_NAMES)[selectedFormat - 1] ?? "";
        return (
        <div className="fixed inset-0 z-40 bg-black/60 overflow-y-auto p-3 pb-safe" role="dialog" aria-label="Print preview">
          <div className={`mx-auto my-4 ${printState.kind === "challan" ? "max-w-6xl" : "max-w-3xl"}`}>
            <div className="bg-[var(--surface)] rounded-2xl p-3 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-2.5 min-h-11 rounded-lg text-xs font-bold text-white"
                  style={{ background: (printState.kind === "idcard" || printState.kind === "idcards" ? ID_FORMAT_COLORS : FORMAT_COLORS)[selectedFormat - 1] ?? "#065f46" }}>
                  {docLabel} Format: {selectedFormat}. {selectedFormatName}
                </span>
                <span className="text-[11px] font-semibold text-[var(--dim)]">
                  Selected in Settings → Print Formats — change it there only.
                </span>
                <span className="flex-1" />
                <button type="button" className={btnAccent} style={{ background: settings.theme }}
                  data-print-now="1" aria-label={`Print ${docLabel} now`}
                  onClick={() => {
                    const el = document.getElementById("print-area");
                    const html = wrapPrintHtml(settings.schoolName || docLabel, el?.outerHTML ?? "", selectedPrinter,
                      pageOptsFor(printState.kind, selectedPrinter, selectedFormat));
                    if (openPrintDialog(html)) {
                      flash(printState.kind === "challan"
                        ? "Print dialog opening — fee challan is set to one A4 page with 3 copies (School, Parent, Record). Your connected printer will appear in the dialog, just press Print."
                        : `Print dialog opening for ${printerSummary(selectedPrinter)} — your connected printer will appear there, just press Print.`);
                    } else {
                      download(`${printState.kind}-format${selectedFormat}.html`, html, "text/html");
                      flash("The browser blocked the print dialog, so the print file was downloaded — open it to print.");
                    }
                  }}>
                  <Printer size={16} />Print Now
                </button>
                <button type="button" className={btnGhost} aria-label="Download print file"
                  onClick={() => {
                    const el = document.getElementById("print-area");
                    download(`${printState.kind}-format${selectedFormat}.html`,
                      wrapPrintHtml(settings.schoolName || docLabel, el?.outerHTML ?? "", selectedPrinter,
                        pageOptsFor(printState.kind, selectedPrinter, selectedFormat)), "text/html");
                    flash(`Print file downloaded for ${printerSummary(selectedPrinter)}. Open it any time to print.`);
                  }}>
                  <Download size={16} />Download File
                </button>
                <button type="button" aria-label="Close print preview" className={btnGhost} onClick={() => setPrintState(null)}><X size={16} /></button>
              </div>
              <div className="flex flex-wrap items-end gap-2 mt-3">
                <label className="text-xs font-bold text-[var(--dim)] flex-1 min-w-52">Printer for {docLabel}
                  <select aria-label={`Printer for ${docLabel}`}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-sm mt-1"
                    value={selectedPrinter?.id ?? ""}
                    onChange={(e) => {
                      const printerId = e.target.value;
                      setPrintState({ ...printState, printerId });
                      if (printerId) {
                        const defaults = { ...parsePrinterDefaults(settings), [docKind]: printerId };
                        void api.saveSettings({ entries: [{ key: "printerDefaults", value: JSON.stringify(defaults) }] })
                          .then(() => {
                            invalidate();
                            flash(`${printers.find((x) => x.id === printerId)?.name ?? "Printer"} saved as the permanent printer for ${docLabel} — it will be auto-selected every time.`);
                          })
                          .catch(() => flash("Printer applied for this print, but could not be saved as permanent. Please try again."));
                      }
                    }}>
                    {printers.length === 0 && <option value="">No printer added yet — browser defaults</option>}
                    {printers.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} — {x.type}, {paperLabel(x.paper)}, {x.copies} cop{x.copies === 1 ? "y" : "ies"}{x.isDefault ? " (Default)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs font-bold pb-2.5">{printState.kind === "challan"
                      ? `One A4 page • 3 copies: School Copy, Parent Copy, Record Copy${selectedPrinter ? ` • ${selectedPrinter.name}` : ""}`
                      : printState.kind === "idcard" || printState.kind === "idcards"
                        ? `Student ID Card size: ${idCardLandscape(selectedFormat) ? ID_CARD_SIZE_LABEL : `${ID_CARD_H_IN} × ${ID_CARD_W_IN} inch`} • ${printerSummary(selectedPrinter)}`
                        : printerSummary(selectedPrinter)}</p>
              </div>
              <p className="text-[11px] text-[var(--dim)] mt-2 leading-relaxed">
                <strong>Printer:</strong> a website cannot see the list of all Windows printers by itself, or
                print silently without a dialog. To connect a USB printer with your permission, go to
                Settings → Printers → <strong>Add Printer / Connect Printer</strong> and select it in Chrome&apos;s
                picker — its name is saved as the permanent default. For printing, press <strong>Print Now</strong> —
                the print dialog opens straight away, the printer connected to this computer appears there
                automatically, and your saved default printer profile (paper size, copies and margins) is
                already applied. Just press Print in the dialog.
                {printers.length === 0
                  ? " Add your printer once in Settings → Printers and set it as the permanent default, so the right paper/copies are remembered for each document."
                  : " Your permanent default printer for this document is auto-selected above — selecting another printer here saves it as the new permanent default."}
              </p>
              <p className="text-[11px] text-[var(--dim)] mt-1.5 leading-relaxed">
                <strong>Permanent format:</strong> this format is selected in Settings → Print Formats.
                Only this selected format is shown here; every {` ${docLabel} `}print uses this same design
                until you change it in Settings.
                {printState.kind === "challan"
                  ? " Fee challan always prints 3 copies on one A4 page — School Copy, Parent Copy and Record Copy — with dashed cut lines between them."
                  : ""}
              </p>
            </div>
            <div className="mx-auto bg-white rounded-2xl shadow-lg overflow-x-auto"
              style={{
                maxWidth: printState.kind === "challan" ? 1123 : paperWidthPx(selectedPrinter?.paper ?? "A4"),
                padding: Math.min(48, Math.round((printState.kind === "challan"
                  ? Math.min(selectedPrinter?.margin ?? 8, 10) : (selectedPrinter?.margin ?? 10)) * 3.78)),
              }}>
              <PrintDoc kind={printState.kind} rec={printState.rec} all={records} settings={settings} format={selectedFormat} />
            </div>
            <p className="text-center text-xs text-white/80 mt-3">Print Now opens the print dialog in this same tab (no new tab) — your connected printer will be there, just press Print. Shortcut: {formatShortcutCombo(parseKeyboardShortcuts(settings).print)}.</p>
          </div>
        </div>
        );
      })()}

      {undoDelete && (
        <div className="fixed bottom-safe-offset-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white rounded-2xl px-4 py-3 flex items-center gap-3 shadow-xl max-w-[92vw]" role="status">
          <span className="text-sm font-semibold truncate">Deleted: {undoDelete.label}</span>
          <button type="button" aria-label="Undo delete" className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-sm font-bold shrink-0"
            onClick={async () => {
              try { await api.restoreRecord({ id: undoDelete.id }); invalidate(); setUndoDelete(null); flash("Record restored."); }
              catch { flash("Could not restore."); }
            }}>Undo</button>
          <button type="button" aria-label="Dismiss undo" className="shrink-0" onClick={() => setUndoDelete(null)}><X size={16} /></button>
        </div>
      )}

      {shortcutsOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 overflow-y-auto p-3" role="dialog" aria-label="Keyboard shortcuts"
          onClick={() => setShortcutsOpen(false)}>
          <div className="mx-auto my-10 max-w-md bg-[var(--surface)] text-[var(--text)] rounded-3xl p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-4">
              <Keyboard size={20} />
              <h3 className="font-display text-lg font-extrabold flex-1">Keyboard Shortcuts</h3>
              <button type="button" aria-label="Close shortcuts" className={btnGhost} onClick={() => setShortcutsOpen(false)}><X size={16} /></button>
            </div>
            <div className="space-y-2">
              {SHORTCUT_DEFS.map((sc) => (
                <div key={sc.id} className="flex items-center gap-3">
                  <kbd className="shrink-0 min-w-24 text-center px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface2)] text-xs font-extrabold">{sc.id === "help" && parseKeyboardShortcuts(settings).help === "alt+/" ? "?  or  Alt + /" : formatShortcutCombo(parseKeyboardShortcuts(settings)[sc.id])}</kbd>
                  <span className="text-sm font-semibold">{sc.action}</span>
                </div>
              ))}
              <div className="flex items-center gap-3">
                <kbd className="shrink-0 min-w-24 text-center px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface2)] text-xs font-extrabold">Esc</kbd>
                <span className="text-sm font-semibold">Close search / shortcuts / sheet</span>
              </div>
            </div>
            <p className="text-[11px] text-[var(--dim)] mt-4">Typing ke doran sirf Ctrl wale shortcuts chalte hain. Ye keys Settings → Keyboard Shortcuts se change ho sakti hain. Print hamesha isi tab mein hota hai, new tab nahi khulta.</p>
          </div>
        </div>
      )}

      {globalSearchOpen && (
        <GlobalSearch records={records} query={globalQuery} setQuery={setGlobalQuery}
          close={() => setGlobalSearchOpen(false)} settings={settings}
          go={(module: string, term: string) => { setGlobalSearchOpen(false); setGlobalQuery(""); goView(module, term); }} />
      )}

      {profile && (
        <ProfileModal rec={profile} records={records} settings={settings} cur={cur}
          messages={messageRecords} audit={auditRecords}
          close={() => setProfile(null)} go={(m: string, term: string) => { setProfile(null); goView(m, term); }} />
      )}

      {payModal && (
        <div className="fixed inset-0 z-40 bg-black/50 grid place-items-center p-4" role="dialog" aria-label="Record fee payment">
          <div className="bg-[var(--surface)] rounded-3xl p-5 max-w-sm w-full">
            <h3 className="font-display font-extrabold mb-1">Record Payment</h3>
            <p className="text-sm text-[var(--dim)] mb-3">{payModal.rec.d.studentName} • {payModal.rec.d.className} • {payModal.rec.d.month}<br />
              Total {cur} {feeTotal(payModal.rec.d).toLocaleString()} • Already paid {cur} {num(payModal.rec.d.paidAmount).toLocaleString()} •
              Balance {cur} {Math.max(0, feeTotal(payModal.rec.d) - num(payModal.rec.d.paidAmount)).toLocaleString()}</p>
            <label className="text-xs font-bold text-[var(--dim)]">Amount Received
              <input aria-label="Payment amount" type="number" className={inputCls + " mt-1"} value={payModal.amount}
                onChange={(e) => setPayModal({ ...payModal, amount: e.target.value })} /></label>
            <label className="text-xs font-bold text-[var(--dim)] block mt-3">Method
              <select aria-label="Payment method" className={inputCls + " mt-1"} value={payModal.method}
                onChange={(e) => setPayModal({ ...payModal, method: e.target.value })}>
                {["Cash", "Bank", "Online", "Cheque"].map((m) => <option key={m}>{m}</option>)}
              </select></label>
            <p className="text-[11px] text-[var(--dim)] mt-2">Partial payment is supported. Paying more than the balance saves the extra as advance balance. The receipt is also added to the Accounts ledger.</p>
            <div className="flex gap-2 mt-4">
              <button type="button" disabled={busy} aria-label="Save payment"
                className={btnAccent + " flex-1 justify-center py-2.5"} style={{ background: settings.theme }}
                onClick={async () => {
                  const amount = num(payModal.amount);
                  if (amount <= 0) { flash("Enter a payment amount greater than zero."); return; }
                  setBusy(true);
                  try {
                    const total = feeTotal(payModal.rec.d);
                    const newPaid = num(payModal.rec.d.paidAmount) + amount;
                    const advance = Math.max(0, newPaid - total) + num(payModal.rec.d.advanceBalance);
                    await api.saveRecord({ id: payModal.rec.id, module: "fees", data: JSON.stringify({
                      ...payModal.rec.d, paidAmount: String(Math.min(newPaid, total)),
                      advanceBalance: String(advance), paymentDate: today(), method: payModal.method,
                      status: newPaid >= total ? "Paid" : "Partial",
                    }) });
                    await api.saveRecord({ id: null, module: "accounts", data: JSON.stringify({
                      portion: normalizePortion(payModal.rec.d.portion) || "shared",
                      title: `Fee received - ${payModal.rec.d.studentName} (${payModal.rec.d.month})`, type: "Income",
                      category: "Fee Collection", amount: String(amount), date: today(), method: payModal.method,
                      paidTo: payModal.rec.d.studentName ?? "", voucherNo: `${settings.receiptPrefix}${payModal.rec.id}`, notes: "", status: "Cleared",
                    }) });
                    invalidate(); setPayModal(null);
                    flash(newPaid >= total ? "Fee fully paid and added to Accounts." : "Partial payment saved and added to Accounts.");
                  } catch { flash("Could not record payment."); } finally { setBusy(false); }
                }}>Save Payment</button>
              <button type="button" className={btnGhost} onClick={() => setPayModal(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusPill({ value }: { value: string }) {
  const good = ["Active", "Paid", "Present", "Available", "Returned", "Approved", "Published", "Cleared", "Admitted", "Completed", "Scheduled"].includes(value);
  const bad = ["Unpaid", "Absent", "Overdue", "Left", "Lost", "Inactive", "Rejected", "Transferred", "Withdrawn", "Cancelled", "Expired"].includes(value);
  const warn = ["Partial", "Late", "Pending", "Issued", "On Leave", "Leave", "Maintenance", "Reserved", "New", "Draft", "Half Day"].includes(value);
  const cls = good ? "bg-emerald-100 text-emerald-800" : bad ? "bg-red-100 text-red-800" : warn ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700";
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${cls}`}>{value}</span>;
}

function RowActions({ cfgKey, rec, settings, busy, role, readOnly, onEdit, onDelete, onPrint, onQuick, onProfile, onPay, onWhatsApp }: {
  cfgKey: string; rec: Rec; settings: Record<string, string>; busy: boolean;
  role: string; readOnly: boolean;
  onEdit: () => void; onDelete: () => void;
  onPrint: (kind: string, format: number) => void;
  onQuick: (rec: Rec, patch: Record<string, string>, msg: string) => void;
  onProfile: () => void; onPay: () => void; onWhatsApp: (rec: Rec) => void;
}) {
  const small = "inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface2)] text-xs font-bold";
  const name = rec.d.name || rec.d.studentName || rec.d.teacherName || rec.d.bookTitle || rec.d.routeName || rec.d.subject || "record";
  return (
    <div className="flex flex-wrap gap-1.5">
      {(cfgKey === "students" || cfgKey === "teachers") && <button type="button" className={small} aria-label={`Profile of ${name}`} onClick={onProfile}><UserRound size={13} />Profile</button>}
      {cfgKey === "students" && <button type="button" className={small} aria-label={`ID card for ${name}`} onClick={() => onPrint("idcard", num(settings.idCardFormat) || 1)}><IdCard size={13} />ID Card</button>}
      {cfgKey === "fees" && rec.d.status !== "Paid" && rec.d.status !== "Waived" && (
        <button type="button" disabled={busy} className={small} aria-label={`Record payment from ${name}`} onClick={onPay}><Wallet2 size={13} />Part Pay</button>
      )}
      {cfgKey === "leaves" && rec.d.status === "Pending" && (<>
        <button type="button" disabled={busy} className={small} aria-label={`Approve leave of ${name}`}
          onClick={() => onQuick(rec, { status: "Approved", approvedBy: "Admin/Principal" }, `Leave approved for ${name}.`)}><CheckCircle2 size={13} />Approve</button>
        <button type="button" disabled={busy} className={small + " text-red-600"} aria-label={`Reject leave of ${name}`}
          onClick={() => onQuick(rec, { status: "Rejected", approvedBy: "Admin/Principal" }, `Leave rejected for ${name}.`)}><X size={13} />Reject</button>
      </>)}
      {cfgKey === "exams" && rec.d.recheck !== "Requested" && (
        <button type="button" disabled={busy} className={small} aria-label={`Request recheck for ${name}`}
          onClick={() => onQuick(rec, { recheck: "Requested" }, `Recheck requested for ${name} (${rec.d.subject}).`)}><RefreshCw size={13} />Recheck</button>
      )}
      {cfgKey === "library" && rec.d.status === "Available" && rec.d.reservedBy && (
        <button type="button" disabled={busy} className={small} aria-label={`Issue reserved book ${name}`}
          onClick={() => onQuick(rec, { status: "Issued", issuedTo: rec.d.reservedBy ?? "", issueDate: today(), reservedBy: "" }, `Book issued to ${rec.d.reservedBy}.`)}><BookOpen size={13} />Issue to Reserved</button>
      )}
      {cfgKey === "inquiries" && rec.d.status !== "Admitted" && (
        <button type="button" disabled={busy} className={small} aria-label={`Mark inquiry admitted ${name}`}
          onClick={() => onQuick(rec, { status: "Admitted" }, `${name} marked as admitted. Add the student record from Students module.`)}><UserPlus size={13} />Admitted</button>
      )}
      {cfgKey === "fees" && <button type="button" className={small} aria-label={`Challan for ${name}`} onClick={() => onPrint("challan", num(settings.challanFormat) || 1)}><Receipt size={13} />Challan</button>}
      {cfgKey === "fees" && (
        <button type="button" className={small} style={{ background: "#128c4a", color: "#fff", borderColor: "#128c4a" }}
          aria-label={`WhatsApp fee challan to parent of ${name}`} onClick={() => onWhatsApp(rec)}>
          <MessageCircle size={13} />WhatsApp</button>
      )}
      {cfgKey === "fees" && rec.d.status !== "Paid" && (
        <button type="button" disabled={busy} className={small} aria-label={`Collect fee from ${name}`}
          onClick={() => onQuick(rec, { paidAmount: String(feeTotal(rec.d)), status: "Paid", paymentDate: today() }, `Fee collected from ${name}.`)}>
          <Wallet size={13} />Collect</button>
      )}
      {cfgKey === "exams" && <button type="button" className={small} aria-label={`Report card for ${name}`} onClick={() => onPrint("reportcard", num(settings.reportCardFormat) || 1)}><Award size={13} />Report Card</button>}
      {cfgKey === "payroll" && <button type="button" className={small} aria-label={`Salary slip for ${name}`} onClick={() => onPrint("salary", num(settings.salaryFormat) || 1)}><Banknote size={13} />Slip</button>}
      {cfgKey === "payroll" && role === "Principal" && payrollApproval(rec.d) !== "Approved" && rec.d.status !== "Paid" && (
        <button type="button" disabled={busy} className={small} style={{ background: "#15803d", color: "#fff", borderColor: "#15803d" }}
          aria-label={`Approve salary of ${name} and send to accountant`}
          onClick={() => onQuick(rec, { approvalStatus: "Approved", approvedBy: "Principal", approvedAt: today() },
            `Salary approved for ${name} and sent to the Accountant to pay.`)}><CheckCircle2 size={13} />Approve & Send to Accountant</button>
      )}
      {cfgKey === "payroll" && role === "Accountant" && payrollApproval(rec.d) === "Approved" && rec.d.status !== "Paid" && (
        <button type="button" disabled={busy} className={small} aria-label={`Mark salary paid for ${name}`}
          onClick={() => onQuick(rec, { status: "Paid", paymentDate: today(), paidBy: "Accountant", loanBalance: String(Math.max(0, num(rec.d.loanBalance) - num(rec.d.loanInstallment))) }, `Salary paid to ${name}${num(rec.d.loanInstallment) ? `; loan installment ${settings.currency || "Rs"} ${num(rec.d.loanInstallment).toLocaleString()} deducted` : ""}.`)}><CheckCircle2 size={13} />Pay Salary</button>
      )}
      {cfgKey === "library" && rec.d.status === "Issued" && (
        <button type="button" disabled={busy} className={small} aria-label={`Return book ${name}`}
          onClick={() => {
            const lateDays = rec.d.returnDate && rec.d.returnDate < today() ? daysBetween(rec.d.returnDate, today()) : 0;
            onQuick(rec, { status: rec.d.reservedBy ? "Reserved" : "Returned", issuedTo: "" },
              lateDays ? `Book returned: ${name}. Overdue fine: ${settings.currency || "Rs"} ${(lateDays * num(rec.d.finePerDay)).toLocaleString()} (${lateDays} days).` : `Book returned: ${name}.`);
          }}><BookOpen size={13} />Return</button>
      )}
      {!readOnly && <button type="button" className={small} aria-label={`Edit ${name}`} onClick={onEdit}><Pencil size={13} />Edit</button>}
      {!readOnly && <button type="button" className={small + " text-red-600"} aria-label={`Delete ${name}`} onClick={onDelete}><Trash2 size={13} /></button>}
    </div>
  );
}

function Panel({ title, icon: Icon, children }: { title: string; icon: typeof Users; children: React.ReactNode }) {
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8 shadow-sm">
      <h3 className="font-display text-lg font-extrabold mb-5 flex items-center gap-2.5"><Icon size={20} />{title}</h3>
      {children}
    </div>
  );
}
function MiniBar({ label, value, max, suffix, theme }: { label: string; value: number; max: number; suffix?: string; theme: string }) {
  return (
    <div className="flex items-center gap-2 mb-1.5 text-sm">
      <span className="w-32 sm:w-40 font-semibold truncate">{label}</span>
      <div className="flex-1 h-4 rounded-full bg-[var(--surface2)] overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, background: theme }} />
      </div>
      <span className="w-24 text-right font-bold text-xs">{value.toLocaleString()}{suffix ?? ""}</span>
    </div>
  );
}
const panelBtn = "inline-flex items-center gap-2 px-4 py-2.5 min-h-11 rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold disabled:opacity-50";
const panelInput = "rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-2.5 text-[15px]";

function AlertsPanel({ alerts, settings, go }: { alerts: AlertItem[]; settings: Record<string, string>; go: (v: string, s?: string) => void }) {
  const [level, setLevel] = useState("all");
  const shown = alerts.filter((a) => level === "all" || a.level === level);
  const counts = { urgent: alerts.filter((a) => a.level === "urgent").length, warning: alerts.filter((a) => a.level === "warning").length, info: alerts.filter((a) => a.level === "info").length };
  return (
    <section>
      <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight mb-1 flex items-center gap-2"><Bell size={22} />Alerts & Notifications</h2>
      <p className="text-sm text-[var(--dim)] mb-3">Live alerts from your data: fee defaulters, low attendance, overdue books, pending leaves, document and vehicle expiry, birthdays, follow-ups and more.</p>
      <div className="flex flex-wrap gap-2 mb-4">
        {[["all", `All (${alerts.length})`], ["urgent", `Urgent (${counts.urgent})`], ["warning", `Warning (${counts.warning})`], ["info", `Info (${counts.info})`]].map(([k, label]) => (
          <button key={k} type="button" aria-label={`Show ${label} alerts`} onClick={() => setLevel(k ?? "all")}
            className={`px-3.5 py-2 rounded-xl text-sm font-bold ${level === k ? "text-white" : "bg-[var(--surface)] border border-[var(--border)]"}`}
            style={level === k ? { background: k === "urgent" ? "#dc2626" : k === "warning" ? "#d97706" : settings.theme } : undefined}>{label}</button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-8 text-center">
          <CheckCircle2 size={36} className="mx-auto mb-2" style={{ color: settings.theme }} />
          <p className="font-display font-bold">No alerts here</p>
          <p className="text-sm text-[var(--dim)]">Everything looks fine for this category.</p>
        </div>
      ) : (
        <div className="grid gap-2">
          {shown.map((a) => (
            <button key={a.id} type="button" aria-label={a.title} onClick={() => go(a.go, a.search ?? "")}
              className="text-left bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-3.5 flex items-start gap-3">
              <span className={`mt-0.5 w-2.5 h-2.5 rounded-full shrink-0 ${a.level === "urgent" ? "bg-red-600" : a.level === "warning" ? "bg-amber-500" : "bg-sky-500"}`} />
              <span className="flex-1 min-w-0">
                <span className="block font-bold text-sm">{a.title}</span>
                <span className="block text-xs text-[var(--dim)] mt-0.5">{a.detail}</span>
              </span>
              <span className="text-xs font-bold shrink-0" style={{ color: settings.theme }}>Open →</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function ActivityPanel({ audit, settings, busy, setBusy, flash, invalidate }: {
  audit: Rec[]; settings: Record<string, string>; busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const shown = audit.filter((a) => filter === "all" || a.d.action === filter).slice(0, 200);
  return (
    <section>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex-1 flex items-center gap-2"><History size={22} />Activity / Audit Log</h2>
        <select aria-label="Filter activity" className={panelInput} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All actions</option>
          {["login", "create", "update", "delete", "restore", "bulk-insert", "settings", "wipe"].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button type="button" className={panelBtn} aria-label="Export activity log CSV"
          onClick={() => download("activity-log.csv", toCsv(audit.map((a) => ({ action: a.d.action ?? "", module: a.d.module ?? "", detail: a.d.detail ?? "", at: a.d.at ?? "" }))), "text/csv")}>
          <Download size={15} />CSV</button>
        <button type="button" disabled={busy} className={panelBtn + " text-red-600"} aria-label="Clear activity log"
          onClick={async () => {
            setBusy(true);
            try { await api.wipeModule({ module: "_audit" }); invalidate(); flash("Activity log cleared."); }
            catch { flash("Could not clear activity log."); } finally { setBusy(false); }
          }}>Clear Log</button>
      </div>
      <p className="text-sm text-[var(--dim)] mb-3">Every login, create, update, delete, restore, import and settings change is recorded here (latest 500). Turn it off in Settings → Advanced Controls. Theme: <span className="font-bold" style={{ color: settings.theme }}>{settings.schoolName}</span></p>
      {shown.length === 0 ? <p className="text-sm text-[var(--dim)]">No activity recorded yet.</p> : (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl divide-y divide-[var(--border)]">
          {shown.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--surface2)] capitalize">{a.d.action}</span>
              <span className="font-semibold capitalize">{a.d.module}</span>
              <span className="flex-1 min-w-32 truncate">{a.d.detail}</span>
              <span className="text-xs text-[var(--dim)]">{a.d.at ? new Date(a.d.at).toLocaleString("en-GB") : ""}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function TrashPanel({ trash, settings, busy, setBusy, flash, invalidate, onPermanent }: {
  trash: Rec[]; settings: Record<string, string>; busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void; onPermanent: (rec: Rec) => void;
}) {
  return (
    <section>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex-1 flex items-center gap-2"><Trash size={22} />Recycle Bin</h2>
        {trash.length > 0 && (
          <button type="button" disabled={busy} className={panelBtn + " text-red-600"} aria-label="Empty recycle bin"
            onClick={async () => {
              setBusy(true);
              try { await api.wipeModule({ module: "_trash" }); invalidate(); flash("Recycle bin emptied permanently."); }
              catch { flash("Could not empty recycle bin."); } finally { setBusy(false); }
            }}>Empty Bin</button>
        )}
      </div>
      <p className="text-sm text-[var(--dim)] mb-3">Deleted records stay here until you restore or permanently delete them. Employee IDs of deleted staff are still never reused.</p>
      {trash.length === 0 ? (
        <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-8 text-center">
          <Trash size={36} className="mx-auto text-[var(--dim)] mb-2" />
          <p className="font-display font-bold">Recycle bin is empty</p>
        </div>
      ) : (
        <div className="grid gap-2">
          {trash.map((r) => (
            <div key={r.id} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-3.5 flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-40">
                <p className="font-bold text-sm">{r.d.label || "Record"}</p>
                <p className="text-xs text-[var(--dim)] capitalize">{r.d.originalModule} • {(() => { try { return portionDisplayName(settings, (JSON.parse(r.d.originalData || "{}") as Record<string, string>).portion); } catch { return "Unassigned"; } })()} • deleted {r.d.deletedAt ? new Date(r.d.deletedAt).toLocaleString("en-GB") : ""}</p>
              </div>
              <button type="button" disabled={busy} aria-label={`Restore ${r.d.label || "record"}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-white text-sm font-bold disabled:opacity-50"
                style={{ background: settings.theme }}
                onClick={async () => {
                  setBusy(true);
                  try { const res = await api.restoreRecord({ id: r.id }); invalidate(); flash(res.ok ? `Restored to ${res.module}.` : "Could not restore."); }
                  catch { flash("Could not restore."); } finally { setBusy(false); }
                }}><RefreshCw size={15} />Restore</button>
              <button type="button" disabled={busy} aria-label={`Permanently delete ${r.d.label || "record"}`}
                className={panelBtn + " text-red-600"} onClick={() => onPermanent(r)}><Trash2 size={15} />Delete Forever</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function GlobalSearch({ records, query, setQuery, close, settings, go }: {
  records: Rec[]; query: string; setQuery: (q: string) => void; close: () => void;
  settings: Record<string, string>; go: (module: string, term: string) => void;
}) {
  const q = query.trim().toLowerCase();
  const results = q.length < 2 ? [] : records
    .filter((r) => r.module !== "library" && `${Object.entries(r.d).filter(([k]) => k !== "photo").map(([, v]) => v).join(" ")} ${portionDisplayName(settings, r.d.portion)}`.toLowerCase().includes(q))
    .slice(0, 40);
  const moduleLabel = (key: string) => MODULES.find((m) => m.key === key)?.label ?? key;
  return (
    <div className="fixed inset-0 z-50 bg-black/60 p-3 overflow-y-auto" role="dialog" aria-label="Global search">
      <div className="mx-auto max-w-2xl bg-[var(--surface)] text-[var(--text)] rounded-3xl p-4 my-6">
        <div className="flex items-center gap-2 mb-3">
          <Search size={20} style={{ color: settings.theme }} />
          <input autoFocus aria-label="Search everything" placeholder="Search students, teachers, Employee ID, fees, routes…"
            className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5"
            value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" aria-label="Close global search" className={panelBtn} onClick={close}><X size={16} /></button>
        </div>
        <p className="text-[11px] text-[var(--dim)] mb-2">Tip: press {formatShortcutCombo(parseKeyboardShortcuts(settings).search)} anywhere to open this search. Esc closes it.</p>
        {q.length < 2 ? <p className="text-sm text-[var(--dim)] py-4 text-center">Type at least 2 characters to search across every module.</p>
          : results.length === 0 ? <p className="text-sm text-[var(--dim)] py-4 text-center">No results for “{query}”.</p>
          : (
            <div className="grid gap-1.5 max-h-[60vh] overflow-y-auto">
              {results.map((r) => (
                <button key={r.id} type="button" aria-label={`Open ${recordTitle(r)} in ${moduleLabel(r.module)}`}
                  onClick={() => go(r.module, recordTitle(r))}
                  className="text-left rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3.5 py-2.5">
                  <span className="flex items-center gap-2">
                    <span className="font-bold text-sm flex-1 truncate">{recordTitle(r)}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full text-white shrink-0" style={{ ...portionPillStyle(r.d.portion) }}>{portionDisplayName(settings, r.d.portion)}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full text-white shrink-0" style={{ background: settings.theme }}>{moduleLabel(r.module)}</span>
                  </span>
                  <span className="block text-xs text-[var(--dim)] truncate mt-0.5">
                    {[r.d.employeeId, r.d.className, r.d.admissionNo, r.d.subject, r.d.month, r.d.status, r.d.phone].filter(Boolean).join(" • ")}
                  </span>
                </button>
              ))}
            </div>
          )}
      </div>
    </div>
  );
}

function ProfileModal({ rec, records, settings, cur, messages, audit, close, go }: {
  rec: Rec; records: Rec[]; settings: Record<string, string>; cur: string;
  messages?: Rec[]; audit?: Rec[];
  close: () => void; go: (m: string, term: string) => void;
}) {
  const isStudent = rec.module === "students";
  const name = rec.d.name ?? "";
  const fees = records.filter((r) => r.module === "fees" && r.d.studentName === name);
  const att = records.filter((r) => r.module === "attendance" && r.d.studentName === name);
  const attPct = att.length ? Math.round((att.filter((a) => a.d.status === "Present" || a.d.status === "Late").length / att.length) * 100) : null;
  const exams = records.filter((r) => r.module === "exams" && r.d.studentName === name);
  const books: typeof records = [];
  const leaves = records.filter((r) => r.module === "leaves" && r.d.applicantName === name);
  const siblings = isStudent ? records.filter((r) => r.module === "students" && r.id !== rec.id
    && ((rec.d.siblingName && r.d.name === rec.d.siblingName) || (rec.d.phone && r.d.phone === rec.d.phone && r.d.father && r.d.father === rec.d.father))) : [];
  const periods = records.filter((r) => r.module === "timetable" && teacherPeriodMatch(r, rec));
  const payroll = records.filter((r) => r.module === "payroll" && r.d.teacherName === name);
  const staffAtt = records.filter((r) => r.module === "staffAttendance" && staffRecordMatch(r, rec));
  const staffPct = staffAtt.length ? Math.round((staffAtt.filter((a) => a.d.status === "Present" || a.d.status === "Late" || a.d.status === "Half Day").length / staffAtt.length) * 100) : null;
  const examAvg = exams.length ? Math.round(exams.reduce((s, e) => s + (num(e.d.totalMarks) ? (num(e.d.obtained) / num(e.d.totalMarks)) * 100 : 0), 0) / exams.length) : null;
  const infoRows = Object.entries(rec.d).filter(([k, v]) => v
    && !["inChargeClasses", "teachingAssignments", "loginPassword", "password", "hasLogin", "teacherId", "photo"].includes(k));
  const teacherMessages = (messages ?? []).filter((m) =>
    (m.d.teacherId && m.d.teacherId === String(rec.id)) || m.d.teacherName === name);
  const lastActivity = [
    ...teacherMessages.map((m) => ({ at: m.d.createdAt ?? "", text: `${m.d.category || "Message"}: ${m.d.title || ""}` })),
    ...(audit ?? []).filter((a) => (a.d.detail ?? "").includes(name))
      .map((a) => ({ at: a.d.at ?? "", text: `${a.d.action} ${a.d.module}: ${a.d.detail}` })),
    ...records.filter((r) => r.d.updatedBy === name)
      .map((r) => ({ at: r.d.updatedAt ?? "", text: `Updated ${r.module}: ${recordTitle(r)}` })),
  ].filter((x) => x.at).sort((a, b) => b.at.localeCompare(a.at))[0];
  const timeline = [
    ...fees.map((f) => ({ date: f.d.paymentDate || f.d.dueDate || "", text: `Fee ${f.d.month}: ${f.d.status} • balance ${cur} ${Math.max(0, feeTotal(f.d) - num(f.d.paidAmount)).toLocaleString()}` })),
    ...exams.map((e) => ({ date: e.d.date || "", text: `${e.d.examType} ${e.d.subject}: ${e.d.obtained}/${e.d.totalMarks} (${gradeOf(num(e.d.totalMarks) ? (num(e.d.obtained) / num(e.d.totalMarks)) * 100 : 0)})` })),
    ...leaves.map((l) => ({ date: l.d.fromDate || "", text: `Leave ${l.d.fromDate} → ${l.d.toDate}: ${l.d.status}` })),
    ...books.map((b) => ({ date: b.d.issueDate || b.d.reservationDate || "", text: `Book: ${b.d.bookTitle} (${b.d.status})` })),
    ...payroll.map((p) => ({ date: p.d.paymentDate || "", text: `Salary ${p.d.month}: ${cur} ${payrollNet(p.d).toLocaleString()} (${p.d.status})` })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  const stat = (label: string, value: string) => (
    <div className="rounded-2xl bg-[var(--surface2)] p-3 text-center">
      <p className="font-display font-extrabold">{value}</p>
      <p className="text-[11px] font-bold text-[var(--dim)]">{label}</p>
    </div>
  );
  return (
    <div className="fixed inset-0 z-40 bg-black/55 overflow-y-auto p-3 pb-safe" role="dialog" aria-label={`Profile of ${name}`}>
      <div className="mx-auto max-w-2xl bg-[var(--surface)] text-[var(--text)] rounded-3xl p-5 my-6">
        <div className="flex items-start gap-3 mb-4">
          {isStudent && studentPhotoOf(rec.d) ? (
            <img src={studentPhotoOf(rec.d)} alt={`Photo of ${name}`}
              className="w-20 h-24 rounded-2xl object-cover border border-[var(--border)] bg-white shrink-0" />
          ) : (
            <div className="w-14 h-14 rounded-2xl grid place-items-center text-white font-display font-extrabold text-lg shrink-0" style={{ background: settings.theme }}>
              {name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <h3 className="font-display text-lg font-extrabold truncate">{name}</h3>
            <p className="text-xs text-[var(--dim)]">
              {isStudent ? `${rec.d.className} • Section ${rec.d.section} • Roll ${rec.d.roll} • ${rec.d.admissionNo}` : `${rec.d.employeeId} • ${rec.d.designation || "Teacher"} • ${rec.d.subject}`}
            </p>
            {rec.d.status && <StatusPill value={rec.d.status} />}
          </div>
          <button type="button" aria-label="Close profile" className={panelBtn} onClick={close}><X size={16} /></button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          {isStudent ? (<>
            {stat("Attendance", attPct === null ? "—" : `${attPct}%`)}
            {stat("Exam Average", examAvg === null ? "—" : `${examAvg}% (${gradeOf(examAvg)})`)}
            {stat("Fee Balance", `${cur} ${fees.reduce((s, f) => s + Math.max(0, feeTotal(f.d) - num(f.d.paidAmount)), 0).toLocaleString()}`)}
            {stat("Books / Leaves", `${books.length} / ${leaves.length}`)}
          </>) : (<>
            {stat("Weekly Periods", String(periods.length))}
            {stat("Staff Attendance", staffPct === null ? "—" : `${staffPct}%`)}
            {stat("Leave Balance", `${rec.d.leaveBalance || "—"} days`)}
            {stat("Appraisal", rec.d.appraisal || "—")}
          </>)}
        </div>
        {!isStudent && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5 mb-4">
            <p className="font-display font-extrabold flex flex-wrap items-center gap-2 text-sm">
              <Link2 size={16} style={{ color: settings.theme }} />
              Account linked with Admin & Principal
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${rec.d.hasLogin === "Yes" && rec.d.loginActive !== "No" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                {rec.d.hasLogin === "Yes" ? (rec.d.loginActive === "No" ? "Login Disabled" : "Login Active") : "No Login Yet"}
              </span>
              {rec.d.username && <span className="text-xs text-[var(--dim)]">@{rec.d.username}</span>}
            </p>
            <p className="text-xs text-[var(--dim)] mt-1.5 leading-relaxed">
              In-charge: {parseInCharge(rec.d).length ? parseInCharge(rec.d).map((e) => inChargeLabel(settings, e)).join(", ") : "No class assigned"}
              <br />Teaches: {Array.from(new Set([
                ...parseTeaching(rec.d),
                ...periods.map((r) => `${normalizePortion(r.d.portion)}|${r.d.className}|${r.d.section ?? ""}|${r.d.subject}`),
              ])).filter((e) => parseTeaching({ teachingAssignments: JSON.stringify([e]) }).length)
                .map((e) => teachingLabel(settings, e)).join(", ") || "No teaching class assigned"}
              <br />Timetable: {periods.length} period(s)/week • Messages: {teacherMessages.length}
              {teacherMessages.some((m) => m.d.requestStatus === "Pending")
                ? ` • ${teacherMessages.filter((m) => m.d.requestStatus === "Pending").length} pending request(s)` : ""}
              {lastActivity ? <><br />Last activity: {formatDateTime(lastActivity.at)} — {lastActivity.text}</> : null}
            </p>
          </div>
        )}
        {siblings.length > 0 && (
          <p className="text-sm mb-3"><strong>Siblings in school:</strong> {siblings.map((x) => `${x.d.name} (${x.d.className})`).join(", ")}</p>
        )}
        <div className="grid sm:grid-cols-2 gap-x-5 gap-y-1 mb-4">
          {infoRows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-1 border-b border-dotted border-[var(--border)] text-sm">
              <span className="text-[var(--dim)] capitalize">{k.replace(/([A-Z])/g, " $1")}</span>
              <strong className="text-right truncate">{k === "portion" ? portionDisplayName(settings, v) : v}</strong>
            </div>
          ))}
        </div>
        <h4 className="font-display font-bold mb-2">Timeline</h4>
        {timeline.length === 0 ? <p className="text-sm text-[var(--dim)] mb-3">No fees, exams, leaves or salary history yet.</p> : (
          <div className="grid gap-1 mb-4">
            {timeline.map((t, i) => (
              <div key={i} className="flex gap-3 text-sm py-1.5 border-b border-[var(--border)] last:border-0">
                <span className="text-xs text-[var(--dim)] w-24 shrink-0">{t.date || "—"}</span>
                <span>{t.text}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {isStudent && (<>
            <button type="button" className={panelBtn} aria-label="Open fees for student" onClick={() => go("fees", name)}>Fees</button>
            <button type="button" className={panelBtn} aria-label="Open attendance for student" onClick={() => go("attendance", name)}>Attendance</button>
            <button type="button" className={panelBtn} aria-label="Open exams for student" onClick={() => go("exams", name)}>Exams</button>
          </>)}
          {!isStudent && (<>
            <button type="button" className={panelBtn} aria-label={`Message ${name}`} onClick={() => go("messages", name)}><MessageSquare size={14} />Message</button>
            <button type="button" className={panelBtn} aria-label="Open payroll for employee" onClick={() => go("payroll", name)}>Payroll</button>
            <button type="button" className={panelBtn} aria-label="Open timetable for teacher" onClick={() => go("timetable", name)}>Timetable</button>
            <button type="button" className={panelBtn} aria-label="Open leaves for employee" onClick={() => go("leaves", name)}>Leaves</button>
          </>)}
        </div>
      </div>
    </div>
  );
}

function ModulePanels({ cfgKey, records, settings, cur, busy, setBusy, flash, invalidate, go, classOptions, role, onPrint }: {
  cfgKey: string; records: Rec[]; settings: Record<string, string>; cur: string;
  busy: boolean; setBusy: (b: boolean) => void; flash: (m: string) => void;
  invalidate: () => void; go: (v: string, s?: string) => void; classOptions: string[];
  role: string; onPrint: (rec: Rec) => void;
}) {
  const theme = settings.theme ?? "#065f46";
  const by = (m: string) => records.filter((r) => r.module === m);
  const [promoFrom, setPromoFrom] = useState("Class 5");
  const [promoTo, setPromoTo] = useState("Class 6");
  const [examClass, setExamClass] = useState("Class 5");
  const [examType, setExamType] = useState("First Term");
  const [seatCols, setSeatCols] = useState("5");
  const [absentTeacher, setAbsentTeacher] = useState("");
  const [subDay, setSubDay] = useState("Monday");
  const [accMonth, setAccMonth] = useState(thisMonth());
  const [payMonth, setPayMonth] = useState(thisMonth());
  const [payYear, setPayYear] = useState(String(new Date().getFullYear()));
  const [payMethod, setPayMethod] = useState("Cash");
  const [expMonth, setExpMonth] = useState(() => today().slice(0, 7));
  const [calMonth, setCalMonth] = useState(() => new Date().toISOString().slice(0, 7));

  if (cfgKey === "students") {
    const students = by("students");
    const fromList = students.filter((x) => x.d.className === promoFrom && x.d.status === "Active");
    return (
      <Panel title="Bulk Promotion & Student Insights" icon={ArrowUpCircle}>
        <div className="flex flex-wrap items-end gap-2 mb-3">
          <label className="text-xs font-bold text-[var(--dim)]">Promote From
            <select aria-label="Promote from class" className={panelInput + " block mt-1"} value={promoFrom} onChange={(e) => setPromoFrom(e.target.value)}>
              {classOptions.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label className="text-xs font-bold text-[var(--dim)]">Promote To
            <select aria-label="Promote to class" className={panelInput + " block mt-1"} value={promoTo} onChange={(e) => setPromoTo(e.target.value)}>
              {classOptions.map((c) => <option key={c}>{c}</option>)}
              <option>Graduated</option>
            </select></label>
          <button type="button" disabled={busy || !fromList.length || promoFrom === promoTo} aria-label="Promote class"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-bold disabled:opacity-50" style={{ background: theme }}
            onClick={async () => {
              setBusy(true);
              try {
                for (const st of fromList) {
                  await api.saveRecord({ id: st.id, module: "students", data: JSON.stringify({
                    ...st.d,
                    className: promoTo === "Graduated" ? st.d.className : promoTo,
                    status: promoTo === "Graduated" ? "Graduated" : st.d.status,
                  }) });
                }
                invalidate(); flash(`${fromList.length} student(s) promoted from ${promoFrom} to ${promoTo}.`);
              } catch { flash("Could not promote students."); } finally { setBusy(false); }
            }}><ArrowUpCircle size={15} />Promote {fromList.length} Students</button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Active: {students.filter((x) => x.d.status === "Active").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Scholarships: {students.filter((x) => num(x.d.scholarship) > 0).length} ({cur} {students.reduce((s2, x) => s2 + num(x.d.scholarship), 0).toLocaleString()}/month)</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Documents pending: {students.filter((x) => x.d.documents && x.d.documents !== "Complete").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Transferred/Withdrawn: {students.filter((x) => x.d.status === "Transferred" || x.d.status === "Withdrawn" || x.d.status === "Left").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">With siblings linked: {students.filter((x) => x.d.siblingName).length}</span>
        </div>
        <p className="text-[11px] text-[var(--dim)] mt-2">Promotion follows the portion switcher: open Boys or Girls to promote that wing only — students always stay in their own portion. Use Profile on any student for fees + attendance + exams timeline. Bulk import/export via the CSV buttons above (CSV includes a Portion column); saved filter views are under the search bar.</p>
      </Panel>
    );
  }

  if (cfgKey === "teachers") {
    const teachers = by("teachers");
    const workload = teachers.map((t) => ({ name: t.d.name ?? "", periods: by("timetable").filter((x) => teacherPeriodMatch(x, t)).length }))
      .sort((a, b) => b.periods - a.periods).slice(0, 6);
    const maxP = Math.max(1, ...workload.map((w) => w.periods));
    return (
      <Panel title="Staff Workload, Leave Balance & Appraisal" icon={Users}>
        {workload.every((w) => w.periods === 0)
          ? <p className="text-sm text-[var(--dim)] mb-2">Add timetable periods to see teacher workload here.</p>
          : workload.map((w) => <MiniBar key={w.name} label={w.name} value={w.periods} max={maxP} suffix=" periods" theme={theme} />)}
        <div className="flex flex-wrap gap-2 text-xs font-bold mt-2">
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">On leave: {teachers.filter((t) => t.d.status === "On Leave").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Low leave balance (≤2): {teachers.filter((t) => t.d.leaveBalance !== "" && num(t.d.leaveBalance) <= 2).length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Excellent appraisal: {teachers.filter((t) => t.d.appraisal === "Excellent").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">No teaching class assigned: {teachers.filter((t) => parseTeaching(t.d).length === 0).length} (results hidden until assigned in Edit Teacher)</span>
          <button type="button" className="px-2.5 py-1.5 rounded-full text-white" style={{ background: theme }} aria-label="Open staff attendance" onClick={() => go("staffAttendance")}>Staff Attendance →</button>
          <button type="button" className="px-2.5 py-1.5 rounded-full text-white" style={{ background: theme }} aria-label="Open leave applications" onClick={() => go("leaves")}>Leave Applications →</button>
        </div>
      </Panel>
    );
  }

  if (cfgKey === "fees") {
    const fees = by("fees");
    const defaulters = fees.filter((f) => f.d.status !== "Paid" && f.d.status !== "Waived" && feeTotal(f.d) - num(f.d.paidAmount) > 0)
      .sort((a, b) => (feeTotal(b.d) - num(b.d.paidAmount)) - (feeTotal(a.d) - num(a.d.paidAmount))).slice(0, 8);
    const reminder = (f: Rec) => (settings.feeReminderTemplate || "")
      .replaceAll("{school}", settings.schoolName || "School")
      .replaceAll("{student}", f.d.studentName || "")
      .replaceAll("{class}", f.d.className || "")
      .replaceAll("{month}", f.d.month || "")
      .replaceAll("{amount}", `${cur} ${(feeTotal(f.d) - num(f.d.paidAmount)).toLocaleString()}`);
    return (
      <Panel title="Defaulter Reminders (copy-ready messages)" icon={Megaphone}>
        {defaulters.length === 0 ? <p className="text-sm text-[var(--dim)]">No pending fees. Excellent!</p> : (
          <div className="grid gap-2">
            {defaulters.map((f) => {
              const student = by("students").find((x) => x.d.name === f.d.studentName);
              return (
                <div key={f.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2 text-sm">
                  <span className="flex-1 min-w-40"><strong>{f.d.studentName}</strong> <span className="text-[var(--dim)]">({f.d.className} • {f.d.month}{student?.d.phone ? ` • ${student.d.phone}` : ""})</span></span>
                  <span className="font-bold text-red-600">{cur} {(feeTotal(f.d) - num(f.d.paidAmount)).toLocaleString()}</span>
                  <button type="button" className={panelBtn} aria-label={`Copy reminder for ${f.d.studentName}`}
                    onClick={async () => {
                      try { await navigator.clipboard.writeText(reminder(f)); flash("Reminder message copied. Paste it in WhatsApp/SMS."); }
                      catch { flash(reminder(f)); }
                    }}><Copy size={14} />Copy Reminder</button>
                  {student && feeWhatsappLink(settings, cur, f, student) ? (
                    <a className={panelBtn} style={{ background: "#128c4a", color: "#fff", borderColor: "#128c4a" }}
                      aria-label={`WhatsApp fee reminder to parent of ${f.d.studentName}`}
                      href={feeWhatsappLink(settings, cur, f, student)} target="_blank" rel="noreferrer">
                      <MessageCircle size={14} />WhatsApp to Parent</a>
                  ) : (
                    <button type="button" className={panelBtn} aria-label={`WhatsApp to parent of ${f.d.studentName} needs parent phone`}
                      onClick={() => flash(`No parent mobile number saved for ${f.d.studentName}. Add Parent Phone in Students first.`)}>
                      <MessageCircle size={14} />WhatsApp to Parent</button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <p className="text-[11px] text-[var(--dim)] mt-2">WhatsApp to Parent opens WhatsApp with the fee message (student, class, month, amount, due date) ready — press Send there. Reminder wording is editable in Settings → Message Templates. Use Part Pay on any challan for installments/partial/advance payments; receipts auto-enter the Accounts ledger.</p>
      </Panel>
    );
  }

  if (cfgKey === "attendance") {
    const att = by("attendance");
    const days: { date: string; pct: number | null }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const list = att.filter((a) => a.d.date === iso);
      days.push({ date: iso, pct: list.length ? Math.round((list.filter((a) => a.d.status === "Present" || a.d.status === "Late").length / list.length) * 100) : null });
    }
    const classRows = classOptions.map((c) => {
      const list = att.filter((a) => a.d.className === c);
      return { c, pct: list.length ? Math.round((list.filter((a) => a.d.status === "Present" || a.d.status === "Late").length / list.length) * 100) : -1, n: list.length };
    }).filter((x) => x.n > 0).sort((a, b) => b.pct - a.pct);
    const chronic = new Map<string, { total: number; absent: number; cls: string }>();
    att.forEach((a) => {
      const v = chronic.get(a.d.studentName ?? "") ?? { total: 0, absent: 0, cls: a.d.className ?? "" };
      v.total += 1; if (a.d.status === "Absent") v.absent += 1;
      chronic.set(a.d.studentName ?? "", v);
    });
    const chronicList = Array.from(chronic.entries()).filter(([, v]) => v.absent >= 3).sort((a, b) => b[1].absent - a[1].absent).slice(0, 6);
    return (
      <Panel title="Attendance Analytics — Last 30 Days" icon={CalendarCheck}>
        <div className="flex flex-wrap gap-1 mb-2" aria-label="Attendance heatmap">
          {days.map((d) => (
            <span key={d.date} title={`${d.date}: ${d.pct === null ? "not marked" : `${d.pct}% present`}`}
              className="w-6 h-6 rounded-md grid place-items-center text-[9px] font-bold text-white"
              style={{ background: d.pct === null ? "var(--surface2)" : d.pct >= 90 ? theme : d.pct >= 75 ? "#d97706" : "#dc2626", color: d.pct === null ? "var(--dim)" : "#fff" }}>
              {d.date.slice(8)}
            </span>
          ))}
        </div>
        <p className="text-[11px] text-[var(--dim)] mb-3">Green ≥90% • Amber 75–89% • Red below 75% • Grey = not marked. Target {settings.attendanceTarget || 90}% (Settings).</p>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <p className="text-sm font-bold mb-1.5">Class comparison</p>
            {classRows.length === 0 ? <p className="text-sm text-[var(--dim)]">No attendance marked yet.</p>
              : classRows.slice(0, 8).map((x) => <MiniBar key={x.c} label={x.c} value={x.pct} max={100} suffix="%" theme={theme} />)}
          </div>
          <div>
            <p className="text-sm font-bold mb-1.5">Chronic absentees (3+ absences)</p>
            {chronicList.length === 0 ? <p className="text-sm text-[var(--dim)]">None. Great discipline!</p>
              : chronicList.map(([name, v]) => (
                <button key={name} type="button" aria-label={`Open attendance of ${name}`} onClick={() => go("attendance", name)}
                  className="flex w-full text-left py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                  <span className="flex-1 font-semibold">{name} <span className="text-[var(--dim)] font-normal">({v.cls})</span></span>
                  <span className="font-bold text-red-600">{v.absent} absent / {v.total}</span>
                </button>
              ))}
          </div>
        </div>
      </Panel>
    );
  }

  if (cfgKey === "exams") {
    const exams = by("exams").filter((e) => e.d.className === examClass && e.d.examType === examType);
    const byStudent = new Map<string, { obt: number; max: number }>();
    exams.forEach((e) => {
      const v = byStudent.get(e.d.studentName ?? "") ?? { obt: 0, max: 0 };
      v.obt += num(e.d.obtained); v.max += num(e.d.totalMarks);
      byStudent.set(e.d.studentName ?? "", v);
    });
    const positions = Array.from(byStudent.entries())
      .map(([name, v]) => ({ name, obt: v.obt, max: v.max, pct: v.max ? Math.round((v.obt / v.max) * 100) : 0 }))
      .sort((a, b) => b.pct - a.pct);
    const cols = Math.max(1, Math.min(10, num(seatCols) || 5));
    const seatStudents = by("students").filter((x) => x.d.className === examClass && x.d.status === "Active")
      .sort((a, b) => num(a.d.roll) - num(b.d.roll));
    const rechecks = by("exams").filter((e) => e.d.recheck === "Requested" || e.d.recheck === "Under Review");
    return (
      <Panel title="Class Positions, Seating Plan & Rechecks" icon={Award}>
        <div className="flex flex-wrap items-end gap-2 mb-3">
          <label className="text-xs font-bold text-[var(--dim)]">Class
            <select aria-label="Positions class" className={panelInput + " block mt-1"} value={examClass} onChange={(e) => setExamClass(e.target.value)}>
              {classOptions.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label className="text-xs font-bold text-[var(--dim)]">Exam
            <select aria-label="Positions exam type" className={panelInput + " block mt-1"} value={examType} onChange={(e) => setExamType(e.target.value)}>
              {["Monthly Test", "First Term", "Mid Term", "Final Term", "Board Exam", "Quiz"].map((t) => <option key={t}>{t}</option>)}
            </select></label>
          <label className="text-xs font-bold text-[var(--dim)]">Seat Columns
            <input aria-label="Seating columns" type="number" className={panelInput + " block mt-1 w-24"} value={seatCols} onChange={(e) => setSeatCols(e.target.value)} /></label>
          <button type="button" className={panelBtn} aria-label="Download seating plan CSV"
            onClick={() => download(`seating-${examClass}-${examType}.csv`, toCsv(seatStudents.map((x, i) => ({
              Seat: String(i + 1), Row: String(Math.floor(i / cols) + 1), Column: String((i % cols) + 1),
              Student: x.d.name ?? "", Class: examClass, Roll: x.d.roll ?? "", Exam: examType,
            }))), "text/csv")}><Download size={14} />Seating CSV</button>
          <span className="text-xs font-bold px-2.5 py-2 rounded-full bg-[var(--surface2)]">Recheck requests pending: {rechecks.length}</span>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <p className="text-sm font-bold mb-1.5">Positions — {examClass} • {examType}</p>
            {positions.length === 0 ? <p className="text-sm text-[var(--dim)]">No results for this class and exam yet.</p>
              : positions.slice(0, 10).map((x, i) => (
                <div key={x.name} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                  <span className="w-8 font-extrabold" style={{ color: i < 3 ? theme : undefined }}>{i + 1}.</span>
                  <span className="flex-1 font-semibold truncate">{x.name}</span>
                  <span className="font-bold">{x.obt}/{x.max} • {x.pct}% • {gradeOf(x.pct)}</span>
                </div>
              ))}
          </div>
          <div>
            <p className="text-sm font-bold mb-1.5">Seating plan ({seatStudents.length} students)</p>
            {seatStudents.length === 0 ? <p className="text-sm text-[var(--dim)]">No active students in {examClass}.</p> : (
              <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
                {seatStudents.map((x, i) => (
                  <div key={x.id} className="rounded-lg bg-[var(--surface2)] px-2 py-1.5 text-center">
                    <div className="text-[10px] font-extrabold" style={{ color: theme }}>Seat {i + 1}</div>
                    <div className="text-[11px] font-semibold truncate">{x.d.name}</div>
                    <div className="text-[10px] text-[var(--dim)]">Roll {x.d.roll}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <p className="text-[11px] text-[var(--dim)] mt-2">Grading scale is editable in Settings (currently: {settings.gradingScale}). Exam schedule, room and invigilation duty can be added as Calendar Events; use Recheck on any result row.</p>
      </Panel>
    );
  }

  if (cfgKey === "timetable") {
    const tt = by("timetable");
    const conflicts = Array.from(new Set(tt.flatMap((r) =>
      timetableConflicts(settings, r.d, tt, r.id))));
    const teachers = by("teachers").filter((t) => t.d.status === "Active");
    const workload = teachers.map((t) => ({ name: t.d.name ?? "", periods: tt.filter((x) => teacherPeriodMatch(x, t)).length })).sort((a, b) => b.periods - a.periods);
    const maxP = Math.max(1, ...workload.map((w) => w.periods));
    const absentPeriods = sortPeriods(tt.filter((x) => x.d.teacher === absentTeacher && x.d.day === subDay));
    const suggestion = (period: string, subject: string) => {
      const busyNames = new Set(tt.filter((x) => x.d.day === subDay && x.d.period === period).map((x) => x.d.teacher));
      const free = teachers.filter((t) => t.d.name !== absentTeacher && !busyNames.has(t.d.name));
      return free.find((t) => t.d.subject === subject)?.d.name ?? free[0]?.d.name ?? "No free teacher";
    };
    return (
      <Panel title="Conflict Detection, Workload & Substitute Planner" icon={Clock}>
        {conflicts.length === 0
          ? <p className="text-sm font-semibold mb-3" style={{ color: theme }}>✓ No teacher, room or class conflicts in the timetable.</p>
          : <div className="grid gap-1.5 mb-3">{conflicts.slice(0, 8).map((c, i) => (
              <p key={i} className="text-sm font-semibold text-red-700 bg-red-50 rounded-xl px-3 py-2">⚠ {c}</p>))}</div>}
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <p className="text-sm font-bold mb-1.5">Workload balance (periods/week)</p>
            {workload.length === 0 ? <p className="text-sm text-[var(--dim)]">No active teachers yet.</p>
              : workload.slice(0, 8).map((w) => <MiniBar key={w.name} label={w.name} value={w.periods} max={maxP} theme={theme} />)}
          </div>
          <div>
            <p className="text-sm font-bold mb-1.5">Substitute planner</p>
            <div className="flex flex-wrap gap-2 mb-2">
              <select aria-label="Absent teacher" className={panelInput} value={absentTeacher} onChange={(e) => setAbsentTeacher(e.target.value)}>
                <option value="">Select absent teacher…</option>
                {teachers.map((t) => <option key={t.id} value={t.d.name}>{t.d.name}</option>)}
              </select>
              <select aria-label="Substitute day" className={panelInput} value={subDay} onChange={(e) => setSubDay(e.target.value)}>
                {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d) => <option key={d}>{d}</option>)}
              </select>
            </div>
            {!absentTeacher ? <p className="text-sm text-[var(--dim)]">Pick a teacher and day to get automatic substitute suggestions (same subject preferred).</p>
              : absentPeriods.length === 0 ? <p className="text-sm text-[var(--dim)]">{absentTeacher} has no periods on {subDay}.</p>
              : absentPeriods.map((x) => (
                <div key={x.id} className="flex flex-wrap gap-2 py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                  <span className="font-bold">P{x.d.period} {x.d.className} {x.d.subject}</span>
                  <span className="flex-1 text-right">Substitute: <strong style={{ color: theme }}>{suggestion(x.d.period ?? "", x.d.subject ?? "")}</strong></span>
                </div>
              ))}
          </div>
        </div>
      </Panel>
    );
  }

  if (cfgKey === "library") {
    const books = by("library");
    const overdue = books.filter((b) => b.d.status === "Issued" && b.d.returnDate && b.d.returnDate < today());
    const categories = Array.from(new Set(books.map((b) => b.d.category || "Other")))
      .map((c) => ({ c, n: books.filter((b) => (b.d.category || "Other") === c).reduce((s2, b) => s2 + num(b.d.copies), 0) }))
      .sort((a, b) => b.n - a.n);
    const maxC = Math.max(1, ...categories.map((x) => x.n));
    return (
      <Panel title="Overdue Fines & Category Analytics" icon={BookOpen}>
        <div className="flex flex-wrap gap-2 text-xs font-bold mb-3">
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Titles: {books.length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Total copies: {books.reduce((s2, b) => s2 + num(b.d.copies), 0)}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Issued: {books.filter((b) => b.d.status === "Issued").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Reserved/waitlist: {books.filter((b) => b.d.reservedBy).length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Lost/Damaged: {books.filter((b) => b.d.status === "Lost" || b.d.condition === "Damaged").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-red-100 text-red-800">Overdue fines: {cur} {overdue.reduce((s2, b) => s2 + daysBetween(b.d.returnDate ?? today(), today()) * num(b.d.finePerDay), 0).toLocaleString()}</span>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <p className="text-sm font-bold mb-1.5">Copies by category</p>
            {categories.length === 0 ? <p className="text-sm text-[var(--dim)]">No books yet.</p>
              : categories.map((x) => <MiniBar key={x.c} label={x.c} value={x.n} max={maxC} theme={theme} />)}
          </div>
          <div>
            <p className="text-sm font-bold mb-1.5">Overdue books</p>
            {overdue.length === 0 ? <p className="text-sm text-[var(--dim)]">No overdue books.</p>
              : overdue.slice(0, 6).map((b) => (
                <div key={b.id} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                  <span className="flex-1 font-semibold truncate">{b.d.bookTitle} <span className="text-[var(--dim)] font-normal">→ {b.d.issuedTo}</span></span>
                  <span className="font-bold text-red-600">{cur} {(daysBetween(b.d.returnDate ?? today(), today()) * num(b.d.finePerDay)).toLocaleString()}</span>
                </div>
              ))}
          </div>
        </div>
        <p className="text-[11px] text-[var(--dim)] mt-2">Every book gets a barcode-style code (BK-1001…) automatically in the Add Book form; search by code above.</p>
      </Panel>
    );
  }

  if (cfgKey === "transport") {
    const routes = by("transport");
    return (
      <Panel title="Capacity, Documents & Maintenance Watch" icon={Bus}>
        {routes.length === 0 ? <p className="text-sm text-[var(--dim)]">No routes yet.</p> : (
          <div className="grid gap-2">
            {routes.map((r) => {
              const cap = num(r.d.capacity); const assigned = num(r.d.assignedStudents);
              const pct = cap ? Math.round((assigned / cap) * 100) : 0;
              const expiries = [["Insurance", r.d.insuranceExpiry], ["Fitness", r.d.fitnessExpiry], ["Permit", r.d.permitExpiry], ["Service", r.d.nextService]]
                .filter(([, d]) => d).map(([label, d]) => `${label}: ${d}`);
              return (
                <div key={r.id} className="rounded-xl bg-[var(--surface2)] px-3 py-2.5">
                  <div className="flex flex-wrap gap-2 text-sm">
                    <strong className="flex-1">{r.d.routeName} <span className="text-[var(--dim)] font-normal">({r.d.vehicleNo} • {r.d.driver})</span></strong>
                    <span className={`font-bold ${assigned > cap && cap ? "text-red-600" : ""}`}>{assigned}/{cap || "—"} seats ({pct}%)</span>
                    <span className="font-bold">{cur} {(assigned * num(r.d.monthlyCharges)).toLocaleString()}/month</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--surface)] overflow-hidden mt-1.5">
                    <div className="h-full" style={{ width: `${Math.min(100, pct)}%`, background: pct > 100 ? "#dc2626" : theme }} />
                  </div>
                  {(r.d.stopTimings || expiries.length > 0 || r.d.fuelLog) && (
                    <p className="text-[11px] text-[var(--dim)] mt-1.5">
                      {r.d.stopTimings ? `Stops: ${r.d.stopTimings}. ` : ""}{expiries.join(" • ")}{r.d.fuelLog ? ` • Fuel: ${r.d.fuelLog}` : ""}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    );
  }

  if (cfgKey === "payroll") {
    /* Salaries: Principal-only until approved. Principal generates
       the month (absent days auto-deducted, Sat/Sun + holidays
       excluded), reviews gross/absent/deduction/net, approves one or
       all and forwards to the Accountant; the Accountant then sees
       only approved salaries, pays them and marks Paid with date +
       method. Salary slips print in the 5 formats. */
    const payroll = by("payroll");
    const year = num(payYear) || new Date().getFullYear();
    const monthSlips = payroll.filter((x) => x.d.month === payMonth && num(x.d.year) === year)
      .sort((a, b) => (a.d.teacherName ?? "").localeCompare(b.d.teacherName ?? ""));
    const pendingApproval = monthSlips.filter((x) => payrollApproval(x.d) !== "Approved" && x.d.status !== "Paid");
    const approvedUnpaid = monthSlips.filter((x) => payrollApproval(x.d) === "Approved" && x.d.status !== "Paid");
    const paidSlips = monthSlips.filter((x) => x.d.status === "Paid");
    const staffList = by("teachers").filter((t) => t.d.status !== "Left");
    const staffAtt = by("staffAttendance");
    const leaveRows = by("leaves");
    const eventRows = by("events");
    const calcFor = (t: Rec) => salaryCalc(t, payMonth, year, staffAtt, leaveRows, settings, eventRows);
    const slipData = (t: Rec) => {
      const c = calcFor(t);
      const tax = num(settings.taxPercent) ? Math.round((c.basic * num(settings.taxPercent)) / 100) : 0;
      const pf = num(settings.providentPercent) ? Math.round((c.basic * num(settings.providentPercent)) / 100) : 0;
      return {
        portion: normalizePortion(t.d.portion) || "boys",
        teacherName: t.d.name ?? "", employeeId: t.d.employeeId ?? "",
        month: payMonth, year: String(year), basic: String(c.basic),
        allowances: "0", bonus: "0", deductions: "0", overtime: "0",
        loanBalance: "0", loanInstallment: "0", tax: String(tax), providentFund: String(pf),
        workingDays: String(c.workingDays), absentDays: String(c.absentDays),
        perDaySalary: String(c.perDaySalary), absentDeduction: String(c.absentDeduction),
        bankAccount: t.d.bankAccount ?? "", approvalStatus: "Pending Principal Approval",
        approvedBy: "", paymentDate: "", method: "Cash", paidBy: "", status: "Pending",
      };
    };
    const approveSlip = async (x: Rec) => {
      await api.saveRecord({ id: x.id, module: "payroll", data: JSON.stringify({
        ...x.d, approvalStatus: "Approved", approvedBy: "Principal", approvedAt: today(),
        updatedBy: role, updatedAt: new Date().toISOString(),
      }) });
    };
    const paySlip = async (x: Rec) => {
      await api.saveRecord({ id: x.id, module: "payroll", data: JSON.stringify({
        ...x.d, status: "Paid", paymentDate: today(), method: payMethod, paidBy: "Accountant",
        loanBalance: String(Math.max(0, num(x.d.loanBalance) - num(x.d.loanInstallment))),
        updatedBy: role, updatedAt: new Date().toISOString(),
      }) });
      await api.bulkInsert({ items: [{ module: "accounts", data: JSON.stringify({
        portion: normalizePortion(x.d.portion) || "shared",
        title: `Salary paid - ${x.d.teacherName} (${x.d.month} ${x.d.year})`,
        type: "Expense", category: "Salaries", amount: String(payrollNet(x.d)),
        date: today(), method: payMethod, paidTo: x.d.teacherName ?? "",
        voucherNo: `SAL-${x.id}`, notes: "Approved by Principal, paid by Accountant", status: "Cleared",
      }) }] });
    };
    const loans = payroll.filter((x) => num(x.d.loanBalance) > 0);
    return (
      <Panel title={role === "Principal"
        ? "Salaries — Principal Approval (only you see this until you approve)"
        : "Salaries — Approved by Principal, Ready to Pay"} icon={Banknote}>
        <p className="text-sm text-[var(--dim)] mb-3">
          {role === "Principal"
            ? "Generate the month, check each salary (gross, absent days, deduction, net payable), then Approve & Send to Accountant. Absent deduction is automatic: absent working days × (monthly salary ÷ working days in month). Saturday, Sunday and holidays never deduct."
            : "Only salaries approved and forwarded by the Principal appear here. Pay each salary, choose the method, and it is marked Paid with today's date and entered in Accounts."}
        </p>
        <div className="flex flex-wrap items-end gap-2 mb-3">
          <label className="text-xs font-bold text-[var(--dim)]">Salary Month
            <select aria-label="Salary month" className={panelInput + " block mt-1"} value={payMonth} onChange={(e) => setPayMonth(e.target.value)}>
              {MONTHS.map((m) => <option key={m}>{m}</option>)}
            </select></label>
          <label className="text-xs font-bold text-[var(--dim)]">Year
            <input aria-label="Salary year" type="number" className={panelInput + " block mt-1 w-24"} value={payYear} onChange={(e) => setPayYear(e.target.value)} /></label>
          {role === "Principal" && (<>
            <button type="button" disabled={busy} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
              style={{ background: theme }} aria-label="Generate salaries for month"
              onClick={async () => {
                const existing = new Set(monthSlips.map((x) => (x.d.teacherName ?? "").trim().toLowerCase()));
                const fresh = staffList.filter((t) => !existing.has((t.d.name ?? "").trim().toLowerCase()));
                if (!staffList.length) { flash("No teachers/staff yet. Add staff with monthly salary in Teachers first."); return; }
                if (!fresh.length) { flash(`Salaries for ${payMonth} ${year} are already generated for all ${staffList.length} staff.`); return; }
                setBusy(true);
                try {
                  await api.bulkInsert({ items: fresh.map((t) => ({ module: "payroll", data: JSON.stringify(slipData(t)) })) });
                  invalidate();
                  flash(`${fresh.length} salary slip(s) generated for ${payMonth} ${year} with automatic absent deduction. Review and approve below.`);
                } catch { flash("Could not generate salaries."); } finally { setBusy(false); }
              }}><Plus size={15} />Generate Salaries — {payMonth}</button>
            <button type="button" disabled={busy || !pendingApproval.length} className={panelBtn} aria-label="Recalculate absent deductions"
              onClick={async () => {
                setBusy(true);
                try {
                  for (const x of pendingApproval) {
                    const t = staffList.find((r) => (r.d.name ?? "").trim() === (x.d.teacherName ?? "").trim());
                    if (!t) continue;
                    const c = calcFor(t);
                    await api.saveRecord({ id: x.id, module: "payroll", data: JSON.stringify({
                      ...x.d, workingDays: String(c.workingDays), absentDays: String(c.absentDays),
                      perDaySalary: String(c.perDaySalary), absentDeduction: String(c.absentDeduction),
                      updatedBy: role, updatedAt: new Date().toISOString(),
                    }) });
                  }
                  invalidate(); flash("Absent deductions recalculated from staff attendance.");
                } catch { flash("Could not recalculate deductions."); } finally { setBusy(false); }
              }}><RefreshCw size={14} />Recalculate Absent Deductions</button>
            <button type="button" disabled={busy || !pendingApproval.length}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-50"
              aria-label="Approve all salaries and send to accountant"
              onClick={async () => {
                setBusy(true);
                try {
                  for (const x of pendingApproval) await approveSlip(x);
                  invalidate();
                  flash(`${pendingApproval.length} salary slip(s) approved and sent to the Accountant to pay.`);
                } catch { flash("Could not approve salaries."); } finally { setBusy(false); }
              }}><CheckCircle2 size={15} />Approve All & Send to Accountant ({pendingApproval.length})</button>
          </>)}
          {role === "Accountant" && (
            <label className="text-xs font-bold text-[var(--dim)]">Payment Method
              <select aria-label="Salary payment method" className={panelInput + " block mt-1"} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                {["Cash", "Bank", "Online", "Cheque"].map((m) => <option key={m}>{m}</option>)}
              </select></label>
          )}
          <button type="button" className={panelBtn} aria-label="Download bank transfer sheet"
            onClick={() => download(`bank-transfer-${payMonth}-${year}.csv`, toCsv(approvedUnpaid.map((x) => ({
              Employee: x.d.teacherName ?? "", "Employee ID": x.d.employeeId ?? "", "Bank Account": x.d.bankAccount ?? "",
              Month: `${x.d.month} ${x.d.year}`, "Net Amount": String(payrollNet(x.d)),
            }))), "text/csv")}><Download size={14} />Bank Transfer Sheet (Approved)</button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold mb-3">
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Slips: {monthSlips.length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-amber-100 text-amber-900">Waiting Principal approval: {pendingApproval.length} • {cur} {pendingApproval.reduce((s2, x) => s2 + payrollNet(x.d), 0).toLocaleString()}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-sky-100 text-sky-900">Approved, to pay: {approvedUnpaid.length} • {cur} {approvedUnpaid.reduce((s2, x) => s2 + payrollNet(x.d), 0).toLocaleString()}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-emerald-100 text-emerald-900">Paid: {paidSlips.length} • {cur} {paidSlips.reduce((s2, x) => s2 + payrollNet(x.d), 0).toLocaleString()}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Active loans: {loans.length} • balance {cur} {loans.reduce((s2, x) => s2 + num(x.d.loanBalance), 0).toLocaleString()}</span>
        </div>
        {monthSlips.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            {role === "Principal"
              ? `No salary slips for ${payMonth} ${year} yet — press Generate Salaries. Each staff member's monthly salary comes from Teachers, and absent days deduct automatically.`
              : `No approved salaries for ${payMonth} ${year} yet. Salaries appear here after the Principal approves and forwards them.`}
          </p>
        ) : (
          <div className="grid gap-2">
            {monthSlips.map((x) => {
              const approval = payrollApproval(x.d);
              const gross = num(x.d.basic) + num(x.d.allowances) + num(x.d.bonus) + num(x.d.overtime);
              return (
                <div key={x.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display font-extrabold flex-1 min-w-40">{x.d.teacherName}
                      <span className="block text-xs font-bold text-[var(--dim)]">
                        {x.d.employeeId || "No ID"} • {portionDisplayName(settings, x.d.portion)} • {x.d.month} {x.d.year}
                      </span>
                    </p>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white ${approval === "Approved" ? "bg-emerald-600" : approval === "Rejected" ? "bg-red-600" : "bg-amber-500"}`}>
                      {approval === "Approved" ? "Approved — with Accountant" : approval}
                    </span>
                    <StatusPill value={x.d.status || "Pending"} />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-3 gap-y-1 mt-2 text-sm">
                    <span className="text-[var(--dim)]">Gross Salary</span><strong className="text-right sm:text-left">{cur} {gross.toLocaleString()}</strong>
                    <span className="text-[var(--dim)]">Absent Days</span>
                    <strong className={`text-right sm:text-left ${num(x.d.absentDays) ? "text-red-600" : ""}`}>
                      {x.d.absentDays || "0"} of {x.d.workingDays || "—"} working days
                    </strong>
                    <span className="text-[var(--dim)]">Absent Deduction</span>
                    <strong className="text-right sm:text-left text-red-600">− {cur} {num(x.d.absentDeduction).toLocaleString()}
                      {num(x.d.perDaySalary) ? <span className="block text-[11px] font-bold text-[var(--dim)]">per day {cur} {num(x.d.perDaySalary).toLocaleString()}</span> : null}
                    </strong>
                    <span className="text-[var(--dim)]">Other Deductions</span>
                    <strong className="text-right sm:text-left">− {cur} {(num(x.d.deductions) + num(x.d.loanInstallment) + num(x.d.tax) + num(x.d.providentFund)).toLocaleString()}</strong>
                    <span className="text-[var(--dim)]">Net Payable</span>
                    <strong className="text-right sm:text-left" style={{ color: theme }}>{cur} {payrollNet(x.d).toLocaleString()}</strong>
                  </div>
                  {(x.d.approvedBy || x.d.paymentDate) && (
                    <p className="text-[11px] font-bold text-[var(--dim)] mt-1.5">
                      {x.d.approvedBy ? `Approved by ${x.d.approvedBy}${x.d.approvedAt ? ` on ${x.d.approvedAt}` : ""}` : ""}
                      {x.d.paymentDate ? ` • Paid ${x.d.paymentDate} via ${x.d.method || "Cash"}${x.d.paidBy ? ` by ${x.d.paidBy}` : ""}` : ""}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    <button type="button" className={panelBtn} aria-label={`Print salary slip of ${x.d.teacherName}`}
                      onClick={() => onPrint(x)}><Printer size={14} />Salary Slip Print</button>
                    {role === "Principal" && approval !== "Approved" && x.d.status !== "Paid" && (<>
                      <button type="button" disabled={busy} aria-label={`Approve salary of ${x.d.teacherName}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-50"
                        onClick={async () => {
                          setBusy(true);
                          try { await approveSlip(x); invalidate(); flash(`Salary approved for ${x.d.teacherName} — now visible to the Accountant to pay.`); }
                          catch { flash("Could not approve salary."); } finally { setBusy(false); }
                        }}><CheckCircle2 size={14} />Approve & Send to Accountant</button>
                      {approval !== "Rejected" && (
                        <button type="button" disabled={busy} className={panelBtn + " text-red-600"} aria-label={`Reject salary of ${x.d.teacherName}`}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await api.saveRecord({ id: x.id, module: "payroll", data: JSON.stringify({
                                ...x.d, approvalStatus: "Rejected", approvedBy: "Principal", approvedAt: today(),
                                updatedBy: role, updatedAt: new Date().toISOString(),
                              }) });
                              invalidate(); flash(`Salary of ${x.d.teacherName} rejected — it will not go to the Accountant.`);
                            } catch { flash("Could not reject salary."); } finally { setBusy(false); }
                          }}><X size={14} />Reject</button>
                      )}
                    </>)}
                    {role === "Accountant" && approval === "Approved" && x.d.status !== "Paid" && (
                      <button type="button" disabled={busy} aria-label={`Pay salary to ${x.d.teacherName}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-50"
                        onClick={async () => {
                          setBusy(true);
                          try { await paySlip(x); invalidate(); flash(`Salary paid to ${x.d.teacherName}: ${cur} ${payrollNet(x.d).toLocaleString()} via ${payMethod} on ${today()}.`); }
                          catch { flash("Could not pay salary."); } finally { setBusy(false); }
                        }}><Banknote size={14} />Pay {cur} {payrollNet(x.d).toLocaleString()}</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-[11px] text-[var(--dim)] mt-3">
          Example: salary {cur} 16,000, 22 working days, 2 absent days → per day {cur} 727, deduction {cur} 1,455, net {cur} 14,545.
          Allowance/deduction heads, tax % and provident fund % are in Settings → Payroll Rules.
        </p>
      </Panel>
    );
  }

  if (cfgKey === "expenses") {
    /* Expenses portion run by the Accountant: every school expense is
       noted here; month-end report gives category totals + grand
       total (plus salaries paid from Accounts), printable/exportable.
       Principal/Vice Principal view the report. */
    const all = by("expenses").filter((x) => x.d.status !== "Cancelled");
    const monthRows = all.filter((x) => (x.d.date ?? "").startsWith(expMonth))
      .sort((a, b) => (a.d.date ?? "").localeCompare(b.d.date ?? ""));
    const catTotals = Array.from(new Set(monthRows.map((x) => x.d.category || "Other")))
      .map((c) => ({
        c, n: monthRows.filter((x) => (x.d.category || "Other") === c).length,
        total: monthRows.filter((x) => (x.d.category || "Other") === c)
          .reduce((s2, x) => s2 + num(x.d.amount), 0),
      })).sort((a, b) => b.total - a.total);
    const grand = monthRows.reduce((s2, x) => s2 + num(x.d.amount), 0);
    const salariesPaid = by("accounts")
      .filter((a) => a.d.type === "Expense" && a.d.category === "Salaries"
        && (a.d.date ?? "").startsWith(expMonth) && a.d.status !== "Cancelled")
      .reduce((s2, a) => s2 + num(a.d.amount), 0);
    const maxCat = Math.max(1, ...catTotals.map((x) => x.total));
    const reportRows = monthRows.map((x) => ({
      Date: x.d.date ?? "", Expense: x.d.title ?? "", Category: x.d.category ?? "",
      "Paid To": x.d.paidTo ?? "", Method: x.d.method ?? "",
      "Receipt No": x.d.receiptNo ?? "", Portion: portionDisplayName(settings, x.d.portion),
      Amount: String(num(x.d.amount)), Status: x.d.status ?? "", Note: x.d.notes ?? "",
    }));
    return (
      <Panel title="Expenses — Month-End Report (Accountant)" icon={Receipt}>
        <p className="text-sm text-[var(--dim)] mb-3">
          {role === "Accountant" || role === "Admin"
            ? "Note every school expense below (Add Expense). At month end this report gives category totals and the grand total for the Principal."
            : "Month-end expenses report from the Accountant — category totals and grand total."}
        </p>
        <div className="flex flex-wrap items-end gap-2 mb-3">
          <label className="text-xs font-bold text-[var(--dim)]">Report Month
            <input aria-label="Expenses report month" type="month" className={panelInput + " block mt-1"}
              value={expMonth} onChange={(e) => setExpMonth(e.target.value || today().slice(0, 7))} /></label>
          <button type="button" className={panelBtn} aria-label="Export expenses report CSV"
            onClick={() => download(`expenses-${expMonth}.csv`, toCsv([
              ...reportRows,
              ...catTotals.map((x) => ({ Date: "", Expense: `Category Total - ${x.c}`, Category: x.c, "Paid To": "", Method: "", "Receipt No": "", Portion: "", Amount: String(x.total), Status: "", Note: `${x.n} expense(s)` })),
              { Date: "", Expense: "GRAND TOTAL (Expenses)", Category: "", "Paid To": "", Method: "", "Receipt No": "", Portion: "", Amount: String(grand), Status: "", Note: "" },
              { Date: "", Expense: "Salaries Paid (Accounts)", Category: "Salaries", "Paid To": "", Method: "", "Receipt No": "", Portion: "", Amount: String(salariesPaid), Status: "", Note: "" },
              { Date: "", Expense: "TOTAL OUTFLOW (Expenses + Salaries)", Category: "", "Paid To": "", Method: "", "Receipt No": "", Portion: "", Amount: String(grand + salariesPaid), Status: "", Note: "" },
            ]), "text/csv")}><Download size={14} />Export Report CSV</button>
          <button type="button" className={panelBtn} aria-label="Print expenses report"
            onClick={() => {
              const logo = logoFor(settings, "");
              const rowsHtml = reportRows.map((r) =>
                `<tr>${Object.values(r).map((v) => `<td style="padding:7px;border-bottom:1px solid #e5e7eb">${escapeHtml(v)}</td>`).join("")}</tr>`).join("");
              const catsHtml = catTotals.map((x) =>
                `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dotted #ccc"><span>${escapeHtml(x.c)} (${x.n})</span><strong>${cur} ${x.total.toLocaleString()}</strong></div>`).join("");
              const html = docPrintHtml(settings, "report", `Expenses Report ${expMonth}`, `
                <div style="text-align:center;margin-bottom:14px">${logo ? `<img src="${logo}" alt="School logo" style="width:68px;height:68px;object-fit:contain" />` : ""}
                <h1 style="margin:4px 0">${escapeHtml(settings.schoolName || "School")}</h1>
                <h2 style="margin:2px 0">Expenses Report — ${expMonth}</h2><p>Generated ${today()}</p></div>
                <table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr>${["Date", "Expense", "Category", "Paid To", "Method", "Receipt No", "Portion", "Amount", "Status", "Note"].map((h) => `<th style="text-align:left;padding:7px;background:${escapeHtml(theme)};color:#fff">${h}</th>`).join("")}</tr></thead>
                <tbody>${rowsHtml || `<tr><td style="padding:7px">No expenses this month.</td></tr>`}</tbody></table>
                <h3>Category Totals</h3>${catsHtml}
                <div style="display:flex;justify-content:space-between;padding:8px 0;font-weight:800"><span>Grand Total (Expenses)</span><span>${cur} ${grand.toLocaleString()}</span></div>
                <div style="display:flex;justify-content:space-between;padding:5px 0"><span>Salaries Paid (Accounts)</span><strong>${cur} ${salariesPaid.toLocaleString()}</strong></div>
                <div style="display:flex;justify-content:space-between;padding:8px 0;font-weight:800;font-size:17px"><span>Total Outflow</span><span>${cur} ${(grand + salariesPaid).toLocaleString()}</span></div>
                `);
              if (!openPrintDialog(html)) download(`expenses-report-${expMonth}.html`, html, "text/html");
            }}><Printer size={14} />Print Report</button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
          {[[`Expenses (${monthRows.length})`, `${cur} ${grand.toLocaleString()}`],
            ["Salaries Paid", `${cur} ${salariesPaid.toLocaleString()}`],
            ["Total Outflow", `${cur} ${(grand + salariesPaid).toLocaleString()}`],
            ["Pending Expenses", `${cur} ${monthRows.filter((x) => x.d.status === "Pending").reduce((s2, x) => s2 + num(x.d.amount), 0).toLocaleString()}`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-[var(--surface2)] p-3 text-center">
              <p className="font-display font-extrabold">{value}</p>
              <p className="text-[11px] font-bold text-[var(--dim)]">{label} • {expMonth}</p>
            </div>
          ))}
        </div>
        <p className="text-sm font-bold mb-1.5">Category totals — {expMonth}</p>
        {catTotals.length === 0
          ? <p className="text-sm text-[var(--dim)]">No expenses recorded for {expMonth} yet.{role === "Accountant" ? " Press Add Expense below to note the first one." : ""}</p>
          : catTotals.map((x) => (
            <MiniBar key={x.c} label={`${x.c} (${x.n})`} value={x.total} max={maxCat} theme={theme} />
          ))}
      </Panel>
    );
  }

  if (cfgKey === "accounts") {
    const acc = by("accounts").filter((a) => a.d.status !== "Cancelled");
    const monthOf = (a: Rec) => MONTHS[new Date(`${a.d.date || today()}T00:00:00`).getMonth()] ?? "";
    const monthRows = acc.filter((a) => monthOf(a) === accMonth);
    const income = monthRows.filter((a) => a.d.type === "Income").reduce((s2, a) => s2 + num(a.d.amount), 0);
    const expense = monthRows.filter((a) => a.d.type === "Expense").reduce((s2, a) => s2 + num(a.d.amount), 0);
    const budget = num(settings.monthlyBudget);
    const petty = acc.filter((a) => a.d.category === "Petty Cash").reduce((s2, a) => s2 + (a.d.type === "Income" ? num(a.d.amount) : -num(a.d.amount)), 0);
    const catRows = Array.from(new Set(monthRows.filter((a) => a.d.type === "Expense").map((a) => a.d.category || "Other")))
      .map((c) => ({ c, total: monthRows.filter((a) => a.d.type === "Expense" && (a.d.category || "Other") === c).reduce((s2, a) => s2 + num(a.d.amount), 0) }))
      .sort((a, b) => b.total - a.total);
    const maxCat = Math.max(1, ...catRows.map((x) => x.total));
    return (
      <Panel title="Monthly Closing, Budget vs Actual & Petty Cash" icon={Landmark}>
        <div className="flex flex-wrap items-end gap-2 mb-3">
          <label className="text-xs font-bold text-[var(--dim)]">Closing Month
            <select aria-label="Accounts month" className={panelInput + " block mt-1"} value={accMonth} onChange={(e) => setAccMonth(e.target.value)}>
              {MONTHS.map((m) => <option key={m}>{m}</option>)}
            </select></label>
          <button type="button" className={panelBtn} aria-label="Download monthly closing summary"
            onClick={() => download(`closing-${accMonth}.csv`, toCsv([
              { Item: "Total Income", Amount: String(income) }, { Item: "Total Expense", Amount: String(expense) },
              { Item: "Net Balance", Amount: String(income - expense) }, { Item: "Monthly Budget", Amount: String(budget) },
              { Item: "Budget Used %", Amount: budget ? String(Math.round((expense / budget) * 100)) : "0" },
              ...catRows.map((x) => ({ Item: `Expense - ${x.c}`, Amount: String(x.total) })),
            ]), "text/csv")}><Download size={14} />Closing Summary CSV</button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
          {[["Income", `${cur} ${income.toLocaleString()}`], ["Expense", `${cur} ${expense.toLocaleString()}`],
            ["Net", `${cur} ${(income - expense).toLocaleString()}`], ["Petty Cash Balance", `${cur} ${petty.toLocaleString()}`]].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-[var(--surface2)] p-3 text-center">
              <p className="font-display font-extrabold">{value}</p>
              <p className="text-[11px] font-bold text-[var(--dim)]">{label} • {accMonth}</p>
            </div>
          ))}
        </div>
        <MiniBar label={`Budget used (${cur} ${budget.toLocaleString()})`} value={expense} max={Math.max(1, budget)} theme={expense > budget && budget ? "#dc2626" : theme} />
        <p className="text-sm font-bold mt-3 mb-1.5">Expenses by category — {accMonth}</p>
        {catRows.length === 0 ? <p className="text-sm text-[var(--dim)]">No expenses recorded for {accMonth}.</p>
          : catRows.map((x) => <MiniBar key={x.c} label={x.c} value={x.total} max={maxCat} theme={theme} />)}
        <p className="text-[11px] text-[var(--dim)] mt-2">Fee receipts from Part Pay / Collect enter this ledger automatically. Budget and petty cash limit live in Settings.</p>
      </Panel>
    );
  }

  if (cfgKey === "events") {
    const events = by("events");
    const [y = 2026, m = 1] = calMonth.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const daysInMonth = new Date(y, m, 0).getDate();
    const startBlank = (first.getDay() + 6) % 7;
    const cells: (number | null)[] = [...Array.from({ length: startBlank }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
    const iso = (day: number) => `${calMonth}-${String(day).padStart(2, "0")}`;
    const upcoming = events.filter((e) => (e.d.date ?? "") >= today() && e.d.status !== "Cancelled").sort((a, b) => (a.d.date ?? "").localeCompare(b.d.date ?? "")).slice(0, 6);
    const holidays = (settings.holidays || "").split(",").map((x) => x.trim()).filter(Boolean);
    return (
      <Panel title="School Calendar" icon={CalendarDays}>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <input aria-label="Calendar month" type="month" className={panelInput} value={calMonth} onChange={(e) => setCalMonth(e.target.value)} />
          <span className="text-xs font-bold px-2.5 py-2 rounded-full bg-[var(--surface2)]">{events.filter((e) => (e.d.date ?? "").startsWith(calMonth)).length} event(s) this month</span>
          {holidays.length > 0 && <span className="text-xs text-[var(--dim)]">Holidays (Settings): {holidays.join(" • ")}</span>}
        </div>
        <div className="grid grid-cols-7 gap-1 mb-1 text-center text-[11px] font-extrabold text-[var(--dim)]">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1 mb-3">
          {cells.map((day, i) => {
            if (day === null) return <span key={i} />;
            const dayEvents = events.filter((e) => e.d.date === iso(day));
            const isToday = iso(day) === today();
            return (
              <div key={i} className={`min-h-14 rounded-xl p-1.5 ${isToday ? "text-white" : "bg-[var(--surface2)]"}`} style={isToday ? { background: theme } : undefined}>
                <div className="text-xs font-extrabold">{day}</div>
                {dayEvents.slice(0, 2).map((e) => (
                  <button key={e.id} type="button" aria-label={`Open event ${e.d.title}`} onClick={() => go("events", e.d.title)}
                    className={`block w-full text-left text-[10px] font-bold truncate rounded px-1 py-0.5 mt-0.5 ${isToday ? "bg-white/25" : "text-white"}`}
                    style={isToday ? undefined : { background: theme }}>{e.d.title}</button>
                ))}
                {dayEvents.length > 2 && <div className="text-[10px] font-bold mt-0.5">+{dayEvents.length - 2} more</div>}
              </div>
            );
          })}
        </div>
        <p className="text-sm font-bold mb-1.5">Upcoming events</p>
        {upcoming.length === 0 ? <p className="text-sm text-[var(--dim)]">No upcoming events. Add exams, holidays, meetings and functions below.</p>
          : upcoming.map((e) => (
            <div key={e.id} className="flex flex-wrap gap-2 py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
              <span className="font-bold w-28">{e.d.date}</span>
              <span className="flex-1 font-semibold">{e.d.title}</span>
              <span className="text-[var(--dim)]">{e.d.eventType}{e.d.venue ? ` • ${e.d.venue}` : ""}</span>
            </div>
          ))}
      </Panel>
    );
  }

  if (cfgKey === "notices") {
    const notices = by("notices").filter((n) => n.d.status === "Published" && (!n.d.expiryDate || n.d.expiryDate >= today()))
      .sort((a, b) => (b.d.date ?? "").localeCompare(a.d.date ?? ""));
    return (
      <Panel title="Live Notice Board" icon={Megaphone}>
        {notices.length === 0 ? <p className="text-sm text-[var(--dim)]">No published notices right now.</p> : (
          <div className="grid sm:grid-cols-2 gap-2">
            {notices.map((n) => (
              <div key={n.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5">
                <div className="flex items-center gap-2 mb-1">
                  <strong className="flex-1 text-sm">{n.d.title}</strong>
                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full text-white ${n.d.priority === "Urgent" ? "bg-red-600" : n.d.priority === "Important" ? "bg-amber-500" : ""}`}
                    style={n.d.priority === "Normal" || !n.d.priority ? { background: theme } : undefined}>{n.d.priority || "Normal"}</span>
                </div>
                <p className="text-sm">{n.d.message}</p>
                <p className="text-[11px] text-[var(--dim)] mt-1.5">For {n.d.audience} • {n.d.date}{n.d.expiryDate ? ` • valid till ${n.d.expiryDate}` : ""}</p>
                <button type="button" className={panelBtn + " mt-2"} aria-label={`Copy notice ${n.d.title}`}
                  onClick={async () => {
                    const text = (settings.noticeTemplate || "{message}").replaceAll("{message}", `${n.d.title}: ${n.d.message}`).replaceAll("{school}", settings.schoolName || "");
                    try { await navigator.clipboard.writeText(text); flash("Notice copied for sharing."); } catch { flash(text); }
                  }}><Copy size={13} />Copy Notice</button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    );
  }

  if (cfgKey === "leaves") {
    const leaves = by("leaves");
    const pending = leaves.filter((l) => l.d.status === "Pending");
    const approvedDays = (name: string) => leaves.filter((l) => l.d.applicantName === name && l.d.status === "Approved")
      .reduce((s2, l) => s2 + (l.d.fromDate && l.d.toDate ? Math.max(1, daysBetween(l.d.fromDate, l.d.toDate) + 1) : 1), 0);
    const staff = by("teachers").filter((t) => t.d.status === "Active").slice(0, 8);
    return (
      <Panel title="Approval Queue & Leave Balances" icon={ClipboardList}>
        <p className="text-sm mb-2">
          <strong>{pending.length}</strong> application(s) waiting for approval
          {settings.approvalWorkflow === "off" ? " (approval workflow is OFF in Settings — statuses can be set directly)" : " — use Approve / Reject on each row below"}.
        </p>
        {staff.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-x-5">
            {staff.map((t) => {
              const used = approvedDays(t.d.name ?? "");
              const balance = num(t.d.leaveBalance);
              return (
                <div key={t.id} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                  <span className="flex-1 font-semibold truncate">{t.d.name}</span>
                  <span>Used {used} • Balance <strong style={{ color: balance - used <= 2 ? "#dc2626" : theme }}>{balance - used} days</strong></span>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    );
  }

  if (cfgKey === "staffAttendance") {
    const list = by("staffAttendance");
    const todayList = list.filter((a) => a.d.date === today());
    const perStaff = Array.from(new Set(list.map((a) => a.d.teacherName ?? ""))).map((name) => {
      const rows = list.filter((a) => a.d.teacherName === name);
      return { name, pct: rows.length ? Math.round((rows.filter((a) => a.d.status === "Present" || a.d.status === "Late" || a.d.status === "Half Day").length / rows.length) * 100) : 0 };
    }).sort((a, b) => b.pct - a.pct).slice(0, 8);
    return (
      <Panel title="Staff Attendance Summary" icon={UserRound}>
        <div className="flex flex-wrap gap-2 text-xs font-bold mb-3">
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Today marked: {todayList.length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Present today: {todayList.filter((a) => a.d.status === "Present" || a.d.status === "Late").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Absent today: {todayList.filter((a) => a.d.status === "Absent").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Late today: {todayList.filter((a) => a.d.status === "Late").length}</span>
        </div>
        {perStaff.length === 0 ? <p className="text-sm text-[var(--dim)]">No staff attendance marked yet. Add records below — Employee ID auto-fills from the teacher name.</p>
          : perStaff.map((x) => <MiniBar key={x.name} label={x.name} value={x.pct} max={100} suffix="%" theme={theme} />)}
      </Panel>
    );
  }

  if (cfgKey === "homework") {
    const hw = by("homework");
    const overdue = hw.filter((h) => h.d.dueDate && h.d.dueDate < today() && h.d.status !== "Completed");
    const dueSoon = hw.filter((h) => h.d.dueDate && h.d.dueDate >= today() && daysBetween(today(), h.d.dueDate) <= 2 && h.d.status !== "Completed");
    return (
      <Panel title="Homework Tracker" icon={BookMarked}>
        <div className="flex flex-wrap gap-2 text-xs font-bold mb-2">
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Assigned: {hw.filter((h) => h.d.status === "Assigned").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Checking: {hw.filter((h) => h.d.status === "Checking").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Completed: {hw.filter((h) => h.d.status === "Completed").length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-amber-100 text-amber-800">Due in 2 days: {dueSoon.length}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-red-100 text-red-800">Overdue: {overdue.length}</span>
        </div>
        {[...overdue, ...dueSoon].slice(0, 6).map((h) => (
          <div key={h.id} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
            <span className="flex-1 font-semibold truncate">{h.d.title} <span className="text-[var(--dim)] font-normal">({h.d.className} • {h.d.subject})</span></span>
            <span className={`font-bold ${h.d.dueDate && h.d.dueDate < today() ? "text-red-600" : ""}`}>Due {h.d.dueDate}</span>
          </div>
        ))}
      </Panel>
    );
  }

  if (cfgKey === "inquiries") {
    const inq = by("inquiries");
    const funnel = ["New", "Contacted", "Visit Scheduled", "Admitted", "Not Interested"]
      .map((st) => ({ st, n: inq.filter((x) => x.d.status === st).length }));
    const maxF = Math.max(1, ...funnel.map((x) => x.n));
    const due = inq.filter((x) => x.d.followUpDate && x.d.followUpDate <= today() && x.d.status !== "Admitted" && x.d.status !== "Not Interested");
    return (
      <Panel title="Admission Funnel & Follow-ups" icon={UserPlus}>
        <div className="grid md:grid-cols-2 gap-4">
          <div>{funnel.map((x) => <MiniBar key={x.st} label={x.st} value={x.n} max={maxF} theme={theme} />)}</div>
          <div>
            <p className="text-sm font-bold mb-1.5">Follow-ups due ({due.length})</p>
            {due.length === 0 ? <p className="text-sm text-[var(--dim)]">No follow-ups due today.</p>
              : due.slice(0, 6).map((x) => (
                <div key={x.id} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                  <span className="flex-1 font-semibold truncate">{x.d.studentName} <span className="text-[var(--dim)] font-normal">({x.d.className})</span></span>
                  <span className="font-bold">{x.d.phone}</span>
                </div>
              ))}
          </div>
        </div>
      </Panel>
    );
  }

  return null;
}

/* ---------- Fees name list (Admin/Principal/office + teacher) ----------
   Clicking Fees shows the student NAMES first, name-wise (A–Z) with
   serial numbers — the same way Attendance opens on its name list.
   Clicking a name opens that student's fee details underneath:
   total, paid, pending/balance, concession, late fine, due date,
   status and challan print. Callers pass already-scoped students and
   fees, so a teacher only ever sees their in-charge class names. */
function FeeNameListPanel(props: {
  settings: Record<string, string>; cur: string; fees: Rec[]; students: Rec[];
  title: string; subtitle: string; canManage: boolean; busy: boolean;
  flash: (m: string) => void;
  onPrint: (rec: Rec) => void; onPay: (rec: Rec) => void;
  onCollect: (rec: Rec) => void; onEdit: (rec: Rec) => void;
  onAdd: (student: Rec) => void;
}) {
  const { settings, cur } = props;
  const roster = props.students
    .filter((s) => s.d.status !== "Left" && s.d.status !== "Graduated")
    .sort(compareStudentNames);
  const monthsPresent = MONTHS.filter((m) => props.fees.some((f) => f.d.month === m));
  const [month, setMonth] = useState(monthsPresent.includes(thisMonth()) ? thisMonth() : "All");
  const [classFilter, setClassFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const classesPresent = CLASSES.filter((c) => roster.some((s) => s.d.className === c));
  const feesOf = (s: Rec) => props.fees.filter((f) =>
    (f.d.studentName ?? "").trim().toLowerCase() === (s.d.name ?? "").trim().toLowerCase()
    && normalizePortion(f.d.portion) === normalizePortion(s.d.portion)
    && (month === "All" || f.d.month === month));
  const summaryOf = (s: Rec) => {
    const list = feesOf(s);
    const total = list.reduce((sum, f) => sum + feeTotal(f.d), 0);
    const paid = list.reduce((sum, f) => sum + num(f.d.paidAmount), 0);
    const pending = list.reduce((sum, f) => sum + Math.max(0, feeTotal(f.d) - num(f.d.paidAmount)), 0);
    const status = !list.length ? "No Challan"
      : list.every((f) => f.d.status === "Waived") ? "Waived"
      : pending <= 0 ? "Paid"
      : list.some((f) => feeStatusOf(f.d) === "Overdue") ? "Overdue"
      : paid > 0 ? "Partial" : "Pending";
    return { list, total, paid, pending, status };
  };
  const rows = roster.filter((s) => {
    if (classFilter !== "All" && s.d.className !== classFilter) return false;
    if (query.trim() && !`${s.d.name ?? ""} ${s.d.roll ?? ""} ${s.d.className ?? ""}`
      .toLowerCase().includes(query.trim().toLowerCase())) return false;
    if (statusFilter !== "All" && summaryOf(s).status !== statusFilter) return false;
    return true;
  });
  const collected = rows.reduce((sum, s) => sum + summaryOf(s).paid, 0);
  const pendingTotal = rows.reduce((sum, s) => sum + summaryOf(s).pending, 0);
  const reminder = (f: Rec) => (settings.feeReminderTemplate || "")
    .replaceAll("{school}", settings.schoolName || "School")
    .replaceAll("{student}", f.d.studentName || "")
    .replaceAll("{class}", f.d.className || "")
    .replaceAll("{month}", f.d.month || "")
    .replaceAll("{amount}", `${cur} ${(feeTotal(f.d) - num(f.d.paidAmount)).toLocaleString()}`);
  const inputCls = "rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-sm";
  const smallBtn = "inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[13px] font-bold";
  const statusColor: Record<string, string> = {
    Paid: "#15803d", Partial: "#d97706", Pending: "#b45309",
    Overdue: "#dc2626", Waived: "#64748b", "No Challan": "#64748b",
  };
  return (
    <section aria-label="Student names fee list" className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
      <h3 className="font-display font-bold mb-1 flex items-center gap-2"><Wallet size={18} />{props.title}</h3>
      <p className="text-sm text-[var(--dim)] mb-3">{props.subtitle}</p>
      <div className="flex flex-wrap gap-2 mb-3">
        <select aria-label="Fee list month" className={inputCls} value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="All">All Months</option>
          {monthsPresent.map((m) => <option key={m}>{m}</option>)}
        </select>
        {classesPresent.length > 1 && (
          <select aria-label="Fee list class" className={inputCls} value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="All">All Classes</option>
            {classesPresent.map((c) => <option key={c}>{c}</option>)}
          </select>
        )}
        <select aria-label="Fee list status" className={inputCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          {["All", "Paid", "Partial", "Pending", "Overdue", "Waived", "No Challan"].map((st) => (
            <option key={st} value={st}>{st === "All" ? "All Statuses" : st}</option>
          ))}
        </select>
        <div className="relative flex-1 min-w-44">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Search fee student name" placeholder="Search student name or roll no…"
            value={query} onChange={(e) => setQuery(e.target.value)} className={`${inputCls} w-full pl-9`} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 mb-3" aria-label="Fee list totals">
        <span className="px-3 py-1.5 rounded-full text-xs font-extrabold bg-[var(--surface2)] border border-[var(--border)]">
          Students ({rows.length}){month !== "All" ? ` • ${month}` : ""}
        </span>
        <span className="px-3 py-1.5 rounded-full text-xs font-extrabold text-white" style={{ background: "#15803d" }}>
          Collected {cur} {collected.toLocaleString()}
        </span>
        <span className="px-3 py-1.5 rounded-full text-xs font-extrabold text-white" style={{ background: pendingTotal > 0 ? "#dc2626" : "#64748b" }}>
          Pending {cur} {pendingTotal.toLocaleString()}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--dim)]">
          {roster.length === 0
            ? "No students yet. Add students first — their names will appear here name-wise (A–Z)."
            : "No student names match this search / filter."}
        </p>
      ) : (
        <div className="grid gap-2">
          {rows.map((s, idx) => {
            const sum = summaryOf(s);
            const open = openId === s.id;
            return (
              <div key={s.id} className="rounded-2xl border" style={{ background: portionLight(s.d.portion || s.d.gender), borderColor: open ? portionColor(s.d.portion || s.d.gender) : portionBorder(s.d.portion || s.d.gender), color: "#1f2937" }}>
                <button type="button" aria-label={`Fee details of ${s.d.name}`} aria-expanded={open}
                  onClick={() => setOpenId(open ? null : s.id)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left">
                  <StudentAvatar d={s.d} className="w-11 h-14" rounded="rounded-xl"
                    color={statusColor[sum.status] ?? "#64748b"} />
                  <span className="flex-1 min-w-0">
                    <strong className="block leading-tight truncate">{idx + 1}. {s.d.name}</strong>
                    <span className="block text-xs text-[var(--dim)]">
                      Roll {s.d.roll || "—"} • {s.d.className}{s.d.section ? `-${s.d.section}` : ""} <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold align-middle" style={portionPillStyle(s.d.portion || s.d.gender)}>{portionDisplayName(settings, s.d.portion)}</span>
                      {sum.list.length ? ` • Total ${cur} ${sum.total.toLocaleString()} • Paid ${cur} ${sum.paid.toLocaleString()}` : ""}
                    </span>
                  </span>
                  {sum.pending > 0 && (
                    <span className="text-sm font-extrabold text-red-600 shrink-0">{cur} {sum.pending.toLocaleString()}</span>
                  )}
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white shrink-0"
                    style={{ background: statusColor[sum.status] ?? "#64748b" }}>{sum.status}</span>
                  <ChevronDown size={18} className={`shrink-0 text-[var(--dim)] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                {open && (
                  <div className="px-3 pb-3">
                    {sum.list.length === 0 ? (
                      <div className="rounded-xl bg-[var(--surface)] border border-[var(--border)] p-3.5">
                        <p className="text-sm font-bold">No fee challan for {s.d.name}{month !== "All" ? ` in ${month}` : ""} yet.</p>
                        <p className="text-sm text-[var(--dim)] mt-1">
                          Monthly fee on the student record: {cur} {num(s.d.monthlyFee).toLocaleString()}
                          {num(s.d.scholarship) ? ` • Scholarship / concession: ${cur} ${num(s.d.scholarship).toLocaleString()}` : ""}
                          {s.d.phone ? ` • Parent phone: ${s.d.phone}` : ""}
                        </p>
                        {props.canManage && (
                          <button type="button" className={smallBtn + " mt-2.5"} aria-label={`Add fee challan for ${s.d.name}`}
                            onClick={() => props.onAdd(s)}><Plus size={13} />Add Challan for {s.d.name}</button>
                        )}
                      </div>
                    ) : sum.list.map((f) => {
                      const total = feeTotal(f.d);
                      const balance = Math.max(0, total - num(f.d.paidAmount));
                      const status = feeStatusOf(f.d);
                      const isDefaulter = balance > 0 && f.d.status !== "Waived";
                      const detailRows: [string, string, boolean?][] = [
                        ["Tuition Fee", `${cur} ${num(f.d.tuition).toLocaleString()}`],
                        ...(num(f.d.admission) ? [["Admission Fee", `${cur} ${num(f.d.admission).toLocaleString()}`] as [string, string]] : []),
                        ...(num(f.d.exam) ? [["Exam Fee", `${cur} ${num(f.d.exam).toLocaleString()}`] as [string, string]] : []),
                        ...(num(f.d.transport) ? [["Transport Fee", `${cur} ${num(f.d.transport).toLocaleString()}`] as [string, string]] : []),
                        ...(num(f.d.other) ? [["Other Charges", `${cur} ${num(f.d.other).toLocaleString()}`] as [string, string]] : []),
                        ["Concession / Discount", `${cur} ${(num(f.d.concession) + num(f.d.discount)).toLocaleString()}`],
                        ["Late Fine", `${cur} ${num(f.d.lateFee).toLocaleString()}`],
                        ["Total Fee", `${cur} ${total.toLocaleString()}`, true],
                        ["Paid", `${cur} ${num(f.d.paidAmount).toLocaleString()}`, true],
                        ["Pending / Balance", `${cur} ${balance.toLocaleString()}`, true],
                        ["Due Date", f.d.dueDate || "—"],
                        ["Status", status, true],
                        ...(f.d.paymentDate ? [["Payment Date", `${f.d.paymentDate}${f.d.method ? ` • ${f.d.method}` : ""}`] as [string, string]] : []),
                      ];
                      return (
                        <div key={f.id} className="rounded-xl bg-[var(--surface)] border border-[var(--border)] p-3.5 mt-2 first:mt-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="flex-1 min-w-36">{s.d.name} — Fee Details</strong>
                            <span className="text-xs font-bold text-[var(--dim)]">
                              {f.d.month} {f.d.year}
                              {num(f.d.totalInstallments) > 1 ? ` • Installment ${f.d.installmentNo || 1} of ${f.d.totalInstallments}` : ""}
                            </span>
                            <StatusPill value={status} />
                            {isDefaulter && <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-red-600 text-white">DEFAULTER</span>}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1 mt-2.5 text-sm">
                            {detailRows.map(([label, value, strong]) => (
                              <span key={label} className="contents">
                                <span className="text-[var(--dim)]">{label}</span>
                                {strong
                                  ? <strong className={`text-right ${label === "Pending / Balance" && balance > 0 ? "text-red-600" : ""}`}>{value}</strong>
                                  : <span className={`text-right ${label === "Due Date" && status === "Overdue" ? "text-red-600 font-semibold" : ""}`}>{value}</span>}
                              </span>
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-3">
                            <button type="button" className={smallBtn} aria-label={`Print challan for ${f.d.studentName}`}
                              onClick={() => props.onPrint(f)}><Receipt size={13} />Challan Print</button>
                            {feeWhatsappLink(settings, cur, f, s) ? (
                              <a className={smallBtn} style={{ background: "#128c4a", color: "#fff", borderColor: "#128c4a" }}
                                aria-label={`WhatsApp fee challan to parent of ${f.d.studentName}`}
                                href={feeWhatsappLink(settings, cur, f, s)} target="_blank" rel="noreferrer">
                                <MessageCircle size={13} />WhatsApp to Parent</a>
                            ) : (
                              <button type="button" className={smallBtn} aria-label={`WhatsApp to parent of ${f.d.studentName} needs parent phone`}
                                onClick={() => props.flash(`No parent mobile number saved for ${s.d.name}. Add Parent Phone in Students, then WhatsApp will open with the fee message ready.`)}>
                                <MessageCircle size={13} />WhatsApp to Parent</button>
                            )}
                            {isDefaulter && (
                              <button type="button" className={smallBtn} aria-label={`Copy fee reminder for ${f.d.studentName}`}
                                onClick={async () => {
                                  try { await navigator.clipboard.writeText(reminder(f)); props.flash("Fee reminder copied. Paste it in WhatsApp/SMS."); }
                                  catch { props.flash(reminder(f)); }
                                }}><Copy size={13} />Copy Reminder</button>
                            )}
                            {props.canManage && isDefaulter && (<>
                              <button type="button" disabled={props.busy} className={smallBtn}
                                aria-label={`Record payment from ${f.d.studentName}`} onClick={() => props.onPay(f)}>
                                <Wallet2 size={13} />Record Payment</button>
                              <button type="button" disabled={props.busy} className={smallBtn}
                                aria-label={`Collect full fee from ${f.d.studentName}`} onClick={() => props.onCollect(f)}>
                                <Wallet size={13} />Collect Full</button>
                            </>)}
                            {props.canManage && (
                              <button type="button" className={smallBtn} aria-label={`Edit fee of ${f.d.studentName}`}
                                onClick={() => props.onEdit(f)}><Pencil size={13} />Edit Fee</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ---------- Teacher Fees (in-charge students only) ----------
   Shown instead of the generic Fees list for an individual teacher:
   only students of the class(es) they are in-charge of, with totals,
   defaulters, copy-ready reminders and challan print (5 formats).
   Collecting/editing appears only when Admin enabled it in Settings. */
function TeacherFeesPanel(props: {
  settings: Record<string, string>; cur: string; fees: Rec[]; students: Rec[];
  assignedClasses: string[]; canCollect: boolean; busy: boolean;
  flash: (m: string) => void;
  onPrint: (rec: Rec) => void; onPay: (rec: Rec) => void;
  onCollect: (rec: Rec) => void; onEdit: (rec: Rec) => void; onAdd: () => void;
}) {
  const { settings, cur } = props;
  if (!props.assignedClasses.length) {
    return (
      <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-6 text-center">
        <Wallet size={36} className="mx-auto text-[var(--dim)] mb-2" />
        <p className="font-display text-lg font-extrabold">No in-charge class assigned yet</p>
        <p className="text-sm text-[var(--dim)] mt-1">
          Fees appear here once the Principal/Admin assigns your in-charge class
          (Teachers → Edit your record → In-charge Classes). You will then see only
          your own class students&apos; names and fees.
        </p>
      </div>
    );
  }
  const collected = props.fees.reduce((sum, f) => sum + num(f.d.paidAmount), 0);
  const pending = props.fees.reduce((sum, f) => sum + Math.max(0, feeTotal(f.d) - num(f.d.paidAmount)), 0);
  const defaulters = props.fees.filter((f) => feeTotal(f.d) - num(f.d.paidAmount) > 0 && f.d.status !== "Waived").length;
  return (
    <section aria-label="Fees of my in-charge class students">
      <div className="rounded-3xl p-4 sm:p-5 text-white mb-3" style={{ background: `linear-gradient(120deg, ${settings.theme}, ${settings.theme}cc)` }}>
        <h3 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2"><Wallet size={20} />Fees — My In-charge Class</h3>
        <p className="text-sm opacity-90 mt-1">
          Only students of {props.assignedClasses.map((e) => inChargeLabel(settings, e)).join(", ")}.
          {props.canCollect
            ? " Fee collecting is ON for teachers — you can record payments for your class."
            : " View and print only — fee collecting is done by the office (Admin can enable it in Settings)."}
        </p>
        <div className="grid grid-cols-3 gap-2 mt-3 text-center">
          <div className="rounded-2xl bg-white/15 p-3">
            <p className="font-display text-lg font-extrabold">{cur} {collected.toLocaleString()}</p>
            <p className="text-[11px] font-bold opacity-85">Collected</p>
          </div>
          <div className="rounded-2xl bg-white/15 p-3">
            <p className="font-display text-lg font-extrabold">{cur} {pending.toLocaleString()}</p>
            <p className="text-[11px] font-bold opacity-85">Pending</p>
          </div>
          <div className="rounded-2xl bg-white/15 p-3">
            <p className="font-display text-lg font-extrabold">{defaulters}</p>
            <p className="text-[11px] font-bold opacity-85">Defaulters</p>
          </div>
        </div>
      </div>
      <FeeNameListPanel settings={settings} cur={cur} fees={props.fees} students={props.students}
        title="Student Names — Tap a Name for Fee Details"
        subtitle="Your in-charge class students are listed name-wise (A–Z). Click any name to open that student's fee details — total, paid, pending, concession, late fine, due date, status and challan print."
        canManage={props.canCollect} busy={props.busy} flash={props.flash}
        onPrint={props.onPrint} onPay={props.onPay} onCollect={props.onCollect}
        onEdit={props.onEdit} onAdd={() => props.onAdd()} />
    </section>
  );
}

/* ---------- Teacher Results (teaching classes only) ----------
   Only class+subject pairs this teacher teaches (explicit assignments
   plus timetable periods): exam selector, per class/subject summary
   cards with positions, student-wise marks, report card print, and
   marks entry for their own subject when Admin allows it. */
function TeacherResultsPanel(props: {
  settings: Record<string, string>; exams: Rec[]; students: Rec[];
  teachingAssignments: string[]; canEnterMarks: boolean; busy: boolean;
  onPrint: (rec: Rec) => void; onEdit: (rec: Rec) => void; onAdd: () => void;
}) {
  const { settings } = props;
  const passing = num(settings.passingMarks) || 40;
  const examTypes = Array.from(new Set(props.exams.map((e) => e.d.examType ?? "").filter(Boolean)))
    .sort((a, b) => {
      const latest = (t: string) => props.exams.filter((e) => e.d.examType === t)
        .reduce((m, e) => ((e.d.date ?? "") > m ? (e.d.date ?? "") : m), "");
      return latest(b).localeCompare(latest(a));
    });
  const [examType, setExamType] = useState("");
  const [assignmentFilter, setAssignmentFilter] = useState("All");
  const [query, setQuery] = useState("");
  const activeExam = examType && examTypes.includes(examType) ? examType : (examTypes[0] ?? "");
  const pctOf = (e: Rec) => (num(e.d.totalMarks) ? (num(e.d.obtained) / num(e.d.totalMarks)) * 100 : 0);
  const inAssignment = (e: Rec, entry: string) => {
    const [portion = "", className = "", section = "", subject = ""] = entry.split("|");
    if (normalizePortion(e.d.portion) !== portion
      || (e.d.className ?? "").trim() !== className
      || (e.d.subject ?? "").trim() !== subject) return false;
    if (!section) return true;
    const s = props.students.find((x) => (x.d.name ?? "").trim().toLowerCase()
      === (e.d.studentName ?? "").trim().toLowerCase()
      && normalizePortion(x.d.portion) === portion
      && (x.d.className ?? "").trim() === className);
    return s ? (s.d.section ?? "").trim() === section : false;
  };
  const rosterOf = (entry: string) => props.students.filter((s) => studentInTeaching(s, [entry]));
  const cards = props.teachingAssignments.map((entry) => {
    const rows = props.exams.filter((e) => e.d.examType === activeExam && inAssignment(e, entry))
      .sort((a, b) => pctOf(b) - pctOf(a));
    const pcts = rows.map(pctOf);
    return {
      entry, rows,
      totalStudents: rosterOf(entry).length,
      appeared: rows.length,
      pass: rows.filter((e) => pctOf(e) >= passing).length,
      fail: rows.filter((e) => pctOf(e) < passing).length,
      avg: pcts.length ? Math.round(pcts.reduce((s, x) => s + x, 0) / pcts.length) : 0,
      highest: pcts.length ? Math.round(Math.max(...pcts)) : 0,
      lowest: pcts.length ? Math.round(Math.min(...pcts)) : 0,
      top: rows.slice(0, 3),
    };
  }).filter((c) => assignmentFilter === "All" || c.entry === assignmentFilter);
  const listRows = cards.flatMap((c) => c.rows.map((e, i) => ({ e, entry: c.entry, position: i + 1 })))
    .filter(({ e }) => !query.trim()
      || `${e.d.studentName ?? ""} ${e.d.className ?? ""} ${e.d.subject ?? ""}`
        .toLowerCase().includes(query.trim().toLowerCase()));
  const inputCls = "rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-sm";
  const smallBtn = "inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[13px] font-bold";
  if (!props.teachingAssignments.length) {
    return (
      <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-6 text-center">
        <Award size={36} className="mx-auto text-[var(--dim)] mb-2" />
        <p className="font-display text-lg font-extrabold">No teaching class assigned yet</p>
        <p className="text-sm text-[var(--dim)] mt-1">
          Results appear here once the Principal/Admin assigns your teaching classes and
          subjects (Teachers → Edit your record → Teaching Classes &amp; Subjects), or assigns
          you timetable periods. You will then see only your own classes&apos; results.
        </p>
      </div>
    );
  }
  return (
    <section aria-label="Results of classes I teach">
      <div className="rounded-3xl p-4 sm:p-5 text-white mb-3" style={{ background: `linear-gradient(120deg, ${settings.theme}, ${settings.theme}cc)` }}>
        <h3 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2"><Award size={20} />Results — Classes I Teach</h3>
        <p className="text-sm opacity-90 mt-1">
          Only {props.teachingAssignments.map((e) => teachingLabel(settings, e)).join(", ")}.
          {props.canEnterMarks
            ? " You can enter and edit marks for your own class and subject."
            : " View and print only — marks entry is off for teachers (Admin can enable it in Settings)."}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 mb-3">
        <select aria-label="Result exam selector" className={inputCls} value={activeExam}
          onChange={(e) => setExamType(e.target.value)}>
          {examTypes.length === 0 && <option value="">No exams yet</option>}
          {examTypes.map((t) => <option key={t}>{t}</option>)}
        </select>
        {props.teachingAssignments.length > 1 && (
          <select aria-label="Result class subject filter" className={inputCls} value={assignmentFilter}
            onChange={(e) => setAssignmentFilter(e.target.value)}>
            <option value="All">All My Classes / Subjects</option>
            {props.teachingAssignments.map((e) => (
              <option key={e} value={e}>{teachingLabel(settings, e)}</option>
            ))}
          </select>
        )}
        <div className="relative flex-1 min-w-44">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Search my class results" placeholder="Search student…"
            value={query} onChange={(e) => setQuery(e.target.value)} className={`${inputCls} w-full pl-9`} />
        </div>
        {props.canEnterMarks && (
          <button type="button" aria-label="Add marks for my class" onClick={props.onAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-bold"
            style={{ background: settings.theme }}><Plus size={16} />Add Marks</button>
        )}
      </div>
      {props.exams.length === 0 ? (
        <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-6 text-center">
          <p className="font-display font-extrabold">No results entered for your classes yet</p>
          <p className="text-sm text-[var(--dim)] mt-1">
            {props.canEnterMarks
              ? "Tap Add Marks to enter your class results — they will appear here with positions and averages."
              : "When results are entered for your teaching classes, they will appear here."}
          </p>
        </div>
      ) : (<>
        <div className="grid sm:grid-cols-2 gap-5 mb-3">
          {cards.map((c) => (
            <div key={c.entry} className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-display flex-1">{teachingLabel(settings, c.entry)}</strong>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white"
                  style={{ ...portionPillStyle(c.entry.split("|")[0]) }}>
                  {portionDisplayName(settings, c.entry.split("|")[0])}
                </span>
              </div>
              <p className="text-xs text-[var(--dim)] mt-0.5">{activeExam} • Passing {passing}%</p>
              <div className="grid grid-cols-4 gap-1.5 mt-3 text-center">
                {[
                  ["Students", String(c.totalStudents)], ["Appeared", String(c.appeared)],
                  ["Pass", String(c.pass)], ["Fail", String(c.fail)],
                  ["Average", `${c.avg}%`], ["Highest", `${c.highest}%`],
                  ["Lowest", `${c.lowest}%`],
                  ["Pass %", c.appeared ? `${Math.round((c.pass / c.appeared) * 100)}%` : "—"],
                ].map(([label, value]) => (
                  <span key={label} className="rounded-xl bg-[var(--surface2)] py-2 px-1">
                    <strong className="block text-sm leading-tight">{value}</strong>
                    <span className="block text-[10px] font-extrabold text-[var(--dim)]">{label}</span>
                  </span>
                ))}
              </div>
              {c.top.length > 0 && (
                <p className="text-sm mt-3">
                  <strong>Position holders:</strong>{" "}
                  {c.top.map((e, i) => `${i + 1}. ${e.d.studentName} (${Math.round(pctOf(e))}%)`).join("  •  ")}
                </p>
              )}
              {c.appeared === 0 && (
                <p className="text-sm text-[var(--dim)] mt-3">No {activeExam} marks entered for this class/subject yet.</p>
              )}
            </div>
          ))}
        </div>
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4">
          <h4 className="font-display font-extrabold mb-2">
            Student-wise Marks — {activeExam} ({listRows.length})
          </h4>
          {listRows.length === 0 ? (
            <p className="text-sm text-[var(--dim)]">No students match this search.</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {listRows.map(({ e, entry, position }) => {
                const pct = Math.round(pctOf(e));
                const s = props.students.find((x) => (x.d.name ?? "").trim().toLowerCase()
                  === (e.d.studentName ?? "").trim().toLowerCase()
                  && normalizePortion(x.d.portion) === normalizePortion(e.d.portion));
                return (
                  <div key={e.id} className="flex flex-wrap items-center gap-2 py-2.5">
                    <span className="w-9 h-9 rounded-xl grid place-items-center font-extrabold text-sm text-white shrink-0"
                      style={{ background: position <= 3 ? settings.theme : "#64748b" }} aria-hidden="true">
                      {position}
                    </span>
                    <span className="flex-1 min-w-36">
                      <strong className="block leading-tight">{e.d.studentName}</strong>
                      <span className="block text-xs text-[var(--dim)]">
                        Roll {s?.d.roll || "—"} • {teachingLabel(settings, entry)}
                      </span>
                    </span>
                    <span className="text-sm font-bold">{e.d.obtained}/{e.d.totalMarks}</span>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white ${pct >= passing ? "bg-emerald-600" : "bg-red-600"}`}>
                      {pct}% • {gradeOf(pct)} • {pct >= passing ? "PASS" : "FAIL"}
                    </span>
                    <button type="button" className={smallBtn} aria-label={`Report card for ${e.d.studentName}`}
                      onClick={() => props.onPrint(e)}><Award size={13} />Report Card</button>
                    {props.canEnterMarks && (
                      <button type="button" disabled={props.busy} className={smallBtn}
                        aria-label={`Edit marks of ${e.d.studentName}`} onClick={() => props.onEdit(e)}>
                        <Pencil size={13} />Edit Marks</button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </>)}
    </section>
  );
}

/* ---------- Classes — Today's Attendance ----------
   First thing a Teacher sees after login: ONLY their in-charge
   classes (assigned by Principal/Admin in the Add Teacher form), with
   how many students each has and who is Present / Absent / Leave /
   Late / Not Marked. Admin/Principal see every class/section in the
   selected portion, including zero-student classes. Tapping a class
   opens its full student list for the day with search, status filter
   and one-tap attendance marking. */
const ATT_STATUSES = ["Present", "Absent", "Leave", "Late", "Not Marked"];
const ATT_COLORS: Record<string, string> = {
  ...ATT_MARK_COLORS, "Not Marked": "#64748b",
};
type ClassCardData = {
  key: string; portion: string; className: string; section: string; label: string;
  classTeacher: string;
  students: { rec: Rec; status: string }[];
  counts: Record<string, number>; total: number; pct: number;
  periods: Rec[];
};

function AllClassesOverview(props: {
  settings: Record<string, string>; records: Rec[]; role: string;
  portionView: string; allowedPortions: string[]; onPortion: (p: string) => void;
  allowed: string[]; busy: boolean; onSample: () => void; totalRecords: number;
  invalidate: () => void;
  // null = all classes (Admin/Principal/shared fallback);
  // otherwise only these in-charge entries (individual teacher).
  assignedClasses: string[] | null; teacherName: string;
}) {
  const assigned = props.assignedClasses;
  const { settings, records } = props;
  const [date, setDate] = useState(today());
  const [selectedKey, setSelectedKey] = useState("");
  const [query, setQuery] = useState("");
  const [detailSearch, setDetailSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [marking, setMarking] = useState(""); // "" | "all" | student id being saved
  const [msg, setMsg] = useState("");
  // Switching portion always returns to that portion's class list.
  useEffect(() => { setSelectedKey(""); setStatusFilter("All"); setDetailSearch(""); }, [props.portionView]);
  const canMark = props.allowed.includes("attendance");
  const isToday = date === today();
  const weekday = new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long" });
  const dateLabel = new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const assignedPortions = assigned
    ? Array.from(new Set(assigned.map((e) => e.split("|")[0] ?? "").filter(Boolean)))
    : [];
  const portionsInScope = assigned
    ? (props.portionView === "all"
      ? ["boys", "girls"].filter((p) => assignedPortions.includes(p))
      : assignedPortions.includes(props.portionView) ? [props.portionView] : [])
    : props.portionView === "all"
      ? ["boys", "girls"].filter((p) => props.allowedPortions.includes(p))
      : [props.portionView];
  const activeStudents = records.filter((r) => r.module === "students"
    && !["Left", "Graduated", "Transferred", "Withdrawn", "Inactive"].includes(r.d.status ?? ""));
  const hasUnassigned = !assigned && props.portionView === "all"
    && activeStudents.some((r) => !normalizePortion(r.d.portion));
  const groupPortions = hasUnassigned ? [...portionsInScope, ""] : portionsInScope;

  const attendanceOnDate = records.filter((r) => r.module === "attendance" && r.d.date === date);
  const attendanceFor = (student: Rec): Rec | undefined => {
    const mine = attendanceOnDate.filter((a) => (a.d.studentName ?? "") === (student.d.name ?? "")
      && normalizePortion(a.d.portion) === normalizePortion(student.d.portion));
    return mine.find((a) => (a.d.className ?? "") === (student.d.className ?? "")
      && (!(a.d.section ?? "") || (a.d.section ?? "") === (student.d.section ?? "")))
      ?? mine.find((a) => (a.d.className ?? "") === (student.d.className ?? ""))
      ?? mine[0];
  };
  const statusOf = (student: Rec): string => {
    const st = attendanceFor(student)?.d.status ?? "";
    return ATT_STATUSES.includes(st) && st !== "Not Marked" ? st : "Not Marked";
  };

  const settingsClasses = (settings.classes || "").split(",").map((s) => s.trim()).filter(Boolean);
  const extraClasses = Array.from(new Set(activeStudents.map((r) => (r.d.className ?? "").trim()).filter(Boolean)))
    .filter((c) => !settingsClasses.includes(c)).sort();
  const allClassNames = [...settingsClasses, ...extraClasses];

  // Which class/section cards to build: only the teacher's in-charge
  // classes for an individual teacher, otherwise every class.
  const specs: { portion: string; className: string; section: string }[] = [];
  const specKeys = new Set<string>();
  const addSpec = (portion: string, className: string, section: string) => {
    const key = `${portion}|${className}|${section}`;
    if (!specKeys.has(key)) { specKeys.add(key); specs.push({ portion, className, section }); }
  };
  if (assigned) {
    for (const entry of assigned) {
      const [portion = "", className = "", section = ""] = entry.split("|");
      if (!portionsInScope.includes(portion)) continue;
      if (section) { addSpec(portion, className, section); continue; }
      const sections = Array.from(new Set(activeStudents
        .filter((r) => normalizePortion(r.d.portion) === portion
          && (r.d.className ?? "").trim() === className)
        .map((r) => (r.d.section ?? "").trim()))).sort();
      (sections.length ? sections : [""]).forEach((sec) => addSpec(portion, className, sec));
    }
  } else {
    for (const portion of groupPortions) {
      for (const className of allClassNames) {
        const sections = Array.from(new Set(activeStudents
          .filter((r) => normalizePortion(r.d.portion) === portion
            && (r.d.className ?? "").trim() === className)
          .map((r) => (r.d.section ?? "").trim()))).sort();
        (sections.length ? sections : [""]).forEach((sec) => addSpec(portion, className, sec));
      }
    }
  }
  const cards: ClassCardData[] = specs.map(({ portion, className, section }) => {
    const students = activeStudents
      .filter((r) => normalizePortion(r.d.portion) === portion
        && (r.d.className ?? "").trim() === className
        && (r.d.section ?? "").trim() === section)
      .sort(compareStudentNames)
      .map((rec) => ({ rec, status: statusOf(rec) }));
    const counts: Record<string, number> = {};
    ATT_STATUSES.forEach((st) => { counts[st] = students.filter((x) => x.status === st).length; });
    const total = students.length;
    const classTeacher = assigned && props.teacherName
      ? props.teacherName
      : records
        .filter((r) => r.module === "teachers" && r.d.status !== "Left"
          && parseInCharge(r.d).some((e) => inChargeOverlap(e, `${portion}|${className}|${section}`)))
        .map((r) => r.d.name ?? "").filter(Boolean).join(", ");
    const periods = records
      .filter((r) => r.module === "timetable" && (r.d.className ?? "") === className
        && (r.d.day ?? "") === weekday
        && (normalizePortion(r.d.portion) === portion || normalizePortion(r.d.portion) === "shared"))
      .sort((a, b) => num(a.d.period) - num(b.d.period));
    return {
      key: `${portion}|${className}|${section}`,
      portion, className, section,
      label: section ? `${className} — Section ${section}` : className,
      classTeacher, students, counts, total,
      pct: total ? Math.round((((counts.Present ?? 0) + (counts.Late ?? 0)) / total) * 100) : 0,
      periods,
    };
  });

  const totals = {
    classes: cards.length,
    students: cards.reduce((s, c) => s + c.total, 0),
    present: cards.reduce((s, c) => s + (c.counts.Present ?? 0), 0),
    absent: cards.reduce((s, c) => s + (c.counts.Absent ?? 0), 0),
    late: cards.reduce((s, c) => s + (c.counts.Late ?? 0), 0),
    leave: cards.reduce((s, c) => s + (c.counts.Leave ?? 0), 0),
    notMarked: cards.reduce((s, c) => s + (c.counts["Not Marked"] ?? 0), 0),
  };
  const overallPct = totals.students
    ? Math.round(((totals.present + totals.late) / totals.students) * 100) : 0;
  const notMarkedClasses = cards.filter((c) => c.total > 0 && (c.counts["Not Marked"] ?? 0) > 0);
  const visibleCards = cards.filter((c) => !query.trim()
    || `${c.label} ${portionDisplayName(settings, c.portion)} ${c.classTeacher}`.toLowerCase()
      .includes(query.trim().toLowerCase()));
  const selected = cards.find((c) => c.key === selectedKey);

  async function mark(student: Rec, status: string) {
    if (!canMark || marking === "all" || marking === String(student.id)) return;
    setMarking(String(student.id));
    try {
      const existing = attendanceFor(student);
      await api.saveRecord({
        id: existing?.id ?? null, module: "attendance",
        data: JSON.stringify({
          portion: normalizePortion(student.d.portion),
          studentName: student.d.name ?? "", className: student.d.className ?? "",
          section: student.d.section ?? "", date, status,
          remarks: existing?.d.remarks ?? "",
        }),
      });
      props.invalidate();
      setMsg(`${student.d.name ?? "Student"} marked ${status} for ${date}.`);
    } catch { setMsg("Could not mark attendance. Please try again."); }
    finally { setMarking((cur) => (cur === String(student.id) ? "" : cur)); }
  }
  async function markAllPresent(card: ClassCardData) {
    if (!canMark || marking) return;
    const list = card.students.filter((s) => s.status !== "Present");
    if (!list.length) { setMsg(`Everyone in ${card.label} is already Present.`); return; }
    setMarking("all");
    try {
      for (const s of list) {
        const existing = attendanceFor(s.rec);
        await api.saveRecord({
          id: existing?.id ?? null, module: "attendance",
          data: JSON.stringify({
            portion: normalizePortion(s.rec.d.portion),
            studentName: s.rec.d.name ?? "", className: s.rec.d.className ?? "",
            section: s.rec.d.section ?? "", date, status: "Present",
            remarks: existing?.d.remarks ?? "",
          }),
        });
      }
      props.invalidate();
      setMsg(`All ${card.total} students in ${card.label} marked Present for ${date}.`);
    } catch { setMsg("Could not save attendance. Please try again."); }
    finally { setMarking(""); }
  }

  const inputCls = "rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-sm";
  const portionPills = (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter classes by portion">
      {props.allowedPortions.length > 1 && (
        <button type="button" aria-label="Filter classes: All Portions" aria-pressed={props.portionView === "all"}
          onClick={() => props.onPortion("all")}
          className={`px-3 py-2 rounded-xl text-[13px] font-extrabold border ${props.portionView === "all" ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
          style={props.portionView === "all" ? { background: settings.theme } : undefined}>
          All Portions
        </button>
      )}
      {["boys", "girls"].filter((p) => props.allowedPortions.includes(p)).map((p) => {
        const active = props.portionView === p
          || (props.allowedPortions.length === 1 && props.portionView === "all");
        return (
          <button key={p} type="button" aria-label={`Filter classes: ${portionDisplayName(settings, p)}`}
            aria-pressed={active} onClick={() => props.onPortion(p)}
            className={`px-3 py-2 rounded-xl text-[13px] font-extrabold border ${active ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
            style={{ ...portionPillStyle(p), ...(active ? { boxShadow: `0 0 0 2px ${portionColor(p)}` } : { opacity: 0.75 }) }}>
            {portionDisplayName(settings, p)}
          </button>
        );
      })}
    </div>
  );

  if (selected) {
    const list = selected.students.filter((s) => {
      const matchSearch = !detailSearch.trim()
        || `${s.rec.d.name ?? ""} ${s.rec.d.roll ?? ""} ${s.rec.d.admissionNo ?? ""}`
          .toLowerCase().includes(detailSearch.trim().toLowerCase());
      return matchSearch && (statusFilter === "All" || s.status === statusFilter);
    });
    return (
      <section aria-label={`${selected.label} attendance detail`}
        className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4 sm:p-5 mb-4">
        <button type="button" aria-label={assigned ? "Back to My Classes" : "Back to All Classes"} onClick={() => setSelectedKey("")}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-bold mb-3">
          <ArrowLeft size={16} />{assigned ? "My Classes" : "All Classes"}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-2xl font-extrabold flex-1 min-w-44">{selected.label}</h2>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white"
            style={{ ...portionPillStyle(selected.portion) }}>
            {portionDisplayName(settings, selected.portion)}
          </span>
        </div>
        <p className="text-sm text-[var(--dim)] mt-1">
          {selected.total} students • In-charge Teacher: {selected.classTeacher || "Not assigned"} • {dateLabel}
        </p>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <label className="text-xs font-bold text-[var(--dim)]">Date
            <input aria-label="Class attendance date" type="date" value={date}
              onChange={(e) => setDate(e.target.value || today())} className={`${inputCls} ml-1.5`} />
          </label>
          {!isToday && (
            <button type="button" aria-label="Show today's attendance" onClick={() => setDate(today())}
              className="px-3 py-2 rounded-xl border border-[var(--border)] text-sm font-bold">Today</button>
          )}
          <div className="relative flex-1 min-w-44">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input aria-label="Search students in this class" placeholder="Search by name, roll or admission no…"
              value={detailSearch} onChange={(e) => setDetailSearch(e.target.value)}
              className={`${inputCls} w-full pl-9`} />
          </div>
          {canMark && selected.total > 0 && (
            <button type="button" disabled={Boolean(marking)} aria-label={`Mark all ${selected.label} students Present`}
              onClick={() => void markAllPresent(selected)}
              className="inline-flex items-center gap-1.5 px-4 py-3 min-h-12 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
              style={{ background: ATT_COLORS.Present }}>
              <UserCheck size={16} />Mark All Present
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-3" role="group" aria-label="Filter students by attendance status">
          {["All", ...ATT_STATUSES].map((st) => {
            const n = st === "All" ? selected.total : (selected.counts[st] ?? 0);
            const active = statusFilter === st;
            return (
              <button key={st} type="button" aria-label={`Show ${st} students (${n})`} aria-pressed={active}
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-2.5 min-h-11 rounded-full text-[13px] font-extrabold border ${active ? "text-white border-transparent" : "bg-[var(--surface2)] border-[var(--border)]"}`}
                style={active ? { background: st === "All" ? settings.theme : ATT_COLORS[st] } : undefined}>
                {st} ({n})
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-[var(--dim)]">Students are listed name-wise (A–Z). Tap Present, Absent, Leave or Late in front of each name — counts above update straight away.</p>
        {msg && <p role="status" className="mt-2 text-sm font-semibold" style={{ color: settings.theme }}>{msg}</p>}
        {selected.total === 0 ? (
          <p className="mt-4 text-sm text-[var(--dim)]">
            No students in {selected.label} ({portionDisplayName(settings, selected.portion)}) yet.
            Add students from the Students module and they will appear here.
          </p>
        ) : list.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--dim)]">No students match this search / filter.</p>
        ) : (
          <div className="mt-3 divide-y divide-[var(--border)]">
            {list.map(({ rec, status }) => {
              const serial = selected.students.findIndex((x) => x.rec.id === rec.id) + 1;
              const saving = marking === "all" || marking === String(rec.id);
              return (
                <div key={rec.id} className="py-3 px-2 rounded-xl"
                  style={{ background: `${ATT_COLORS[status]}14` }}>
                  <div className="flex items-center gap-2.5">
                    <span className="w-10 h-10 rounded-xl grid place-items-center font-extrabold text-sm text-white shrink-0"
                      style={{ background: ATT_COLORS[status] }} aria-hidden="true">
                      {serial}
                    </span>
                    <span className="flex-1 min-w-0">
                      <strong className="block leading-tight truncate">{rec.d.name} <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold align-middle" style={portionPillStyle(rec.d.portion || rec.d.gender)}>{portionDisplayName(settings, rec.d.portion)}</span></strong>
                      <span className="block text-xs text-[var(--dim)]">
                        Roll {rec.d.roll || "—"}{rec.d.admissionNo ? ` • ${rec.d.admissionNo}` : ""}
                      </span>
                    </span>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white shrink-0"
                      style={{ background: ATT_COLORS[status] }}>{status}</span>
                  </div>
                  {canMark && (
                    <div className="grid grid-cols-4 gap-1.5 mt-2 sm:ml-12" role="group" aria-label={`Mark attendance for ${rec.d.name}`}>
                      {ATT_MARK_OPTIONS.map((st) => (
                        <button key={st} type="button" disabled={saving}
                          aria-label={`Mark ${rec.d.name} ${st}`} aria-pressed={status === st}
                          onClick={() => void mark(rec, st)}
                          className={`relative min-h-11 px-1 py-2 rounded-xl text-[13px] sm:text-sm font-extrabold border disabled:opacity-50 ${status === st ? "text-white border-transparent" : "bg-[var(--surface)]"}`}
                          style={status === st
                            ? { background: ATT_COLORS[st] }
                            : { color: ATT_COLORS[st], borderColor: ATT_COLORS[st] }}>
                          {status === st && (
                            <span className="absolute -top-2 -right-1 w-5 h-5 rounded-full bg-white grid place-items-center shadow border" style={{ color: ATT_COLORS[st], borderColor: ATT_COLORS[st] }} aria-hidden="true"><Check size={13} strokeWidth={3.5} /></span>
                          )}
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {selected.periods.length > 0 && (
          <p className="mt-4 text-sm text-[var(--dim)]">
            <strong className="text-[var(--text)]">{weekday} periods:</strong>{" "}
            {selected.periods.map((p) => `P${p.d.period} ${p.d.subject}${p.d.startTime ? ` ${p.d.startTime}` : ""}${p.d.teacher ? ` (${p.d.teacher})` : ""}`).join(" • ")}
          </p>
        )}
      </section>
    );
  }

  const summaryTiles = [
    { label: assigned ? "My Classes" : "Total Classes", value: String(totals.classes), icon: Layers, color: settings.theme ?? "#065f46" },
    { label: "Total Students", value: String(totals.students), icon: GraduationCap, color: settings.theme ?? "#065f46" },
    { label: "Present", value: String(totals.present), icon: UserCheck, color: ATT_COLORS.Present ?? "#15803d" },
    { label: "Absent", value: String(totals.absent), icon: UserX, color: ATT_COLORS.Absent ?? "#dc2626" },
    { label: "Leave", value: String(totals.leave), icon: ClipboardList, color: ATT_COLORS.Leave ?? "#0284c7" },
    { label: "Late", value: String(totals.late), icon: Clock, color: ATT_COLORS.Late ?? "#d97706" },
    { label: "Not Marked", value: String(totals.notMarked), icon: AlertTriangle, color: ATT_COLORS["Not Marked"] ?? "#64748b" },
    { label: "Overall Attendance", value: `${overallPct}%`, icon: CalendarCheck, color: settings.theme ?? "#065f46" },
  ];

  if (assigned && assigned.length === 0) {
    return (
      <section aria-label="My classes" className="mb-4">
        <div className="rounded-3xl p-5 text-white" style={{ background: `linear-gradient(120deg, ${settings.theme}, ${settings.theme}cc)` }}>
          <div className="flex items-center gap-3">
            <SchoolLogo settings={settings} className="w-14 h-14" iconSize={30} />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider drop-shadow">{dateLabel}</p>
              <h2 className="font-display text-2xl font-extrabold">My Classes</h2>
              {props.teacherName && <p className="text-sm opacity-90">{props.teacherName}</p>}
            </div>
          </div>
        </div>
        <div className="mt-3 bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-6 text-center">
          <GraduationCap size={36} className="mx-auto text-[var(--dim)] mb-2" />
          <p className="font-display text-lg font-extrabold">No class assigned yet</p>
          <p className="text-sm text-[var(--dim)] mt-1">
            Ask the Principal/Admin to assign your in-charge class. They can do it from
            Teachers → Edit your record → In-charge Classes. Your class, its students and
            who is present will then appear here.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section aria-label={assigned ? "My classes attendance overview" : "All classes attendance overview"} className="mb-4">
      <div className="rounded-3xl p-4 sm:p-5 text-white" style={{ background: `linear-gradient(120deg, ${settings.theme}, ${settings.theme}cc)` }}>
        <div className="flex items-center gap-3">
          <SchoolLogo settings={settings} portion={props.portionView} className="w-14 h-14" iconSize={30} />
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wider drop-shadow">{dateLabel}</p>
            <h2 className="font-display text-2xl font-extrabold mt-0.5">
              {assigned ? "My Classes" : "All Classes"} — {isToday ? "Today's Attendance" : "Attendance"}
            </h2>
          </div>
        </div>
        <p className="text-sm opacity-90 mt-2">
          {assigned
            ? `${props.teacherName ? `${props.teacherName} — ` : ""}only your in-charge class${assigned.length === 1 ? "" : "es"} ${assigned.length === 1 ? "is" : "are"} listed below. See how many students each has and who is present; tap a class to see its student list and mark attendance.`
            : "Every class with its students and attendance. Tap any class to see exactly who is present or absent."}
        </p>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <label className="text-xs font-bold">Date
            <input aria-label="All classes attendance date" type="date" value={date}
              onChange={(e) => setDate(e.target.value || today())}
              className="ml-1.5 rounded-xl border border-white/40 bg-white/15 px-3 py-2 text-sm font-semibold text-white" />
          </label>
          {!isToday && (
            <button type="button" aria-label="Show today's classes" onClick={() => setDate(today())}
              className="px-3 py-2 rounded-xl bg-white text-sm font-extrabold" style={{ color: settings.theme }}>Today</button>
          )}
          <div className="relative flex-1 min-w-44">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-80" />
            <input aria-label="Search classes" placeholder="Search class or class teacher…"
              value={query} onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-xl border border-white/40 bg-white/15 pl-9 pr-3 py-2 text-sm font-semibold placeholder-white/70 text-white" />
          </div>
        </div>
      </div>

      <div className="mt-3">{portionPills}</div>
      {msg && <p role="status" className="mt-2 text-sm font-semibold" style={{ color: settings.theme }}>{msg}</p>}

      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5 mt-3" aria-label="Attendance summary">
        {summaryTiles.map((t) => (
          <div key={t.label} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-3">
            <t.icon size={18} style={{ color: t.color }} />
            <p className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 leading-tight">{t.value}</p>
            <p className="text-[11px] font-bold text-[var(--dim)]">{t.label}</p>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-[var(--dim)] mt-1.5">Attendance % counts Present + Late out of total students.</p>

      {notMarkedClasses.length > 0 && (
        <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 text-amber-900 px-4 py-3">
          <p className="text-sm font-extrabold flex items-center gap-1.5">
            <AlertTriangle size={16} />
            Attendance not marked yet in {notMarkedClasses.length} class{notMarkedClasses.length === 1 ? "" : "es"}
            {isToday ? " today" : ` on ${date}`}:
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {notMarkedClasses.map((c) => (
              <button key={c.key} type="button"
                aria-label={`Open ${c.label} ${portionDisplayName(settings, c.portion)} — attendance not marked`}
                onClick={() => { setSelectedKey(c.key); setStatusFilter("All"); setDetailSearch(""); }}
                className="px-2.5 py-1.5 rounded-full bg-white border border-amber-300 text-xs font-bold">
                {c.label} ({portionDisplayName(settings, c.portion)}) — {c.counts["Not Marked"]} not marked
              </button>
            ))}
          </div>
        </div>
      )}

      {totals.students === 0 && (
        <div className="mt-3 bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-2xl p-4">
          <p className="font-bold">{assigned
            ? "No students in your in-charge class yet — it is still listed below with 0 students."
            : "No students in this portion yet — every class is still listed below with 0 students."}</p>
          <p className="text-sm text-[var(--dim)] mt-1">{assigned
            ? "Students added to your class by the office will appear here with present/absent counts."
            : `Add students from the Students module, switch portion above${props.totalRecords === 0 ? ", or load sample data to see present/absent counts working" : ""}.`}</p>
          {!assigned && props.totalRecords === 0 && (
            <button type="button" disabled={props.busy} onClick={props.onSample}
              aria-label="Load sample data for classes"
              className="mt-3 px-4 py-2.5 rounded-xl text-white font-bold text-sm disabled:opacity-50"
              style={{ background: settings.theme }}>
              {props.busy ? "Loading…" : "Load Sample Data"}
            </button>
          )}
        </div>
      )}

      {visibleCards.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--dim)]">No classes match “{query}”.</p>
      ) : groupPortions.map((portion) => {
        const group = visibleCards.filter((c) => c.portion === portion);
        if (!group.length) return null;
        return (
          <div key={portion || "unassigned"} className="mt-4">
            {groupPortions.length > 1 && (
              <h3 className="font-display font-extrabold flex items-center gap-2 mb-2">
                <span className="w-3 h-3 rounded-full" style={{ ...portionPillStyle(portion) }} />
                {portionDisplayName(settings, portion)}
                <span className="text-sm font-semibold text-[var(--dim)]">
                  {group.length} classes • {group.reduce((s, c) => s + c.total, 0)} students •{" "}
                  {group.reduce((s, c) => s + (c.counts.Present ?? 0) + (c.counts.Late ?? 0), 0)} present
                </span>
              </h3>
            )}
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {group.map((c) => (
                <button key={c.key} type="button"
                  aria-label={`Open ${c.label} ${portionDisplayName(settings, c.portion)} — ${c.total} students, ${c.counts.Present ?? 0} present, ${c.counts.Absent ?? 0} absent`}
                  onClick={() => { setSelectedKey(c.key); setStatusFilter("All"); setDetailSearch(""); setMsg(""); }}
                  className="text-left bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4">
                  <span className="flex items-center gap-2">
                    <span className="font-display text-lg font-extrabold flex-1 leading-tight">{c.label}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white shrink-0"
                      style={{ ...portionPillStyle(c.portion) }}>
                      {portionDisplayName(settings, c.portion)}
                    </span>
                  </span>
                  <span className="block text-xs text-[var(--dim)] mt-0.5">
                    In-charge Teacher: {c.classTeacher || "Not assigned"}
                  </span>
                  <span className="flex items-end gap-2 mt-2.5">
                    <span className="font-display text-3xl font-extrabold leading-none">{c.total}</span>
                    <span className="text-xs font-bold text-[var(--dim)] pb-0.5">students</span>
                    <span className="ml-auto font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-none" style={{ color: ATT_COLORS.Present }}>
                      {c.counts.Present ?? 0}
                    </span>
                    <span className="text-xs font-bold pb-0.5" style={{ color: ATT_COLORS.Present }}>present</span>
                  </span>
                  <span className="grid grid-cols-5 gap-1 mt-3 text-center">
                    {ATT_STATUSES.map((st) => (
                      <span key={st} className="rounded-lg py-1.5 px-0.5" style={{ background: `${ATT_COLORS[st]}14` }}>
                        <strong className="block text-sm leading-tight" style={{ color: ATT_COLORS[st] }}>{c.counts[st] ?? 0}</strong>
                        <span className="block text-[9px] font-extrabold text-[var(--dim)] leading-tight">
                          {st === "Not Marked" ? "Not Marked" : st}
                        </span>
                      </span>
                    ))}
                  </span>
                  <span className="flex items-center gap-2 mt-3">
                    <span className="flex-1 h-2.5 rounded-full bg-[var(--surface2)] overflow-hidden">
                      <span className="block h-full rounded-full"
                        style={{ width: `${c.pct}%`, background: c.total && (c.counts["Not Marked"] ?? 0) === c.total ? ATT_COLORS["Not Marked"] : ATT_COLORS.Present }} />
                    </span>
                    <span className="text-xs font-extrabold">{c.total ? `${c.pct}% present` : "0 students"}</span>
                  </span>
                  <span className="block text-[11px] text-[var(--dim)] mt-2.5 leading-relaxed">
                    {c.periods.length
                      ? `${weekday} periods: ${c.periods.map((p) => `P${p.d.period} ${p.d.subject}${p.d.startTime ? ` ${p.d.startTime}` : ""}`).join(" • ")}`
                      : `No periods scheduled on ${weekday}.`}
                  </span>
                  <span className="block text-xs font-extrabold mt-2" style={{ color: settings.theme }}>
                    Tap to see who is present →
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/* ---------- Today's Periods (teacher dashboard + My Timetable) ---------- */
function TodaysPeriods({ settings, periods, onOpen }: {
  settings: Record<string, string>; periods: Rec[]; onOpen?: () => void;
}) {
  const todayName = todayDayName();
  const isSunday = todayName === "Sunday";
  const shownDay = isSunday ? "Monday" : todayName;
  const list = sortPeriods(periods.filter((r) => r.d.day === shownDay));
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const current = !isSunday ? list.find((r) => {
    const a = minutesOf(r.d.startTime); const b = minutesOf(r.d.endTime);
    return a !== null && b !== null && nowMin >= a && nowMin < b;
  }) : undefined;
  const next = !isSunday ? list.find((r) => {
    const b = minutesOf(r.d.endTime);
    const a = minutesOf(r.d.startTime);
    return (b !== null ? nowMin < b : a !== null && nowMin < a) && r.id !== current?.id;
  }) : list[0];
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-display font-extrabold flex items-center gap-2 flex-1">
          <Clock size={18} style={{ color: settings.theme }} />
          {isSunday ? "Monday's Periods (no school today)" : "Today's Periods"}
          <span className="text-xs font-bold text-[var(--dim)]">{shownDay} • {list.length} period(s)</span>
        </h3>
        {onOpen && (
          <button type="button" aria-label="Open my full timetable" onClick={onOpen}
            className="text-sm font-extrabold" style={{ color: settings.theme }}>
            My Timetable →
          </button>
        )}
      </div>
      <p className="text-xs text-[var(--dim)] mb-3">
        Assigned by Admin/Principal — new or changed periods appear here automatically with a notification.
      </p>
      {list.length === 0 ? (
        <p className="text-sm text-[var(--dim)]">
          No periods assigned for {shownDay} yet. When Admin/Principal adds your timetable, it will show here.
        </p>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {list.map((r) => {
            const isCurrent = current?.id === r.id;
            const isNext = next?.id === r.id;
            return (
              <div key={r.id}
                className={`rounded-2xl border-2 p-3 ${isCurrent || isNext ? "" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                style={isCurrent
                  ? { borderColor: settings.theme, background: "var(--surface)" }
                  : isNext ? { borderColor: "#d97706", background: "var(--surface)" } : undefined}>
                <p className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white" style={{ ...portionPillStyle(r.d.portion) }}>
                    Period {r.d.period || "?"}
                  </span>
                  {isCurrent && <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white" style={{ background: settings.theme }}>NOW</span>}
                  {isNext && !isCurrent && <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-600 text-white">NEXT</span>}
                  <span className="ml-auto text-xs font-bold text-[var(--dim)]">
                    {r.d.startTime}{r.d.endTime ? `–${r.d.endTime}` : ""}
                  </span>
                </p>
                <p className="font-display font-extrabold mt-1.5">{periodClassLabel(r.d)} • {r.d.subject}</p>
                <p className="text-xs text-[var(--dim)]">
                  {portionDisplayName(settings, r.d.portion)}{r.d.room ? ` • Room ${r.d.room}` : ""}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- Timetable: Class-wise + Teacher-wise (+ My Timetable) ----------
   Admin/Principal build the timetable either way; saving a period
   delivers it to that teacher's account automatically (server-side
   notification). A teacher only ever sees their own periods here. */
function TimetablePanel(props: {
  settings: Record<string, string>; periods: Rec[]; teachers: Rec[];
  role: string; isIndividualTeacher: boolean; currentTeacher: Rec | null;
  classOptions: string[]; allowedPortions: string[]; effectivePortion: string;
  busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void;
  focusTeacherId: number; search: string;
  onAdd: (prefill: Record<string, string>) => void;
  onEdit: (rec: Rec) => void; onDelete: (rec: Rec) => void;
  onMessageTeacher: (id: number) => void;
  onPrint: (title: string, subtitle: string, portion: string, mode: string, rows: Rec[]) => void;
}) {
  const { settings } = props;
  const isOffice = props.role === "Admin" || props.role === "Principal";
  const [tab, setTab] = useState(props.isIndividualTeacher ? "mine" : "class");
  const [portion, setPortion] = useState(
    props.effectivePortion !== "all" ? props.effectivePortion : (props.allowedPortions[0] ?? "boys"));
  const [className, setClassName] = useState(props.classOptions.includes("Class 5") ? "Class 5" : (props.classOptions[0] ?? "Class 1"));
  const [section, setSection] = useState("");
  const [teacherQuery, setTeacherQuery] = useState("");
  const [teacherId, setTeacherId] = useState(0);
  const [copyClass, setCopyClass] = useState(props.classOptions.includes("Class 6") ? "Class 6" : (props.classOptions[1] ?? "Class 2"));
  const [copySection, setCopySection] = useState("");
  const [copyFromDay, setCopyFromDay] = useState("All Week");
  const [copyToDay, setCopyToDay] = useState("Monday");
  const [copyAck, setCopyAck] = useState("");

  useEffect(() => {
    if (props.focusTeacherId) { setTeacherId(props.focusTeacherId); setTab("teacher"); }
  }, [props.focusTeacherId]);
  useEffect(() => {
    if (props.search && isOffice) {
      const match = props.teachers.find((t) =>
        (t.d.name ?? "").toLowerCase() === props.search.trim().toLowerCase());
      if (match) { setTeacherId(match.id); setTab("teacher"); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.search]);

  const ownPeriods = props.currentTeacher
    ? props.periods.filter((r) => teacherPeriodMatch(r, props.currentTeacher as Rec))
    : [];
  const classPeriods = props.periods.filter((r) =>
    normalizePortion(r.d.portion) === portion
    && (r.d.className ?? "") === className
    && (!section || !(r.d.section ?? "").trim() || (r.d.section ?? "").trim() === section));
  const shownTeachers = props.teachers.filter((t) => {
    const q = teacherQuery.trim().toLowerCase();
    return !q || `${t.d.name} ${t.d.employeeId} ${t.d.username}`.toLowerCase().includes(q);
  });
  const selectedTeacher = props.teachers.find((t) => t.id === teacherId)
    ?? shownTeachers[0] ?? props.teachers[0];
  const teacherPeriods = selectedTeacher
    ? props.periods.filter((r) => teacherPeriodMatch(r, selectedTeacher)) : [];
  const activeRows = tab === "mine" ? ownPeriods : tab === "teacher" ? teacherPeriods : classPeriods;
  const maxPeriod = Math.max(8, ...activeRows.map((r) => num(r.d.period)));
  const periodNums = Array.from({ length: maxPeriod }, (_, i) => i + 1);
  const todayName = todayDayName();

  const cellContent = (r: Rec) => (
    <>
      <span className="block font-extrabold text-[12px] leading-tight">
        {tab === "class" ? r.d.subject : `${periodClassLabel(r.d)} ${r.d.subject}`}
      </span>
      <span className="block text-[11px] opacity-85 truncate">
        {tab === "class" ? r.d.teacher : portionDisplayName(settings, r.d.portion)}
      </span>
      <span className="block text-[11px] opacity-85">
        {r.d.startTime}{r.d.endTime ? `–${r.d.endTime}` : ""}{r.d.room ? ` • ${r.d.room}` : ""}
      </span>
    </>
  );
  const renderGrid = (rows: Rec[]) => (
    <>
      <div className="wide-table-scroll hidden md:block overflow-x-auto">
        <table className="w-full text-xs" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th className="text-left p-2">Day</th>
              {periodNums.map((n) => <th key={n} className="p-2">Period {n}</th>)}
            </tr>
          </thead>
          <tbody>
            {DAYS.map((day) => (
              <tr key={day} className="border-t border-[var(--border)] align-top">
                <td className={`p-2 font-extrabold whitespace-nowrap ${day === todayName ? "" : ""}`}
                  style={day === todayName ? { color: settings.theme } : undefined}>
                  {day}{day === todayName ? " •" : ""}
                </td>
                {periodNums.map((n) => {
                  const cells = sortPeriods(rows.filter((r) => r.d.day === day && num(r.d.period) === n));
                  return (
                    <td key={n} className="p-1">
                      {cells.length ? cells.map((r) => (
                        <button key={r.id} type="button"
                          aria-label={`${day} period ${n} ${r.d.subject} ${r.d.teacher}${isOffice ? " edit" : ""}`}
                          disabled={!isOffice}
                          onClick={() => isOffice && props.onEdit(r)}
                          className="block w-full text-left rounded-lg px-2 py-1.5 text-white mb-1 disabled:opacity-100"
                          style={tab === "class" ? portionPillStyle(portion) : { background: settings.theme, color: "#fff" }}>
                          {cellContent(r)}
                        </button>
                      )) : tab === "class" && isOffice ? (
                        <button type="button" aria-label={`Add period ${day} period ${n} for ${className}`}
                          onClick={() => props.onAdd({
                            portion, className, section, day, period: String(n),
                            startTime: `${String(7 + n).padStart(2, "0")}:00`,
                            endTime: `${String(7 + n).padStart(2, "0")}:45`,
                          })}
                          className="block w-full rounded-lg bg-[var(--surface2)] px-2 py-2.5 text-center text-[var(--dim)] font-extrabold">
                          + Add
                        </button>
                      ) : (
                        <div className="rounded-lg bg-[var(--surface2)] px-2 py-2.5 text-center text-[var(--dim)]">
                          {tab === "teacher" || tab === "mine" ? "Free" : "—"}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="md:hidden grid gap-3">
        {DAYS.map((day) => {
          const dayRows = sortPeriods(rows.filter((r) => r.d.day === day));
          return (
            <div key={day}>
              <p className="font-display font-extrabold text-sm mb-1.5"
                style={day === todayName ? { color: settings.theme } : undefined}>
                {day}{day === todayName ? " (Today)" : ""} • {dayRows.length} period(s)
              </p>
              {dayRows.length === 0 ? (
                <p className="text-xs text-[var(--dim)] rounded-xl bg-[var(--surface2)] px-3 py-2">
                  {tab === "class" ? "No periods yet." : "Free day — no periods."}
                </p>
              ) : (
                <div className="grid gap-1.5">
                  {dayRows.map((r) => (
                    <button key={r.id} type="button" disabled={!isOffice}
                      aria-label={`${day} period ${r.d.period} ${r.d.subject} ${r.d.teacher}${isOffice ? " edit" : ""}`}
                      onClick={() => isOffice && props.onEdit(r)}
                      className="text-left rounded-xl px-3 py-2.5 text-white disabled:opacity-100"
                      style={tab === "class" ? portionPillStyle(portion) : { background: settings.theme, color: "#fff" }}>
                      <span className="block text-[11px] font-extrabold opacity-85">Period {r.d.period}</span>
                      {cellContent(r)}
                    </button>
                  ))}
                </div>
              )}
              {tab === "class" && isOffice && (
                <button type="button" aria-label={`Add period on ${day} for ${className}`}
                  onClick={() => props.onAdd({ portion, className, section, day })}
                  className={panelBtn + " mt-1.5"}>
                  <Plus size={14} />Add Period on {day}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );

  const copyTimetable = async () => {
    const source = classPeriods.filter((r) => copyFromDay === "All Week" || r.d.day === copyFromDay);
    if (!source.length) { props.flash("No periods to copy from the selected class/day."); return; }
    if (copyFromDay === "All Week" && copyClass === className && copySection === section) {
      props.flash("Choose a different target class or section to copy to.");
      return;
    }
    const copies: Record<string, string>[] = source.map((r) => ({
      ...r.d,
      className: copyClass, section: copySection,
      day: copyFromDay === "All Week" ? (r.d.day ?? "Monday") : copyToDay,
      updatedBy: props.role, updatedAt: new Date().toISOString(),
    }));
    const conflicts = Array.from(new Set(copies.flatMap((c) =>
      timetableConflicts(settings, c, props.periods, null))));
    if (conflicts.length && settings.timetableConflict !== "warn") {
      props.flash(`Copy blocked by conflict: ${conflicts[0]}`);
      return;
    }
    const ackKey = JSON.stringify(copies.map((c) => `${c.day}|${c.period}|${c.teacher}|${c.className}`));
    if (conflicts.length && copyAck !== ackKey) {
      setCopyAck(ackKey);
      props.flash(`Conflict warning: ${conflicts[0]} Press Copy again to copy anyway.`);
      return;
    }
    props.setBusy(true);
    try {
      await api.bulkInsert({
        items: copies.map((c) => ({ module: "timetable", data: JSON.stringify(c) })),
      });
      props.invalidate();
      setCopyAck("");
      props.flash(`Copied ${copies.length} period(s) to ${copyClass}${copySection ? `-${copySection}` : ""}. Assigned teachers have been notified.`);
    } catch { props.flash("Could not copy the timetable."); }
    finally { props.setBusy(false); }
  };

  const tabBtn = (key: string, label: string) => (
    <button key={key} type="button" aria-label={`Timetable ${label} view`} aria-pressed={tab === key}
      onClick={() => setTab(key)}
      className={`px-3.5 py-2.5 rounded-xl text-sm font-extrabold border ${tab === key ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
      style={tab === key ? { background: settings.theme } : undefined}>
      {label}
    </button>
  );

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h3 className="font-display font-extrabold text-lg flex items-center gap-2 flex-1 min-w-44">
          <Clock size={20} style={{ color: settings.theme }} />
          {props.isIndividualTeacher ? "My Timetable" : "Timetable — Class-wise & Teacher-wise"}
        </h3>
        {props.isIndividualTeacher && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white" style={{ background: settings.theme }}>
            <Link2 size={12} />Linked with Admin & Principal
          </span>
        )}
      </div>
      <p className="text-xs text-[var(--dim)] mb-3">
        {props.isIndividualTeacher
          ? "Only your periods are shown. When Admin/Principal adds, changes or removes a period, it updates here automatically and you get a notification in Messages."
          : "Build the timetable class-wise or teacher-wise. The moment you save a period, it appears in that teacher's account (Today's Periods + My Timetable) with a notification. Tap any period to edit it."}
      </p>
      {!props.isIndividualTeacher && (
        <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Timetable view tabs">
          {tabBtn("class", "Class-wise")}
          {tabBtn("teacher", "Teacher-wise")}
        </div>
      )}

      {tab === "mine" && props.isIndividualTeacher && (
        <>
          <TodaysPeriods settings={settings} periods={ownPeriods} />
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <p className="font-display font-extrabold flex-1">
              Weekly View • {ownPeriods.length} period(s)/week
            </p>
            <button type="button" className={panelBtn} aria-label="Print my timetable"
              onClick={() => props.onPrint(
                `${props.currentTeacher?.d.name ?? "Teacher"} — My Timetable`,
                `${props.currentTeacher?.d.employeeId ?? ""} • ${portionDisplayName(settings, props.currentTeacher?.d.portion)} • Session ${settings.session}`,
                normalizePortion(props.currentTeacher?.d.portion) || "boys", "teacher", ownPeriods)}>
              <Printer size={15} />Print My Timetable
            </button>
            <button type="button" className={panelBtn} aria-label="Request timetable change"
              onClick={() => props.onMessageTeacher(props.currentTeacher?.id ?? 0)}>
              <MessageSquare size={15} />Request a Change
            </button>
          </div>
          {ownPeriods.length === 0
            ? <p className="text-sm text-[var(--dim)]">No periods assigned to you yet. Admin/Principal will add your timetable here.</p>
            : renderGrid(ownPeriods)}
        </>
      )}

      {tab === "class" && !props.isIndividualTeacher && (
        <>
          <div className="flex flex-wrap gap-2 mb-3">
            <label className="text-xs font-extrabold text-[var(--dim)]">Portion
              <select aria-label="Class-wise timetable portion" className={panelInput + " block mt-1"}
                value={portion} onChange={(e) => setPortion(e.target.value)}>
                {props.allowedPortions.map((k) => (
                  <option key={k} value={k}>{portionDisplayName(settings, k)}</option>
                ))}
              </select></label>
            <label className="text-xs font-extrabold text-[var(--dim)]">Class
              <select aria-label="Class-wise timetable class" className={panelInput + " block mt-1"}
                value={className} onChange={(e) => setClassName(e.target.value)}>
                {props.classOptions.map((c) => <option key={c}>{c}</option>)}
              </select></label>
            <label className="text-xs font-extrabold text-[var(--dim)]">Section
              <select aria-label="Class-wise timetable section" className={panelInput + " block mt-1"}
                value={section} onChange={(e) => setSection(e.target.value)}>
                <option value="">All Sections</option>
                {["A", "B", "C", "D"].map((x) => <option key={x} value={x}>Section {x}</option>)}
              </select></label>
            <span className="flex-1" />
            <button type="button" className={panelBtn} aria-label="Print class timetable"
              onClick={() => props.onPrint(
                `${className}${section ? `-${section}` : ""} — Class Timetable`,
                `${portionDisplayName(settings, portion)} • Session ${settings.session}`,
                portion, "class", classPeriods)}>
              <Printer size={15} />Print Class Timetable
            </button>
            {isOffice && (
              <button type="button" aria-label={`Add period for ${className}`}
                onClick={() => props.onAdd({ portion, className, section })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-extrabold"
                style={{ background: settings.theme }}>
                <Plus size={15} />Add Period
              </button>
            )}
          </div>
          <p className="text-sm font-bold mb-2">
            {className}{section ? `-${section}` : " (All Sections)"} • {portionDisplayName(settings, portion)}
            <span className="text-[var(--dim)] font-semibold"> • {classPeriods.length} period(s)/week • tap a period to edit, tap + Add in an empty slot</span>
          </p>
          {renderGrid(classPeriods)}
          {isOffice && (
            <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5">
              <p className="font-display font-extrabold text-sm mb-1 flex items-center gap-2">
                <Copy size={16} style={{ color: settings.theme }} />Copy Timetable
              </p>
              <p className="text-xs text-[var(--dim)] mb-2.5">
                Copy this class timetable to another class, or copy one day to another day.
                Teachers keep their periods and are notified; conflicts are checked first
                ({settings.timetableConflict === "warn" ? "warn mode" : "block mode"} in Settings).
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs font-extrabold text-[var(--dim)]">Copy From
                  <select aria-label="Copy timetable from day" className={panelInput + " block mt-1 bg-[var(--surface)]"}
                    value={copyFromDay} onChange={(e) => setCopyFromDay(e.target.value)}>
                    <option>All Week</option>
                    {DAYS.map((d) => <option key={d}>{d}</option>)}
                  </select></label>
                {copyFromDay !== "All Week" && (
                  <label className="text-xs font-extrabold text-[var(--dim)]">Copy To Day
                    <select aria-label="Copy timetable to day" className={panelInput + " block mt-1 bg-[var(--surface)]"}
                      value={copyToDay} onChange={(e) => setCopyToDay(e.target.value)}>
                      {DAYS.map((d) => <option key={d}>{d}</option>)}
                    </select></label>
                )}
                <label className="text-xs font-extrabold text-[var(--dim)]">Target Class
                  <select aria-label="Copy timetable target class" className={panelInput + " block mt-1 bg-[var(--surface)]"}
                    value={copyClass} onChange={(e) => setCopyClass(e.target.value)}>
                    {props.classOptions.map((c) => <option key={c}>{c}</option>)}
                  </select></label>
                <label className="text-xs font-extrabold text-[var(--dim)]">Target Section
                  <select aria-label="Copy timetable target section" className={panelInput + " block mt-1 bg-[var(--surface)]"}
                    value={copySection} onChange={(e) => setCopySection(e.target.value)}>
                    <option value="">All Sections</option>
                    {["A", "B", "C", "D"].map((x) => <option key={x} value={x}>Section {x}</option>)}
                  </select></label>
                <button type="button" disabled={props.busy} aria-label="Copy timetable now"
                  onClick={() => void copyTimetable()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
                  style={{ background: settings.theme }}>
                  <Copy size={15} />{props.busy ? "Copying…" : "Copy Timetable"}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {tab === "teacher" && !props.isIndividualTeacher && (
        <>
          <div className="flex flex-wrap gap-2 mb-3">
            <label className="text-xs font-extrabold text-[var(--dim)] flex-1 min-w-44">Search Teacher
              <input aria-label="Search teacher for timetable" className={panelInput + " block mt-1 w-full"}
                placeholder="Name or Employee ID…" value={teacherQuery}
                onChange={(e) => setTeacherQuery(e.target.value)} /></label>
            <label className="text-xs font-extrabold text-[var(--dim)] flex-1 min-w-52">Teacher
              <select aria-label="Teacher-wise timetable teacher" className={panelInput + " block mt-1 w-full"}
                value={selectedTeacher?.id ?? ""}
                onChange={(e) => setTeacherId(Number(e.target.value))}>
                {shownTeachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.d.name} — {t.d.employeeId || "No ID"} • {portionDisplayName(settings, t.d.portion)}
                  </option>
                ))}
              </select></label>
          </div>
          {!selectedTeacher ? (
            <p className="text-sm text-[var(--dim)]">No teachers yet. Add teachers first, then assign their periods.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="flex-1 min-w-52">
                  <p className="font-display font-extrabold">
                    {selectedTeacher.d.name}
                    <span className="text-xs font-bold text-[var(--dim)]">
                      {" "}• {selectedTeacher.d.employeeId || "No Employee ID"} • {portionDisplayName(settings, selectedTeacher.d.portion)}
                      {selectedTeacher.d.username ? ` • @${selectedTeacher.d.username}` : " • No login yet"}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--dim)]">
                    {teacherPeriods.length} period(s)/week •{" "}
                    {teacherPeriods.filter((r) => r.d.day === todayName).length} today ({todayName})
                    {" "}• This exact timetable is visible in the teacher account.
                  </p>
                </div>
                <button type="button" className={panelBtn} aria-label={`Message ${selectedTeacher.d.name}`}
                  onClick={() => props.onMessageTeacher(selectedTeacher.id)}>
                  <MessageSquare size={15} />Message Teacher
                </button>
                <button type="button" className={panelBtn} aria-label="Print teacher timetable"
                  onClick={() => props.onPrint(
                    `${selectedTeacher.d.name} — Teacher Timetable`,
                    `${selectedTeacher.d.employeeId ?? ""} • ${portionDisplayName(settings, selectedTeacher.d.portion)} • Session ${settings.session}`,
                    normalizePortion(selectedTeacher.d.portion) || "boys", "teacher", teacherPeriods)}>
                  <Printer size={15} />Print Teacher Timetable
                </button>
                {isOffice && (
                  <button type="button" aria-label={`Add period for ${selectedTeacher.d.name}`}
                    onClick={() => props.onAdd({
                      portion: normalizePortion(selectedTeacher.d.portion) || portion,
                      teacher: selectedTeacher.d.name ?? "",
                      teacherId: String(selectedTeacher.id),
                      employeeId: selectedTeacher.d.employeeId ?? "",
                      subject: selectedTeacher.d.subject ?? "",
                    })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-extrabold"
                    style={{ background: settings.theme }}>
                    <Plus size={15} />Add Period for Teacher
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 mb-3" aria-label="Teacher periods per day and free periods">
                {DAYS.map((day) => {
                  const dayRows = teacherPeriods.filter((r) => r.d.day === day);
                  const occupied = new Set(dayRows.map((r) => num(r.d.period)));
                  const free = periodNums.filter((n) => !occupied.has(n));
                  return (
                    <span key={day} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold ${day === todayName ? "text-white" : "bg-[var(--surface2)]"}`}
                      style={day === todayName ? { background: settings.theme } : undefined}>
                      {day.slice(0, 3)}: {dayRows.length} period(s)
                      {free.length ? ` • Free ${free.join(", ")}` : " • No free period"}
                    </span>
                  );
                })}
              </div>
              {teacherPeriods.length === 0
                ? <p className="text-sm text-[var(--dim)]">No periods assigned to {selectedTeacher.d.name} yet. Use Add Period for Teacher — it will appear in their account immediately.</p>
                : renderGrid(teacherPeriods)}
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- Teacher accounts linked with Admin & Principal ---------- */
function TeacherAccountsPanel(props: {
  settings: Record<string, string>; teachers: Rec[]; periods: Rec[];
  messages: Rec[]; audit: Rec[]; records: Rec[];
  onMessage: (id: number) => void; onTimetable: (id: number) => void;
  onEdit: (rec: Rec) => void; onProfile: (rec: Rec) => void;
}) {
  const { settings } = props;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const todayName = todayDayName();
  const accountStatus = (t: Rec) => t.d.hasLogin !== "Yes" ? "No Login"
    : t.d.loginActive === "No" ? "Disabled" : "Active";
  const shown = props.teachers.filter((t) => {
    const q = query.trim().toLowerCase();
    const matchQ = !q || `${t.d.name} ${t.d.employeeId} ${t.d.username}`.toLowerCase().includes(q);
    const matchS = statusFilter === "All" || accountStatus(t) === statusFilter
      || portionDisplayName(settings, t.d.portion) === statusFilter;
    return matchQ && matchS;
  });
  const lastActivity = (t: Rec): { at: string; text: string } | null => {
    const name = t.d.name ?? "";
    const candidates = [
      ...props.messages.filter((m) => m.d.direction === "teacher-to-office"
        && ((m.d.teacherId && m.d.teacherId === String(t.id)) || m.d.teacherName === name))
        .map((m) => ({ at: m.d.createdAt ?? "", text: `${m.d.category || "Message"}: ${m.d.title || ""}` })),
      ...props.records.filter((r) => r.d.updatedBy === name)
        .map((r) => ({ at: r.d.updatedAt ?? "", text: `Updated ${r.module}: ${recordTitle(r)}` })),
      ...props.audit.filter((a) => (a.d.detail ?? "").includes(name))
        .map((a) => ({ at: a.d.at ?? "", text: `${a.d.action} ${a.d.module}` })),
    ].filter((x) => x.at).sort((a, b) => b.at.localeCompare(a.at));
    return candidates[0] ?? null;
  };
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-display font-extrabold text-lg flex items-center gap-2 flex-1 min-w-52">
          <Link2 size={20} style={{ color: settings.theme }} />
          Teacher Accounts — Linked with Admin & Principal
        </h3>
        <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
          {props.teachers.filter((t) => accountStatus(t) === "Active").length} active login(s)
        </span>
        <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
          {props.messages.filter((m) => m.d.requestStatus === "Pending").length} pending request(s)
        </span>
      </div>
      <p className="text-xs text-[var(--dim)] mb-3">
        Every teacher account is connected to Admin/Principal: timetable periods, class assignments
        and messages you send reach the teacher automatically, and their attendance marking, marks,
        homework, leave and messages are visible to you here.
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        <input aria-label="Search teacher accounts" placeholder="Search name, Employee ID or username…"
          className={panelInput + " flex-1 min-w-44"} value={query}
          onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Filter teacher accounts" className={panelInput} value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}>
          {["All", "Active", "Disabled", "No Login",
            ...PORTIONS.map((x) => portionDisplayName(settings, x.key))].map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-[var(--dim)]">No teacher accounts match. Add a teacher below to create a linked account.</p>
      ) : (
        <div className="grid gap-2">
          {shown.map((t) => {
            const periods = props.periods.filter((r) => teacherPeriodMatch(r, t));
            const msgs = props.messages.filter((m) =>
              (m.d.teacherId && m.d.teacherId === String(t.id)) || m.d.teacherName === t.d.name);
            const unread = msgs.filter((m) => m.d.direction === "teacher-to-office" && m.d.status === "Unread").length;
            const pending = msgs.filter((m) => m.d.requestStatus === "Pending").length;
            const activity = lastActivity(t);
            const teaching = Array.from(new Set([
              ...parseTeaching(t.d),
              ...periods.map((r) => `${normalizePortion(r.d.portion)}|${r.d.className}|${r.d.section ?? ""}|${r.d.subject}`),
            ])).filter((e) => parseTeaching({ teachingAssignments: JSON.stringify([e]) }).length);
            return (
              <div key={t.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => props.onProfile(t)}
                    aria-label={`View ${t.d.name}, ${parseInCharge(t.d).length ? parseInCharge(t.d).map(inChargeTileLabel).join(", ") : "no in-charge class"}`}
                    className="flex items-center gap-3 text-left flex-1 min-w-44">
                    <span className="w-12 h-12 rounded-full grid place-items-center text-white font-display font-extrabold shadow shrink-0"
                      style={{ background: portionLight(t.d.portion), color: portionColor(t.d.portion), border: `1px solid ${portionBorder(t.d.portion)}` }} aria-hidden="true">
                      {initialsOf(t.d.name ?? "?")}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-display font-extrabold">{t.d.name}</span>
                      <span className="flex flex-wrap gap-1 mt-1">
                        {parseInCharge(t.d).length ? parseInCharge(t.d).map((e) => (
                          <span key={e} className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white"
                            style={{ ...portionPillStyle(e.split("|")[0]) }}>
                            {inChargeTileLabel(e)}
                          </span>
                        )) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-900">
                            No in-charge class yet
                          </span>
                        )}
                      </span>
                      <span className="block text-xs font-bold text-[var(--dim)] mt-1">
                        {t.d.employeeId || "No Employee ID"}{t.d.username ? ` • @${t.d.username}` : ""}
                        {" "}• {portionDisplayName(settings, t.d.portion)}
                      </span>
                    </span>
                  </button>
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${accountStatus(t) === "Active" ? "bg-emerald-100 text-emerald-800" : accountStatus(t) === "Disabled" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>
                    {accountStatus(t) === "Active" ? "● Login Active" : accountStatus(t)}
                  </span>
                  {unread > 0 && <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-red-600 text-white">{unread} unread</span>}
                  {pending > 0 && <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-amber-600 text-white">{pending} pending</span>}
                </div>
                <p className="text-xs text-[var(--dim)] mt-1.5 leading-relaxed">
                  In-charge: {parseInCharge(t.d).length
                    ? parseInCharge(t.d).map((e) => inChargeLabel(settings, e)).join(", ")
                    : "No class assigned"}
                  <br />Teaches: {teaching.length
                    ? teaching.map((e) => teachingLabel(settings, e)).join(", ")
                    : "No teaching class assigned"}
                  <br />Timetable: {periods.length} period(s)/week
                  {" "}• {periods.filter((r) => r.d.day === todayName).length} today
                  {activity ? <> • Last activity: {formatDateTime(activity.at)} — {activity.text}</> : " • No activity yet"}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  <button type="button" className={panelBtn} aria-label={`Message ${t.d.name}`}
                    onClick={() => props.onMessage(t.id)}>
                    <MessageSquare size={14} />Message
                  </button>
                  <button type="button" className={panelBtn} aria-label={`Timetable of ${t.d.name}`}
                    onClick={() => props.onTimetable(t.id)}>
                    <Clock size={14} />Timetable
                  </button>
                  <button type="button" className={panelBtn} aria-label={`Edit account of ${t.d.name}`}
                    onClick={() => props.onEdit(t)}>
                    <Pencil size={14} />Edit Account / Classes
                  </button>
                  <button type="button" className={panelBtn} aria-label={`Profile of ${t.d.name}`}
                    onClick={() => props.onProfile(t)}>
                    <UserRound size={14} />Profile & Activity
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- Users: office users (Admin only) ----------
   Admin adds office users here — name, username, password, role
   (Admin / Principal / Accountant / Reception), active on/off.
   Every active office user automatically appears as a tile on the
   login screen and signs in with that role's permissions. The four
   default office users are listed too (rename / reset password /
   turn off; they cannot be deleted). Teachers are added from
   Teachers → Add Teacher and appear here + on the login screen with
   their in-charge class label. Passwords are hashed on the server
   and never shown. */
function OfficeUsersPanel(props: {
  settings: Record<string, string>; busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void; teachers: Rec[];
  go: (v: string, s?: string) => void; onProfile: (rec: Rec) => void;
}) {
  const { settings } = props;
  const usersQ = useQuery({ queryKey: ["office-users"], queryFn: () => api.listOfficeUsers({}) });
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDefault, setEditingDefault] = useState(false);
  const [form, setForm] = useState({ name: "", username: "", role: "Coordinator", portion: "", active: "Yes", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const users = usersQ.data?.users ?? [];
  const teacherTiles = props.teachers.filter((t) => t.d.username && t.d.hasLogin === "Yes"
    && t.d.loginActive !== "No" && t.d.status !== "Left");
  const openAdd = () => {
    setEditingId(null); setEditingDefault(false);
    setForm({ name: "", username: "", role: "Coordinator", portion: "", active: "Yes", password: "" });
    setShowPassword(false); setFormError(""); setFormOpen(true);
  };
  const openEdit = (u: (typeof users)[number]) => {
    setEditingId(u.id); setEditingDefault(u.isDefault);
    setForm({ name: u.name, username: u.username, role: u.role, portion: normalizePortion(u.portion), active: u.active ? "Yes" : "No", password: "" });
    setShowPassword(false); setFormError(""); setFormOpen(true);
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setFormError("Enter the user's name."); return; }
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(form.username.trim())) {
      setFormError("Username must be 3-40 characters: letters, numbers, dot, dash or underscore.");
      return;
    }
    if (!editingId && form.password.length < 6) {
      setFormError("Set a password of at least 6 characters for the new user.");
      return;
    }
    if (form.password && form.password.length < 6) {
      setFormError("Password must be at least 6 characters.");
      return;
    }
    props.setBusy(true);
    try {
      await api.saveOfficeUser({
        id: editingId, name: form.name.trim(), username: form.username.trim(),
        role: form.role as "Admin" | "Principal" | "Vice Principal"
          | "Coordinator" | "Accountant" | "Reception",
        portion: form.portion as
          "" | "boys" | "girls" | "shared",
        active: form.active === "Yes", password: form.password,
      });
      props.invalidate();
      setFormOpen(false);
      props.flash(editingId
        ? `${form.name.trim()} (${form.role}) updated${form.password ? " — password reset" : ""}. Their login tile is updated.`
        : `${form.name.trim()} added as ${form.role}. Their tile now appears on the login screen — they sign in by clicking their name and entering their password.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save this user.");
    } finally { props.setBusy(false); }
  }
  return (
    <section>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex-1">Users
          <span className="text-sm font-semibold text-[var(--dim)] ml-2">
            {users.filter((u) => u.active).length} active office user(s) • {teacherTiles.length} teacher login(s)
          </span>
        </h2>
        <button type="button" disabled={props.busy} onClick={openAdd} aria-label="Add office user"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-extrabold shadow disabled:opacity-50"
          style={{ background: settings.theme }}>
          <UserPlus size={16} />Add Office User
        </button>
      </div>
      <p className="text-sm text-[var(--dim)] mb-4 leading-relaxed">
        Admin creates and assigns every role here: Admin, Principal, Vice Principal,
        Coordinator, Accountant and Reception — with portion, username and password. Every active
        user automatically appears as a tile on the login screen with their role label — click the
        name, enter the password, and that role&apos;s dashboard opens. The Coordinator sees both
        portions unless you assign one portion. Teachers are added from Teachers → Add Teacher with their
        in-charge class (for example Class 7 In-charge); their tile then appears on the login
        screen automatically too.
      </p>

      {formOpen && (
        <form onSubmit={submit} className="bg-[var(--surface)] border-2 rounded-[1.75rem] p-5 mb-5 shadow-lg" style={{ borderColor: settings.theme }}>
          <h3 className="font-display font-extrabold text-lg mb-3 flex items-center gap-2">
            <ShieldCheck size={19} style={{ color: settings.theme }} />
            {editingId ? `Edit User — ${form.name || form.username}` : "Add New Office User"}
          </h3>
          <div className="grid sm:grid-cols-2 gap-5">
            <label className="text-xs font-bold text-[var(--dim)]">Full Name
              <input {...FIELDS.saveOfficeUser.name} aria-label="Office user name" className={panelInput + " w-full mt-1"} value={form.name}
                placeholder="e.g. Muhammad Ubaid"
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((f) => ({
                    ...f, name,
                    username: !editingId && !f.username ? suggestUsername(name, new Set(users.map((u) => u.username.toLowerCase()))) : f.username,
                  }));
                }} /></label>
            <label className="text-xs font-bold text-[var(--dim)]">Username (unique, used on login tile)
              <input {...FIELDS.saveOfficeUser.username} aria-label="Office user username" className={panelInput + " w-full mt-1"} value={form.username}
                placeholder="e.g. ubaid.admin" disabled={editingDefault}
                onChange={(e) => setForm({ ...form, username: e.target.value })} />
              {editingDefault && <span className="block mt-1 font-semibold">Default user — username cannot be changed.</span>}
            </label>
            <label className="text-xs font-bold text-[var(--dim)]">Role
              <select aria-label="Office user role" className={panelInput + " w-full mt-1"} value={form.role}
                disabled={editingDefault}
                onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {OFFICE_ROLE_LIST.map((r) => <option key={r}>{r}</option>)}
              </select>
              <span className="block mt-1 font-semibold">{ROLES[form.role]?.desc}</span>
            </label>
            <label className="text-xs font-bold text-[var(--dim)]">Portion
              <select aria-label="Office user portion" className={panelInput + " w-full mt-1"}
                value={form.portion}
                onChange={(e) => setForm({ ...form, portion: e.target.value })}>
                <option value="">All Portions (role default)</option>
                {PORTIONS.map((x) => (
                  <option key={x.key} value={x.key}>{portionDisplayName(settings, x.key)}</option>
                ))}
                <option value="shared">Shared (All Portions)</option>
              </select>
              <span className="block mt-1 font-semibold">
                {form.role === "Coordinator" ? "Coordinator sees both portions, or pick one portion to limit them to that wing." : "Optional: limit this user to one portion/wing."}
              </span>
            </label>
            <label className="text-xs font-bold text-[var(--dim)]">Login Active
              <select aria-label="Office user active" className={panelInput + " w-full mt-1"} value={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.value })}>
                <option>Yes</option><option>No</option>
              </select>
              <span className="block mt-1 font-semibold">Off = tile hidden from login screen and sign-in blocked.</span>
            </label>
            <label className="text-xs font-bold text-[var(--dim)] sm:col-span-2">
              {editingId ? "Reset Password (leave blank to keep current)" : "Password"}
              <span className="flex gap-1.5 mt-1">
                <input {...FIELDS.saveOfficeUser.password} aria-label="Office user password" type={showPassword ? "text" : "password"}
                  autoComplete="new-password" className={panelInput + " flex-1"} value={form.password}
                  placeholder={editingId ? "Leave blank to keep current password" : "At least 6 characters"}
                  onChange={(e) => setForm({ ...form, password: e.target.value })} />
                <button type="button" className={panelBtn} aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
                <button type="button" className={panelBtn} aria-label="Generate password"
                  onClick={() => { setForm({ ...form, password: generatePassword() }); setShowPassword(true); }}>
                  Generate
                </button>
              </span>
              <span className="block mt-1 font-semibold">Stored hashed on the server and never shown again. Note it now and give it to the user.</span>
            </label>
          </div>
          {formError && <p role="alert" className="text-sm font-semibold text-red-600 mt-3">{formError}</p>}
          <div className="flex flex-wrap gap-2 mt-4">
            <button type="submit" disabled={props.busy} aria-label={editingId ? "Save office user changes" : "Save new office user"}
              className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-white text-sm font-extrabold shadow disabled:opacity-50"
              style={{ background: settings.theme }}>
              <CheckCircle2 size={16} />{props.busy ? "Saving…" : editingId ? "Save User" : "Add User"}
            </button>
            <button type="button" className={panelBtn} aria-label="Cancel user form" onClick={() => setFormOpen(false)}>
              <X size={15} />Cancel
            </button>
          </div>
        </form>
      )}

      <h3 className="font-display font-extrabold text-base flex items-center gap-2 mb-2.5">
        <ShieldCheck size={18} style={{ color: settings.theme }} />Office Users — All Roles (Admin assigns)
      </h3>
      {usersQ.isPending ? (
        <p className="text-sm text-[var(--dim)] mb-5">Loading users…</p>
      ) : usersQ.error ? (
        <p role="alert" className="text-sm font-semibold text-red-600 mb-5">
          Could not load office users. Only the school system owner account can manage users —
          sign in with the owner account, then open Users again.
        </p>
      ) : users.length === 0 ? (
        <p className="text-sm text-[var(--dim)] mb-5">No office users found. Add the first one above.</p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-2.5 mb-6">
          {users.map((u) => (
            <div key={u.id} className="rounded-[1.5rem] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="w-14 h-14 rounded-full grid place-items-center text-white font-display text-lg font-extrabold shadow shrink-0"
                  style={{ background: `linear-gradient(135deg, ${OFFICE_ROLE_COLORS[u.role] ?? settings.theme}, var(--gold))` }} aria-hidden="true">
                  {initialsOf(u.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display font-extrabold leading-tight truncate">{u.name}</p>
                  <p className="flex flex-wrap gap-1 mt-1">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white"
                      style={{ background: OFFICE_ROLE_COLORS[u.role] ?? settings.theme }}>{u.role}</span>
                    {u.isDefault && <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[var(--surface2)] text-[var(--dim)]">Default</span>}
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${u.active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                      {u.active ? "● Login Active" : "Login Off"}
                    </span>
                  </p>
                  <p className="text-[11px] font-bold text-[var(--dim)] mt-1">@{u.username}{normalizePortion(u.portion) ? ` • ${portionDisplayName(settings, u.portion)}` : ""} • {ROLES[u.role]?.desc}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                <button type="button" className={panelBtn} aria-label={`Edit user ${u.name}`} onClick={() => openEdit(u)}>
                  <Pencil size={14} />Edit
                </button>
                <button type="button" className={panelBtn} aria-label={`Reset password of ${u.name}`} onClick={() => openEdit(u)}>
                  <KeyRound size={14} />Reset Password
                </button>
                {!u.isDefault && (confirmDeleteId === u.id ? (
                  <>
                    <button type="button" disabled={props.busy} aria-label={`Confirm delete user ${u.name}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 text-white text-sm font-extrabold disabled:opacity-50"
                      onClick={async () => {
                        props.setBusy(true);
                        try {
                          await api.deleteOfficeUser({ id: u.id });
                          props.invalidate(); setConfirmDeleteId("");
                          props.flash(`${u.name} (${u.role}) deleted. Their login tile is removed.`);
                        } catch (err) {
                          props.flash(err instanceof Error ? err.message : "Could not delete this user.");
                        } finally { props.setBusy(false); }
                      }}>
                      <Trash2 size={14} />Confirm Delete
                    </button>
                    <button type="button" className={panelBtn} aria-label="Cancel delete" onClick={() => setConfirmDeleteId("")}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button type="button" className={panelBtn + " text-red-600"} aria-label={`Delete user ${u.name}`}
                    onClick={() => setConfirmDeleteId(u.id)}>
                    <Trash2 size={14} />Delete
                  </button>
                ))}
                {u.isDefault && <span className="text-[11px] font-bold text-[var(--dim)] self-center">Default user — cannot be deleted, turn Login Active off instead.</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      <h3 className="font-display font-extrabold text-base flex items-center gap-2 mb-2.5">
        <GraduationCap size={18} style={{ color: settings.theme }} />Teacher Logins — click a teacher to see their classes
      </h3>
      {teacherTiles.length === 0 ? (
        <div className="rounded-[1.5rem] border border-dashed border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-bold">No teacher logins yet</p>
          <p className="text-xs text-[var(--dim)] mt-1 mb-3 leading-relaxed">
            Add a new teacher with their in-charge class, username and password — their tile
            (for example &quot;Class 7 In-charge&quot;) then appears on the login screen automatically.
          </p>
          <button type="button" className={panelBtn} aria-label="Open teachers to add a teacher"
            onClick={() => props.go("teachers")}>
            <UserPlus size={15} />Open Teachers — Add Teacher
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-2.5">
          {teacherTiles.map((t) => {
            const entries = parseInCharge(t.d);
            return (
              <button key={t.id} type="button"
                aria-label={`View ${t.d.name}, ${entries.length ? entries.map(inChargeTileLabel).join(", ") : "no in-charge class"}`}
                onClick={() => props.onProfile(t)}
                className="flex items-start gap-3 text-left rounded-[1.5rem] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm transition hover:shadow-md active:scale-[0.99]">
                <span className="w-14 h-14 rounded-full grid place-items-center text-white font-display text-lg font-extrabold shadow shrink-0"
                  style={{ background: portionLight(t.d.portion), color: portionColor(t.d.portion), border: `1px solid ${portionBorder(t.d.portion)}` }} aria-hidden="true">
                  {initialsOf(t.d.name ?? "?")}
                </span>
                <span className="min-w-0">
                  <span className="block font-display font-extrabold leading-tight">{t.d.name}</span>
                  <span className="flex flex-wrap gap-1 mt-1.5">
                    {entries.length ? entries.map((e) => (
                      <span key={e} className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white"
                        style={{ ...portionPillStyle(e.split("|")[0]) }}>
                        {inChargeTileLabel(e)}
                      </span>
                    )) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-900">
                        No in-charge class yet
                      </span>
                    )}
                  </span>
                  <span className="block text-[11px] font-bold text-[var(--dim)] mt-1.5">
                    @{t.d.username} • {portionDisplayName(settings, t.d.portion)}
                    {t.d.employeeId ? ` • ${t.d.employeeId}` : ""}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-4">
        <button type="button" className={panelBtn} aria-label="Open teachers module" onClick={() => props.go("teachers")}>
          <Users size={15} />Add / Edit Teachers & Their In-charge Classes
        </button>
      </div>
    </section>
  );
}

/* ---------- Messages & Requests (Admin/Principal <-> Teacher) ---------- */
function MessagesPanel(props: {
  settings: Record<string, string>; role: string; isIndividualTeacher: boolean;
  currentTeacher: Rec | null; teachers: Rec[]; messages: Rec[]; notifications: Rec[];
  busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void;
  initialTeacherId: number; search: string;
  go: (v: string, s?: string) => void;
}) {
  const { settings } = props;
  const isOffice = ["Admin", "Principal", "Vice Principal",
    ...COORDINATOR_ROLES, "Accountant", "Reception"].includes(props.role);
  const isLimitedOffice = props.role === "Accountant" || props.role === "Reception";
  const [filter, setFilter] = useState("All");
  const [selectedThread, setSelectedThread] = useState("");
  const [reply, setReply] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [composeOpen, setComposeOpen] = useState(Boolean(props.initialTeacherId));
  const [audience, setAudience] = useState("one");
  const [audiencePortion, setAudiencePortion] = useState("boys");
  const [selectedTeachers, setSelectedTeachers] = useState<Set<number>>(
    () => new Set(props.initialTeacherId ? [props.initialTeacherId] : []));
  const [teacherQuery, setTeacherQuery] = useState("");
  const [category, setCategory] = useState(isOffice ? "Message" : "General Message");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [composeError, setComposeError] = useState("");

  useEffect(() => {
    if (props.initialTeacherId && isOffice) {
      setSelectedTeachers(new Set([props.initialTeacherId]));
      setAudience("one");
      setComposeOpen(true);
    }
  }, [props.initialTeacherId, isOffice]);

  const threads = (() => {
    const map = new Map<string, Rec[]>();
    props.messages.forEach((m) => {
      const key = m.d.threadId || String(m.id);
      map.set(key, [...(map.get(key) ?? []), m]);
    });
    return Array.from(map.entries()).map(([key, msgs]) => {
      const sorted = [...msgs].sort((a, b) =>
        (a.d.createdAt ?? "").localeCompare(b.d.createdAt ?? "") || a.id - b.id);
      const first = sorted[0] as Rec;
      const latest = sorted[sorted.length - 1] as Rec;
      const unread = sorted.filter((m) => m.d.status === "Unread"
        && (isOffice ? m.d.direction === "teacher-to-office" : m.d.direction === "office-to-teacher")).length;
      const pending = sorted.find((m) => m.d.requestStatus === "Pending");
      const request = sorted.find((m) => m.d.requestStatus);
      return { key, msgs: sorted, first, latest, unread, pending, request };
    }).sort((a, b) => (b.latest.d.createdAt ?? "").localeCompare(a.latest.d.createdAt ?? "")
      || b.latest.id - a.latest.id);
  })();
  const shownThreads = threads.filter((t) => {
    const q = props.search.trim().toLowerCase();
    const matchQ = !q || `${t.first.d.teacherName} ${t.first.d.title} ${t.msgs.map((m) => m.d.body).join(" ")}`
      .toLowerCase().includes(q);
    if (!matchQ) return false;
    if (filter === "Unread") return t.unread > 0;
    if (filter === "Requests") return Boolean(t.request);
    if (filter === "Pending") return Boolean(t.pending);
    return true;
  });
  const activeThread = threads.find((t) => t.key === selectedThread);
  const unreadNotifications = props.notifications.filter((n) => n.d.status === "Unread");
  const sortedNotifications = [...props.notifications].sort((a, b) =>
    (b.d.createdAt ?? "").localeCompare(a.d.createdAt ?? "") || b.id - a.id);

  const markThreadRead = async (threadKey: string) => {
    const unread = props.messages.filter((m) => (m.d.threadId || String(m.id)) === threadKey
      && m.d.status === "Unread"
      && (isOffice ? m.d.direction === "teacher-to-office" : m.d.direction === "office-to-teacher"));
    if (!unread.length) return;
    try {
      for (const m of unread) {
        await api.saveRecord({
          id: m.id, module: "messages",
          data: JSON.stringify({ ...m.d, status: "Read", readAt: new Date().toISOString() }),
        });
      }
      props.invalidate();
    } catch { /* reading must never block the inbox */ }
  };
  const openThread = (key: string) => {
    setSelectedThread(key);
    setReply(""); setDecisionNote("");
    void markThreadRead(key);
  };

  const recipients = (): Rec[] => {
    if (audience === "all") return props.teachers.filter((t) => t.d.status !== "Left");
    if (audience === "portion") {
      return props.teachers.filter((t) => t.d.status !== "Left"
        && normalizePortion(t.d.portion) === audiencePortion);
    }
    return props.teachers.filter((t) => selectedTeachers.has(t.id));
  };

  const sendOfficeMessage = async () => {
    const list = recipients();
    if (!list.length) { setComposeError("Select at least one teacher to send to."); return; }
    if (!title.trim() || !body.trim()) { setComposeError("Write a title and message first."); return; }
    setComposeError("");
    props.setBusy(true);
    try {
      const stamp = Date.now();
      await api.bulkInsert({
        items: list.map((t, i) => ({
          module: "messages",
          data: JSON.stringify({
            portion: normalizePortion(t.d.portion) || "boys",
            direction: "office-to-teacher", category,
            teacherId: String(t.id), teacherName: t.d.name ?? "",
            username: t.d.username ?? "", employeeId: t.d.employeeId ?? "",
            fromRole: props.role, fromName: props.role,
            title: title.trim(), body: body.trim(),
            status: "Unread", requestStatus: "",
            threadId: `msg-${stamp}-${t.id}-${i}`,
            createdAt: new Date().toISOString(), readAt: "", ackAt: "",
            audienceLabel: audience === "all" ? "All Teachers"
              : audience === "portion" ? portionDisplayName(settings, audiencePortion)
              : list.length > 1 ? `${list.length} selected teachers` : "One teacher",
            updatedBy: props.role, updatedAt: new Date().toISOString(),
          }),
        })),
      });
      props.invalidate();
      setTitle(""); setBody(""); setComposeOpen(false);
      props.flash(list.length === 1
        ? `Message sent to ${list[0]?.d.name}. It is now in their account with a notification.`
        : `Message sent to ${list.length} teachers. Each teacher sees it in their own account.`);
    } catch { setComposeError("Could not send the message. Please try again."); }
    finally { props.setBusy(false); }
  };

  const sendTeacherMessage = async () => {
    const t = props.currentTeacher;
    if (!t) return;
    if (!title.trim() || !body.trim()) { setComposeError("Write a title and message first."); return; }
    setComposeError("");
    props.setBusy(true);
    try {
      await api.saveRecord({
        id: null, module: "messages",
        data: JSON.stringify({
          portion: normalizePortion(t.d.portion) || "boys",
          direction: "teacher-to-office", category,
          teacherId: String(t.id), teacherName: t.d.name ?? "",
          username: t.d.username ?? "", employeeId: t.d.employeeId ?? "",
          fromRole: "Teacher", fromName: t.d.name ?? "",
          title: title.trim(), body: body.trim(),
          status: "Unread",
          requestStatus: REQUEST_CATEGORIES.includes(category) ? "Pending" : "",
          threadId: `msg-${Date.now()}-${t.id}`,
          createdAt: new Date().toISOString(), readAt: "", ackAt: "",
          audienceLabel: "Admin & Principal",
          updatedBy: t.d.name ?? "Teacher", updatedAt: new Date().toISOString(),
        }),
      });
      props.invalidate();
      setTitle(""); setBody(""); setComposeOpen(false);
      props.flash(REQUEST_CATEGORIES.includes(category)
        ? "Request sent to Admin & Principal. You will see their reply and decision here."
        : "Message sent to Admin & Principal.");
    } catch { setComposeError("Could not send. Please try again."); }
    finally { props.setBusy(false); }
  };

  const sendReply = async () => {
    if (!activeThread || !reply.trim()) return;
    const first = activeThread.first;
    props.setBusy(true);
    try {
      await api.saveRecord({
        id: null, module: "messages",
        data: JSON.stringify({
          portion: first.d.portion ?? "boys",
          direction: isOffice ? "office-to-teacher" : "teacher-to-office",
          category: "Reply",
          teacherId: first.d.teacherId ?? "", teacherName: first.d.teacherName ?? "",
          username: first.d.username ?? "", employeeId: first.d.employeeId ?? "",
          fromRole: isOffice ? props.role : "Teacher",
          fromName: isOffice ? props.role : (props.currentTeacher?.d.name ?? "Teacher"),
          title: `Re: ${first.d.title || "Message"}`, body: reply.trim(),
          status: "Unread", requestStatus: "",
          threadId: activeThread.key,
          createdAt: new Date().toISOString(), readAt: "", ackAt: "",
          updatedBy: isOffice ? props.role : (props.currentTeacher?.d.name ?? "Teacher"),
          updatedAt: new Date().toISOString(),
        }),
      });
      props.invalidate();
      setReply("");
      props.flash(isOffice ? "Reply sent to the teacher account." : "Reply sent to Admin & Principal.");
    } catch { props.flash("Could not send the reply."); }
    finally { props.setBusy(false); }
  };

  const decideRequest = async (decision: "Approved" | "Rejected") => {
    const request = activeThread?.pending;
    if (!activeThread || !request) return;
    props.setBusy(true);
    try {
      await api.saveRecord({
        id: request.id, module: "messages",
        data: JSON.stringify({
          ...request.d, requestStatus: decision, status: "Read",
          readAt: request.d.readAt || new Date().toISOString(),
          decisionBy: props.role, decisionAt: new Date().toISOString(),
          decisionNote: decisionNote.trim(),
          updatedBy: props.role, updatedAt: new Date().toISOString(),
        }),
      });
      await api.saveRecord({
        id: null, module: "messages",
        data: JSON.stringify({
          portion: request.d.portion ?? "boys",
          direction: "office-to-teacher", category: "Request Decision",
          teacherId: request.d.teacherId ?? "", teacherName: request.d.teacherName ?? "",
          username: request.d.username ?? "", employeeId: request.d.employeeId ?? "",
          fromRole: props.role, fromName: props.role,
          title: `${request.d.category || "Request"} ${decision.toLowerCase()}: ${request.d.title || ""}`,
          body: decisionNote.trim()
            || (decision === "Approved"
              ? "Your request has been approved by Admin/Principal. Thank you."
              : "Your request could not be approved this time. Please contact Admin/Principal for details."),
          status: "Unread", requestStatus: "",
          threadId: activeThread.key,
          createdAt: new Date().toISOString(), readAt: "", ackAt: "",
          updatedBy: props.role, updatedAt: new Date().toISOString(),
        }),
      });
      props.invalidate();
      setDecisionNote("");
      props.flash(`Request ${decision.toLowerCase()} — the teacher has been notified in their account.`);
    } catch { props.flash("Could not save the decision."); }
    finally { props.setBusy(false); }
  };

  const acknowledge = async (m: Rec) => {
    props.setBusy(true);
    try {
      await api.saveRecord({
        id: m.id, module: "messages",
        data: JSON.stringify({
          ...m.d, status: "Read", readAt: m.d.readAt || new Date().toISOString(),
          ackAt: new Date().toISOString(),
          updatedBy: props.currentTeacher?.d.name ?? "Teacher",
          updatedAt: new Date().toISOString(),
        }),
      });
      props.invalidate();
      props.flash("Acknowledged — Admin/Principal can see that you received it.");
    } catch { props.flash("Could not acknowledge."); }
    finally { props.setBusy(false); }
  };

  const markNotificationRead = async (n: Rec) => {
    if (n.d.status !== "Unread") return;
    try {
      await api.saveRecord({
        id: n.id, module: "notifications",
        data: JSON.stringify({ ...n.d, status: "Read", readAt: new Date().toISOString() }),
      });
      props.invalidate();
    } catch { /* ignore */ }
  };
  const markAllNotificationsRead = async () => {
    props.setBusy(true);
    try {
      for (const n of unreadNotifications) {
        await api.saveRecord({
          id: n.id, module: "notifications",
          data: JSON.stringify({ ...n.d, status: "Read", readAt: new Date().toISOString() }),
        });
      }
      props.invalidate();
      props.flash("All notifications marked as read.");
    } catch { props.flash("Could not update notifications."); }
    finally { props.setBusy(false); }
  };

  if (!isOffice && !props.isIndividualTeacher) {
    return (
      <section>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight mb-2 flex items-center gap-2">
          <MessageSquare size={22} />Messages & Requests
        </h2>
        <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-8 text-center">
          <p className="font-display font-bold">Teacher messages need an individual teacher account</p>
          <p className="text-sm text-[var(--dim)] mt-1">
            Sign in with your own teacher username/password (given by Principal/Admin), or as
            Admin/Principal, to use the linked inbox.
          </p>
        </div>
      </section>
    );
  }

  const composeTeachers = props.teachers.filter((t) => t.d.status !== "Left")
    .filter((t) => {
      const q = teacherQuery.trim().toLowerCase();
      return !q || `${t.d.name} ${t.d.employeeId} ${t.d.username}`.toLowerCase().includes(q);
    });

  return (
    <section>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2 flex-1 min-w-52">
          <MessageSquare size={22} style={{ color: settings.theme }} />
          {isOffice ? "Messages & Teacher Requests" : "Messages from Admin & Principal"}
        </h2>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white" style={{ background: settings.theme }}>
          <Link2 size={12} />
          {isOffice ? "Every account is linked in its allowed scope" : "Linked with Admin & Principal"}
        </span>
        {unreadNotifications.length > 0 && (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-red-600 text-white">
            {unreadNotifications.length} new notification(s)
          </span>
        )}
        <button type="button" aria-label={isOffice ? "Compose message to teachers" : "Compose message to Admin and Principal"}
          onClick={() => setComposeOpen(!composeOpen)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-white text-sm font-extrabold"
          style={{ background: settings.theme }}>
          <Send size={15} />{composeOpen ? "Close" : isOffice ? "Message Teachers" : "Message Admin / Principal"}
        </button>
      </div>
      <p className="text-sm text-[var(--dim)] mb-3">
        {isLimitedOffice
          ? `Message teachers directly from the ${props.role} desk. You see only the conversations you started and their replies — teacher requests to Admin/Principal stay with leadership.`
          : isOffice
          ? "Send a message, notice or instruction to one teacher, selected teachers, a whole portion, or all teachers. Teacher requests (leave, class issue, timetable change) arrive here for reply or approve/reject."
          : "Notices and instructions from Admin/Principal arrive here. You can reply, acknowledge, or send a leave / class issue / timetable change request."}
        {" "}Messages stay inside this system.
      </p>

      {sortedNotifications.length > 0 && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <h3 className="font-display font-extrabold flex items-center gap-2 flex-1">
              <BellRing size={17} style={{ color: settings.theme }} />Notifications
              {unreadNotifications.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-extrabold">
                  {unreadNotifications.length} unread
                </span>
              )}
            </h3>
            {unreadNotifications.length > 0 && (
              <button type="button" disabled={props.busy} className={panelBtn}
                aria-label="Mark all notifications read"
                onClick={() => void markAllNotificationsRead()}>
                <CheckCheck size={15} />Mark All Read
              </button>
            )}
          </div>
          <div className="grid gap-1.5 max-h-64 overflow-y-auto pr-1">
            {sortedNotifications.slice(0, 20).map((n) => (
              <button key={n.id} type="button" aria-label={`Notification: ${n.d.title}`}
                onClick={() => {
                  void markNotificationRead(n);
                  if (n.d.kind === "timetable") props.go("timetable");
                  else if (n.d.threadId) openThread(n.d.threadId);
                }}
                className={`text-left rounded-2xl border px-3.5 py-2.5 ${n.d.status === "Unread" ? "border-transparent bg-[var(--surface2)]" : "border-[var(--border)] opacity-75"}`}
                style={n.d.status === "Unread" ? { boxShadow: `inset 3px 0 0 ${settings.theme}` } : undefined}>
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm flex-1 min-w-40">{n.d.title}</strong>
                  {n.d.status === "Unread" && (
                    <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">NEW</span>
                  )}
                  <span className="text-[11px] text-[var(--dim)]">{formatDateTime(n.d.createdAt)}</span>
                </span>
                <span className="block text-xs text-[var(--dim)] mt-0.5">{n.d.body}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {composeOpen && (
        <div className="bg-[var(--surface)] border-2 rounded-3xl p-6 sm:p-8 mb-8" style={{ borderColor: settings.theme }}>
          <h3 className="font-display font-extrabold mb-3 flex items-center gap-2">
            <Send size={17} style={{ color: settings.theme }} />
            {isOffice ? "Send to Teacher Account(s)" : "Send to Admin & Principal"}
          </h3>
          {isOffice && (
            <>
              <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Message audience">
                {[["one", "One / Selected Teachers"], ["portion", "Whole Portion"], ["all", "All Teachers"]].map(([value, label]) => (
                  <button key={value} type="button" aria-label={`Audience ${label}`} aria-pressed={audience === value}
                    onClick={() => setAudience(value ?? "one")}
                    className={`px-3 py-2 rounded-xl text-sm font-extrabold border ${audience === value ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                    style={audience === value ? { background: settings.theme } : undefined}>
                    {label}
                  </button>
                ))}
                {audience === "portion" && (
                  <select aria-label="Message portion" className={panelInput} value={audiencePortion}
                    onChange={(e) => setAudiencePortion(e.target.value)}>
                    {PORTIONS.map((x) => (
                      <option key={x.key} value={x.key}>{portionDisplayName(settings, x.key)}</option>
                    ))}
                  </select>
                )}
              </div>
              {audience === "one" && (
                <div className="mb-3">
                  <input aria-label="Search teachers to message" placeholder="Search teacher by name or Employee ID…"
                    className={panelInput + " w-full mb-2"} value={teacherQuery}
                    onChange={(e) => setTeacherQuery(e.target.value)} />
                  <div className="grid sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-1">
                    {composeTeachers.map((t) => (
                      <label key={t.id} className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-sm font-semibold cursor-pointer">
                        <input type="checkbox" aria-label={`Message ${t.d.name}`}
                          checked={selectedTeachers.has(t.id)}
                          onChange={(e) => setSelectedTeachers((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(t.id); else next.delete(t.id);
                            return next;
                          })} />
                        <span className="flex-1 min-w-0 truncate">{t.d.name}</span>
                        <span className="text-[11px] text-[var(--dim)] shrink-0">
                          {t.d.employeeId} • {portionDisplayName(settings, t.d.portion)}
                        </span>
                      </label>
                    ))}
                    {composeTeachers.length === 0 && (
                      <p className="text-sm text-[var(--dim)]">No teachers found. Add teachers first.</p>
                    )}
                  </div>
                  <p className="text-xs font-bold mt-1.5" style={{ color: settings.theme }}>
                    {selectedTeachers.size} teacher(s) selected
                  </p>
                </div>
              )}
              {audience !== "one" && (
                <p className="text-sm font-bold mb-3" style={{ color: settings.theme }}>
                  This will be delivered to {recipients().length} teacher account(s)
                  {audience === "portion" ? ` in ${portionDisplayName(settings, audiencePortion)}` : ""},
                  each with their own notification and reply thread.
                </p>
              )}
            </>
          )}
          <div className="grid sm:grid-cols-2 gap-5">
            <label className="text-xs font-extrabold text-[var(--dim)]">Category
              <select aria-label="Message category" className={panelInput + " block mt-1 w-full"}
                value={category} onChange={(e) => setCategory(e.target.value)}>
                {(isOffice
                  ? ["Message", "Notice", "Instruction"]
                  : ["General Message", ...REQUEST_CATEGORIES]).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select></label>
            <label className="text-xs font-extrabold text-[var(--dim)]">Title
              <input aria-label="Message title" className={panelInput + " block mt-1 w-full"}
                placeholder={isOffice ? "e.g. Staff meeting on Friday" : "e.g. Request for timetable change"}
                value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="text-xs font-extrabold text-[var(--dim)] sm:col-span-2">Message
              <textarea aria-label="Message body" rows={4} className={panelInput + " block mt-1 w-full"}
                placeholder="Write your message…"
                value={body} onChange={(e) => setBody(e.target.value)} /></label>
          </div>
          {composeError && <p role="alert" className="text-sm font-semibold text-red-600 mt-2">{composeError}</p>}
          <button type="button" disabled={props.busy} aria-label="Send message now"
            onClick={() => void (isOffice ? sendOfficeMessage() : sendTeacherMessage())}
            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
            style={{ background: settings.theme }}>
            <Send size={15} />{props.busy ? "Sending…" : "Send Message"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Inbox filters">
        {(isLimitedOffice ? ["All", "Unread"] : ["All", "Unread", "Requests", "Pending"]).map((f) => (
          <button key={f} type="button" aria-label={`Show ${f} messages`} aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${filter === f ? "text-white border-transparent" : "bg-[var(--surface)] border-[var(--border)]"}`}
            style={filter === f ? { background: settings.theme } : undefined}>
            {f}
            {f === "Pending" && threads.some((t) => t.pending)
              ? ` (${threads.filter((t) => t.pending).length})` : ""}
            {f === "Unread" && threads.some((t) => t.unread)
              ? ` (${threads.reduce((sum, t) => sum + t.unread, 0)})` : ""}
          </button>
        ))}
      </div>

      {shownThreads.length === 0 ? (
        <div className="bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-3xl p-8 text-center">
          <MessageSquare size={36} className="mx-auto text-[var(--dim)] mb-2" />
          <p className="font-display font-bold">No messages here yet</p>
          <p className="text-sm text-[var(--dim)]">
            {isOffice
              ? "Send a message to a teacher, or wait for a teacher request to arrive."
              : "Messages from Admin/Principal will appear here. You can also send them a message or request."}
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 items-start">
          <div className="grid gap-2">
            {shownThreads.map((t) => (
              <button key={t.key} type="button"
                aria-label={`Open thread ${t.first.d.title || "message"} with ${t.first.d.teacherName}`}
                aria-pressed={selectedThread === t.key}
                onClick={() => openThread(t.key)}
                className={`text-left rounded-2xl border p-3.5 bg-[var(--surface)] ${selectedThread === t.key ? "border-transparent" : "border-[var(--border)]"}`}
                style={selectedThread === t.key ? { boxShadow: `inset 0 0 0 2px ${settings.theme}` } : undefined}>
                <span className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-sm flex-1 min-w-36 truncate">
                    {isOffice ? t.first.d.teacherName : (t.first.d.fromRole || "Admin/Principal")}
                  </strong>
                  {t.unread > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                      {t.unread} NEW
                    </span>
                  )}
                  {t.pending && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-extrabold">PENDING</span>
                  )}
                  {t.request && !t.pending && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${t.request.d.requestStatus === "Approved" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                      {t.request.d.requestStatus}
                    </span>
                  )}
                </span>
                <span className="block text-sm font-bold truncate mt-1">{t.first.d.title || "(No title)"}</span>
                <span className="block text-xs text-[var(--dim)] truncate mt-0.5">
                  {t.latest.d.body || ""}
                </span>
                <span className="block text-[11px] text-[var(--dim)] mt-1">
                  {t.first.d.category || "Message"} • {portionDisplayName(settings, t.first.d.portion)}
                  {t.first.d.employeeId ? ` • ${t.first.d.employeeId}` : ""}
                  {" "}• {formatDateTime(t.latest.d.createdAt)} • {t.msgs.length} message(s)
                </span>
              </button>
            ))}
          </div>

          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4 lg:sticky lg:top-4">
            {!activeThread ? (
              <div className="text-center py-8">
                <MessageSquare size={32} className="mx-auto text-[var(--dim)] mb-2" />
                <p className="font-display font-bold">Select a conversation</p>
                <p className="text-sm text-[var(--dim)]">Tap a message on the left to read and reply.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <h3 className="font-display font-extrabold flex-1 min-w-44">{activeThread.first.d.title || "Conversation"}</h3>
                  {activeThread.pending && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-600 text-white text-[11px] font-extrabold">PENDING DECISION</span>
                  )}
                  {activeThread.request && !activeThread.pending && (
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${activeThread.request.d.requestStatus === "Approved" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                      {activeThread.request.d.requestStatus}
                      {activeThread.request.d.decisionBy ? ` by ${activeThread.request.d.decisionBy}` : ""}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--dim)] mb-3">
                  {activeThread.first.d.teacherName}
                  {activeThread.first.d.employeeId ? ` (${activeThread.first.d.employeeId})` : ""}
                  {" "}• {portionDisplayName(settings, activeThread.first.d.portion)}
                  {" "}• {activeThread.first.d.category || "Message"}
                  {activeThread.first.d.audienceLabel ? ` • Sent to: ${activeThread.first.d.audienceLabel}` : ""}
                </p>
                <div className="grid gap-2 max-h-[52vh] overflow-y-auto pr-1 mb-3">
                  {activeThread.msgs.map((m) => {
                    const mine = isOffice
                      ? m.d.direction === "office-to-teacher"
                      : m.d.direction === "teacher-to-office";
                    return (
                      <div key={m.id} className={`rounded-2xl p-3.5 max-w-[92%] ${mine ? "justify-self-end text-white" : "justify-self-start bg-[var(--surface2)] border border-[var(--border)]"}`}
                        style={mine ? { background: settings.theme } : undefined}>
                        <p className={`text-[11px] font-extrabold ${mine ? "text-white/85" : "text-[var(--dim)]"}`}>
                          {m.d.fromName || m.d.fromRole || (mine ? "You" : "Admin/Principal")}
                          {" "}• {m.d.category || "Message"} • {formatDateTime(m.d.createdAt)}
                        </p>
                        {m.d.title && m.id !== activeThread.first.id && (
                          <p className="text-sm font-extrabold mt-1">{m.d.title}</p>
                        )}
                        <p className="text-sm mt-1 whitespace-pre-wrap">{m.d.body}</p>
                        <p className={`text-[11px] mt-1.5 ${mine ? "text-white/85" : "text-[var(--dim)]"}`}>
                          {m.d.requestStatus ? `Request: ${m.d.requestStatus}${m.d.decisionBy ? ` by ${m.d.decisionBy}` : ""} • ` : ""}
                          {m.d.ackAt
                            ? `Acknowledged ${formatDateTime(m.d.ackAt)}`
                            : m.d.readAt ? `Read ${formatDateTime(m.d.readAt)}` : "Unread"}
                        </p>
                        {!isOffice && m.d.direction === "office-to-teacher" && !m.d.ackAt && (
                          <button type="button" disabled={props.busy}
                            aria-label={`Acknowledge ${m.d.category || "message"} ${m.d.title || ""}`}
                            onClick={() => void acknowledge(m)}
                            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold text-white disabled:opacity-50"
                            style={{ background: settings.theme }}>
                            <CheckCheck size={14} />Acknowledge
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {isOffice && !isLimitedOffice && activeThread.pending && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 text-amber-900 p-3.5 mb-3">
                    <p className="font-display font-extrabold text-sm mb-1">
                      Decide this {activeThread.pending.d.category || "request"}
                    </p>
                    <p className="text-xs mb-2">
                      From {activeThread.pending.d.teacherName}
                      {activeThread.pending.d.employeeId ? ` (${activeThread.pending.d.employeeId})` : ""}
                      {" "}• {portionDisplayName(settings, activeThread.pending.d.portion)}.
                      The teacher will see your decision and note in their account.
                    </p>
                    <textarea aria-label="Decision note for teacher" rows={2}
                      className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900"
                      placeholder="Note for the teacher (optional)…"
                      value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} />
                    <div className="flex flex-wrap gap-2 mt-2.5">
                      <button type="button" disabled={props.busy} aria-label="Approve teacher request"
                        onClick={() => void decideRequest("Approved")}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-50">
                        <CheckCircle2 size={15} />Approve Request
                      </button>
                      <button type="button" disabled={props.busy} aria-label="Reject teacher request"
                        onClick={() => void decideRequest("Rejected")}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-extrabold disabled:opacity-50">
                        <X size={15} />Reject Request
                      </button>
                    </div>
                  </div>
                )}
                <label className="text-xs font-extrabold text-[var(--dim)]">
                  Reply {isOffice ? `to ${activeThread.first.d.teacherName}` : "to Admin & Principal"}
                  <textarea aria-label="Reply message" rows={3}
                    className={panelInput + " block mt-1 w-full"}
                    placeholder="Write your reply…"
                    value={reply} onChange={(e) => setReply(e.target.value)} />
                </label>
                <button type="button" disabled={props.busy || !reply.trim()} aria-label="Send reply"
                  onClick={() => void sendReply()}
                  className="mt-2.5 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
                  style={{ background: settings.theme }}>
                  <Send size={15} />Send Reply
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}


/* ---------- Teacher self-attendance: My Attendance Today ----------
   The teacher checks in from their own account; exact time + auto
   Present/Late. No double marking, no marking for another teacher,
   no backdating — corrections via Admin/Principal or a request. */
function MyAttendanceCard(props: {
  settings: Record<string, string>; teacher: Rec; records: Rec[]; leaves: Rec[];
  busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void;
  go: (v: string, s?: string) => void;
}) {
  const { settings, teacher } = props;
  const todayStr = today();
  const record = props.records.find((r) => r.d.date === todayStr);
  const approvedLeave = props.leaves.find((l) => l.d.status === "Approved" && leaveCoversDate(l, todayStr));
  const selfOn = settings.selfAttendance !== "off";
  const checkOutRequired = settings.checkOutRequired === "on";
  const statusNow = attendanceStatusFor(settings);
  const hours = record ? workedHours(record.d) : "";

  const freshTodayRecord = async (): Promise<Rec | undefined> => {
    try {
      const fresh = await api.load({});
      const recs: Rec[] = fresh.records.map((r) => {
        try { return { id: r.id, module: r.module, d: JSON.parse(r.data) as Record<string, string> }; }
        catch { return { id: r.id, module: r.module, d: {} }; }
      });
      return recs.find((r) => r.module === "staffAttendance"
        && r.d.date === todayStr && staffRecordMatch(r, teacher));
    } catch { return record; }
  };

  const checkIn = async () => {
    props.setBusy(true);
    try {
      const existing = await freshTodayRecord();
      if (existing) {
        props.invalidate();
        props.flash(`Your attendance is already marked today (${existing.d.status}${existing.d.checkIn ? ` at ${existing.d.checkIn}` : ""}). It cannot be marked twice.`);
        return;
      }
      const now = new Date();
      const status = attendanceStatusFor(settings, now);
      await api.saveRecord({
        id: null, module: "staffAttendance",
        data: JSON.stringify({
          portion: normalizePortion(teacher.d.portion) || "boys",
          teacherId: String(teacher.id), teacherName: teacher.d.name ?? "",
          employeeId: teacher.d.employeeId ?? "",
          date: todayStr, checkIn: nowTimeHHMM(now), checkOut: "",
          checkInAt: now.toISOString(), status, source: "Self",
          remarks: approvedLeave ? "Checked in during approved leave" : "",
          updatedBy: teacher.d.name ?? "Teacher", updatedAt: now.toISOString(),
        }),
      });
      props.invalidate();
      props.flash(status === "Present"
        ? `Attendance marked: Present at ${nowTimeHHMM(now)}. Admin/Principal can see it now.`
        : `Attendance marked: Late at ${nowTimeHHMM(now)} (school starts ${settings.schoolStart || "08:00"} + ${settings.lateGraceMinutes || "10"} min grace).`);
    } catch (e) {
      props.flash(e instanceof Error ? e.message : "Could not mark attendance. Please try again.");
    } finally { props.setBusy(false); }
  };

  const checkOut = async () => {
    props.setBusy(true);
    try {
      const existing = await freshTodayRecord();
      if (!existing || !existing.d.checkIn) {
        props.invalidate();
        props.flash("Check in first, then check out.");
        return;
      }
      if (existing.d.checkOut) {
        props.invalidate();
        props.flash(`Already checked out at ${existing.d.checkOut}.`);
        return;
      }
      const now = new Date();
      await api.saveRecord({
        id: existing.id, module: "staffAttendance",
        data: JSON.stringify({
          ...existing.d, checkOut: nowTimeHHMM(now), checkOutAt: now.toISOString(),
          updatedBy: teacher.d.name ?? "Teacher", updatedAt: now.toISOString(),
        }),
      });
      props.invalidate();
      props.flash(`Checked out at ${nowTimeHHMM(now)}. Total time today: ${workedHours({ ...existing.d, checkOut: nowTimeHHMM(now) }) || "—"}.`);
    } catch { props.flash("Could not check out. Please try again."); }
    finally { props.setBusy(false); }
  };

  return (
    <div className="rounded-3xl border-2 bg-[var(--surface)] p-4 mb-4" style={{ borderColor: settings.theme }}>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-display font-extrabold text-lg flex items-center gap-2 flex-1 min-w-52">
          <UserCheck size={20} style={{ color: settings.theme }} />My Attendance Today
        </h3>
        <span className="text-xs font-bold text-[var(--dim)]">
          {teacher.d.name} • {teacher.d.employeeId || ""} • {portionDisplayName(settings, teacher.d.portion)}
        </span>
      </div>
      <p className="text-xs text-[var(--dim)] mb-3">
        School starts {settings.schoolStart || "08:00"} (+{settings.lateGraceMinutes || "10"} min grace).
        Mark your own attendance after arriving — Admin/Principal see it immediately.
      </p>
      {!record && approvedLeave && (
        <p className="text-sm font-bold rounded-2xl bg-sky-50 text-sky-900 border border-sky-200 px-3.5 py-2.5 mb-3">
          You are on approved leave today ({approvedLeave.d.leaveType || "Leave"}: {approvedLeave.d.fromDate} to {approvedLeave.d.toDate}).
          If you have come to school, you may still check in below.
        </p>
      )}
      {!record ? (
        selfOn ? (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={props.busy} aria-label="Mark my attendance check in"
              onClick={() => void checkIn()}
              className="flex-1 min-w-56 py-4 rounded-2xl text-white font-display font-extrabold text-lg disabled:opacity-50"
              style={{ background: settings.theme }}>
              {props.busy ? "Marking…" : `✓ Mark My Attendance — Check In (${nowTimeHHMM()})`}
            </button>
            <p className="text-sm font-bold">
              Status will be:{" "}
              <span className={statusNow === "Present" ? "text-emerald-700" : "text-amber-700"}>{statusNow}</span>
              <span className="block text-xs font-semibold text-[var(--dim)]">
                Only your own attendance, only for today. It cannot be marked twice.
              </span>
            </p>
          </div>
        ) : (
          <p className="text-sm font-semibold rounded-2xl bg-[var(--surface2)] px-3.5 py-3">
            Self-attendance is turned off by Admin. Your attendance will be marked by Admin/Principal today.
          </p>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-56">
            <p className="font-display font-extrabold text-lg">
              <span className={record.d.status === "Present" ? "text-emerald-700"
                : record.d.status === "Late" ? "text-amber-700"
                : record.d.status === "Absent" ? "text-red-700" : ""}>
                {record.d.status}
              </span>
              {record.d.checkIn ? ` • Checked in ${record.d.checkIn}` : ""}
              {record.d.checkOut ? ` • Checked out ${record.d.checkOut}` : ""}
              {hours ? ` • ${hours}` : ""}
            </p>
            <p className="text-xs text-[var(--dim)] mt-0.5">
              Marked by {record.d.source === "Self" ? "you (self check-in)" : record.d.updatedBy || "Admin/Principal"}
              {" "}• {todayStr}. Attendance cannot be marked again today.
              {record.d.status === "Absent" || record.d.status === "On Leave"
                ? " If this is wrong, send a correction request to Admin/Principal."
                : ""}
            </p>
          </div>
          {record.d.checkIn && !record.d.checkOut && selfOn && (
            <button type="button" disabled={props.busy} aria-label="Check out"
              onClick={() => void checkOut()}
              className="px-5 py-3.5 rounded-2xl text-white font-display font-extrabold disabled:opacity-50"
              style={{ background: checkOutRequired ? "#b45309" : settings.theme }}>
              {props.busy ? "Saving…" : `Check Out (${nowTimeHHMM()})${checkOutRequired ? " — Required" : ""}`}
            </button>
          )}
          <button type="button" className={panelBtn} aria-label="Open my attendance history"
            onClick={() => props.go("staffAttendance")}>
            <CalendarCheck size={15} />History & Leave
          </button>
        </div>
      )}
    </div>
  );
}

/* Teacher's own attendance history + leave application + correction
   request, all linked to Admin/Principal. */
function MyAttendancePanel(props: {
  settings: Record<string, string>; teacher: Rec; records: Rec[]; leaves: Rec[];
  busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void;
  go: (v: string, s?: string) => void;
}) {
  const { settings, teacher } = props;
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [leaveType, setLeaveType] = useState("Casual");
  const [fromDate, setFromDate] = useState(today());
  const [toDate, setToDate] = useState(today());
  const [reason, setReason] = useState("");
  const [leaveError, setLeaveError] = useState("");
  const [correction, setCorrection] = useState("");
  const [correctionError, setCorrectionError] = useState("");
  const monthRecords = props.records.filter((r) => (r.d.date ?? "").startsWith(month))
    .sort((a, b) => (a.d.date ?? "").localeCompare(b.d.date ?? ""));
  const count = (status: string) => monthRecords.filter((r) => r.d.status === status).length;
  const presentLike = count("Present") + count("Late") + count("Half Day");
  const pct = monthRecords.length ? Math.round((presentLike / monthRecords.length) * 100) : 0;
  const [yearNum = 2026, monthNum = 1] = month.split("-").map(Number);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const firstWeekday = (new Date(yearNum, monthNum - 1, 1).getDay() + 6) % 7; // Monday first
  const byDate = new Map(monthRecords.map((r) => [r.d.date ?? "", r]));

  const applyLeave = async () => {
    if (!fromDate || !toDate || toDate < fromDate) {
      setLeaveError("Choose a valid From and To date.");
      return;
    }
    if (!reason.trim()) { setLeaveError("Write the reason for leave."); return; }
    setLeaveError("");
    props.setBusy(true);
    try {
      const leaveRes = await api.saveRecord({
        id: null, module: "leaves",
        data: JSON.stringify({
          portion: normalizePortion(teacher.d.portion) || "boys",
          applicantName: teacher.d.name ?? "", applicantType: "Teacher", className: "",
          leaveType, fromDate, toDate, reason: reason.trim(),
          approvedBy: "", status: "Pending",
          updatedBy: teacher.d.name ?? "Teacher", updatedAt: new Date().toISOString(),
        }),
      });
      await api.saveRecord({
        id: null, module: "messages",
        data: JSON.stringify({
          portion: normalizePortion(teacher.d.portion) || "boys",
          direction: "teacher-to-office", category: "Leave Request",
          teacherId: String(teacher.id), teacherName: teacher.d.name ?? "",
          username: teacher.d.username ?? "", employeeId: teacher.d.employeeId ?? "",
          fromRole: "Teacher", fromName: teacher.d.name ?? "",
          title: `${leaveType} leave ${fromDate} to ${toDate}`,
          body: reason.trim(),
          status: "Unread", requestStatus: "Pending",
          linkedLeaveId: String(leaveRes.id),
          threadId: `msg-${Date.now()}-${teacher.id}-leave`,
          createdAt: new Date().toISOString(), readAt: "", ackAt: "",
          audienceLabel: "Admin & Principal",
          updatedBy: teacher.d.name ?? "Teacher", updatedAt: new Date().toISOString(),
        }),
      });
      props.invalidate();
      setReason("");
      props.flash("Leave application sent to Admin & Principal. Their approval will appear here and in Messages.");
    } catch { setLeaveError("Could not send the leave application. Please try again."); }
    finally { props.setBusy(false); }
  };

  const sendCorrection = async () => {
    if (!correction.trim()) { setCorrectionError("Write what correction is needed first."); return; }
    setCorrectionError("");
    props.setBusy(true);
    try {
      await api.saveRecord({
        id: null, module: "messages",
        data: JSON.stringify({
          portion: normalizePortion(teacher.d.portion) || "boys",
          direction: "teacher-to-office", category: "General Request",
          teacherId: String(teacher.id), teacherName: teacher.d.name ?? "",
          username: teacher.d.username ?? "", employeeId: teacher.d.employeeId ?? "",
          fromRole: "Teacher", fromName: teacher.d.name ?? "",
          title: "Attendance correction request",
          body: correction.trim(),
          status: "Unread", requestStatus: "Pending",
          threadId: `msg-${Date.now()}-${teacher.id}-correction`,
          createdAt: new Date().toISOString(), readAt: "", ackAt: "",
          audienceLabel: "Admin & Principal",
          updatedBy: teacher.d.name ?? "Teacher", updatedAt: new Date().toISOString(),
        }),
      });
      props.invalidate();
      setCorrection("");
      props.flash("Correction request sent to Admin & Principal.");
    } catch { props.flash("Could not send the correction request."); }
    finally { props.setBusy(false); }
  };

  const statusColor = (status: string) => status === "Present" ? "bg-emerald-600 text-white"
    : status === "Late" ? "bg-amber-500 text-white"
    : status === "Absent" ? "bg-red-600 text-white"
    : status === "On Leave" ? "bg-sky-600 text-white"
    : status === "Half Day" ? "bg-teal-600 text-white" : "bg-[var(--surface2)]";

  return (
    <>
      <MyAttendanceCard settings={settings} teacher={teacher} records={props.records}
        leaves={props.leaves} busy={props.busy} setBusy={props.setBusy}
        flash={props.flash} invalidate={props.invalidate} go={props.go} />
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h3 className="font-display font-extrabold flex items-center gap-2 flex-1">
            <CalendarCheck size={18} style={{ color: settings.theme }} />My Attendance History
          </h3>
          <input aria-label="Attendance month" type="month" className={panelInput}
            value={month} onChange={(e) => setMonth(e.target.value || today().slice(0, 7))} />
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-extrabold mb-3">
          <span className="px-2.5 py-1.5 rounded-full bg-emerald-100 text-emerald-800">Present: {count("Present")}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-amber-100 text-amber-800">Late: {count("Late")}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-red-100 text-red-800">Absent: {count("Absent")}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-sky-100 text-sky-800">Leave: {count("On Leave")}</span>
          <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface2)]">Half Day: {count("Half Day")}</span>
          <span className="px-2.5 py-1.5 rounded-full text-white" style={{ background: settings.theme }}>
            Attendance: {monthRecords.length ? `${pct}%` : "—"}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1.5 mb-1 text-center text-[11px] font-extrabold text-[var(--dim)]">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1.5 mb-4">
          {Array.from({ length: firstWeekday }).map((_, i) => <span key={`blank-${i}`} />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const dateStr = `${month}-${String(day).padStart(2, "0")}`;
            const rec = byDate.get(dateStr);
            const isToday = dateStr === today();
            return (
              <div key={dateStr} aria-label={`${dateStr} ${rec?.d.status || "not marked"}`}
                className={`rounded-xl px-1 py-2 text-center ${rec ? statusColor(rec.d.status ?? "") : "bg-[var(--surface2)] text-[var(--dim)]"} ${isToday ? "ring-2 ring-offset-1" : ""}`}
                style={isToday ? { ["--tw-ring-color" as string]: settings.theme } : undefined}>
                <span className="block text-sm font-extrabold">{day}</span>
                <span className="block text-[9px] font-bold leading-tight">
                  {rec ? `${rec.d.status}${rec.d.checkIn ? ` ${rec.d.checkIn}` : ""}` : "—"}
                </span>
              </div>
            );
          })}
        </div>
        {monthRecords.length === 0
          ? <p className="text-sm text-[var(--dim)]">No attendance marked in this month yet.</p>
          : (
            <div className="grid gap-1.5">
              {[...monthRecords].reverse().map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2 text-sm">
                  <strong className="w-28">{r.d.date}</strong>
                  <StatusPill value={r.d.status ?? ""} />
                  <span className="text-[var(--dim)]">
                    {r.d.checkIn ? `In ${r.d.checkIn}` : ""}{r.d.checkOut ? ` • Out ${r.d.checkOut}` : ""}
                    {workedHours(r.d) ? ` • ${workedHours(r.d)}` : ""}
                    {r.d.source ? ` • ${r.d.source}` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5">
          <p className="font-display font-extrabold text-sm mb-1">Attendance Correction Request</p>
          <p className="text-xs text-[var(--dim)] mb-2">
            Attendance cannot be backdated or changed from your account. If a day is wrong,
            ask Admin/Principal to correct it.
          </p>
          <div className="flex flex-wrap gap-2">
            <input aria-label="Attendance correction details" className={panelInput + " flex-1 min-w-52 bg-[var(--surface)]"}
              placeholder="e.g. Yesterday I arrived 07:50 but it shows Absent…"
              value={correction} onChange={(e) => { setCorrection(e.target.value); setCorrectionError(""); }} />
            <button type="button" disabled={props.busy} aria-label="Send attendance correction request"
              onClick={() => void sendCorrection()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
              style={{ background: settings.theme }}>
              <Send size={14} />Send Request
            </button>
          </div>
          {correctionError && <p role="alert" className="text-sm font-semibold text-red-600 mt-2">{correctionError}</p>}
        </div>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8">
        <h3 className="font-display font-extrabold flex items-center gap-2 mb-1">
          <ClipboardList size={18} style={{ color: settings.theme }} />Apply for Leave
        </h3>
        <p className="text-xs text-[var(--dim)] mb-3">
          Goes to Leave Applications and the Admin/Principal inbox together.
          Their approve/reject decision updates both.
        </p>
        <div className="grid sm:grid-cols-2 gap-5">
          <label className="text-xs font-extrabold text-[var(--dim)]">Leave Type
            <select aria-label="Leave type" className={panelInput + " block mt-1 w-full"}
              value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
              {["Casual", "Sick", "Earned", "Emergency", "Other"].map((x) => <option key={x}>{x}</option>)}
            </select></label>
          <span className="grid grid-cols-2 gap-2">
            <label className="text-xs font-extrabold text-[var(--dim)]">From
              <input aria-label="Leave from date" type="date" className={panelInput + " block mt-1 w-full"}
                value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label>
            <label className="text-xs font-extrabold text-[var(--dim)]">To
              <input aria-label="Leave to date" type="date" className={panelInput + " block mt-1 w-full"}
                value={toDate} onChange={(e) => setToDate(e.target.value)} /></label>
          </span>
          <label className="text-xs font-extrabold text-[var(--dim)] sm:col-span-2">Reason
            <textarea aria-label="Leave reason" rows={2} className={panelInput + " block mt-1 w-full"}
              placeholder="Reason for leave…" value={reason}
              onChange={(e) => setReason(e.target.value)} /></label>
        </div>
        {leaveError && <p role="alert" className="text-sm font-semibold text-red-600 mt-2">{leaveError}</p>}
        <button type="button" disabled={props.busy} aria-label="Submit leave application"
          onClick={() => void applyLeave()}
          className="mt-3 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
          style={{ background: settings.theme }}>
          <Send size={15} />Submit Leave Application
        </button>
        {props.leaves.length > 0 && (
          <div className="grid gap-1.5 mt-4">
            <p className="font-display font-extrabold text-sm">My Leave Applications</p>
            {[...props.leaves].sort((a, b) => (b.d.fromDate ?? "").localeCompare(a.d.fromDate ?? "")).slice(0, 8).map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2 text-sm">
                <strong>{l.d.leaveType}</strong>
                <span className="text-[var(--dim)]">{l.d.fromDate} to {l.d.toDate}</span>
                <span className="flex-1 truncate text-[var(--dim)]">{l.d.reason}</span>
                <StatusPill value={l.d.status ?? ""} />
                {l.d.approvedBy && <span className="text-xs text-[var(--dim)]">by {l.d.approvedBy}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/* Admin/Principal live staff attendance: who checked in, who has not
   marked yet, absent/on leave, manual mark/correction, monthly report. */
function StaffAttendanceLivePanel(props: {
  settings: Record<string, string>; role: string; teachers: Rec[];
  records: Rec[]; leaves: Rec[]; events: Rec[]; allowedPortions: string[];
  busy: boolean; setBusy: (b: boolean) => void;
  flash: (m: string) => void; invalidate: () => void;
  onEdit: (rec: Rec) => void; onAdd: (prefill: Record<string, string>) => void;
}) {
  const { settings } = props;
  const [date, setDate] = useState(today());
  const [portionFilter, setPortionFilter] = useState("all");
  const [month, setMonth] = useState(() => today().slice(0, 7));
  // Teacher attendance sheet, exactly like student attendance:
  // every teacher listed name-wise (A–Z), Present / Absent / Leave /
  // Late tick in front of each name, one Save for the whole list.
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [sheetError, setSheetError] = useState("");
  const [reportStaffId, setReportStaffId] = useState(0);
  const teachers = props.teachers.filter((t) => t.d.status !== "Left")
    .filter((t) => portionFilter === "all" || normalizePortion(t.d.portion) === portionFilter)
    .sort((a, b) => (a.d.name ?? "").localeCompare(b.d.name ?? ""));
  const recordFor = (t: Rec) => props.records.find((r) => r.d.date === date && staffRecordMatch(r, t));
  const leaveFor = (t: Rec) => props.leaves.find((l) => l.d.status === "Approved"
    && (l.d.applicantName ?? "").trim() === (t.d.name ?? "").trim() && leaveCoversDate(l, date));
  // Shown status: the tick just made, else the status already saved
  // for the selected date (On Leave shows as Leave, like students),
  // else Leave when an approved leave covers the date, else blank.
  const statusOf = (t: Rec): string => marks[t.id]
    ?? (() => {
      const saved = recordFor(t)?.d.status ?? "";
      if (saved) return saved === "On Leave" ? "Leave" : saved;
      return leaveFor(t) ? "Leave" : "";
    })();
  const counts: Record<string, number> = {};
  [...ATT_MARK_OPTIONS, "Half Day", "Not Marked"].forEach((st) => {
    counts[st] = teachers.filter((t) => (statusOf(t) || "Not Marked") === st).length;
  });
  const markedCount = teachers.length - (counts["Not Marked"] ?? 0);

  // One Save for the whole teacher list: every teacher's ticked
  // status is written together (updating that date's record if it
  // already exists), so the month-end report and salary absent
  // deduction read exactly this data.
  const saveSheet = async () => {
    if (!teachers.length) {
      setSheetError("No teachers in this portion yet. Add teachers first from Teachers, then mark attendance here.");
      return;
    }
    const unmarked = teachers.filter((t) => !statusOf(t));
    if (unmarked.length) {
      setSheetError(`${unmarked.length} teacher(s) still Not Marked — tap Present, Absent, Leave or Late for every name, or use Mark All Present.`);
      return;
    }
    props.setBusy(true);
    try {
      for (const t of teachers) {
        const tick = statusOf(t);
        const existing = recordFor(t);
        // Leave is stored as "On Leave" (existing staff convention);
        // an untouched Half Day record is preserved as it is.
        const status = tick === "Leave" ? "On Leave" : tick;
        const presentLike = status === "Present" || status === "Late" || status === "Half Day";
        await api.saveRecord({
          id: existing?.id ?? null, module: "staffAttendance",
          data: JSON.stringify({
            ...(existing?.d ?? {}),
            portion: normalizePortion(t.d.portion) || "boys",
            teacherId: String(t.id), teacherName: t.d.name ?? "",
            employeeId: t.d.employeeId ?? "",
            date,
            checkIn: !presentLike ? ""
              : existing?.d.checkIn
                || (date === today() ? nowTimeHHMM() : (settings.schoolStart || "08:00")),
            checkOut: presentLike ? (existing?.d.checkOut ?? "") : "",
            status,
            source: existing?.d.source === "Self" && existing.d.status === status
              ? "Self" : "Manual",
            remarks: existing?.d.remarks ?? "",
            updatedBy: props.role, updatedAt: new Date().toISOString(),
            ...(existing ? {} : { createdBy: props.role }),
          }),
        });
      }
      props.invalidate();
      setMarks({});
      setSheetError("");
      props.flash(`Teacher attendance saved for ${date} (${teachers.length} teachers) — Present ${counts.Present ?? 0}, Absent ${counts.Absent ?? 0}, Leave ${counts.Leave ?? 0}, Late ${counts.Late ?? 0}.`);
    } catch (e) {
      setSheetError(e instanceof Error ? e.message : "Could not save teacher attendance. Please try again.");
    } finally { props.setBusy(false); }
  };

  const [repYear = 2026, repMonth = 1] = month.split("-").map(Number);
  const monthlyRows = props.teachers.filter((t) => t.d.status !== "Left")
    .filter((t) => portionFilter === "all" || normalizePortion(t.d.portion) === portionFilter)
    .map((t) => {
      const days = staffMonthDays(t, repYear, repMonth - 1, props.records, props.leaves, settings, props.events);
      const sum = staffMonthSummary(days);
      const rows = props.records.filter((r) => staffRecordMatch(r, t)
        && (r.d.date ?? "").startsWith(month));
      const totalMins = rows.reduce((acc, r) => {
        const a = minutesOf(r.d.checkIn); const b = minutesOf(r.d.checkOut);
        return acc + (a !== null && b !== null && b > a ? b - a : 0);
      }, 0);
      return {
        teacher: t, days: sum.elapsedDays, workingDays: sum.workingDays,
        present: sum.present, late: sum.late, half: sum.half,
        absent: sum.absent, leave: sum.leave, pct: sum.pct,
        hours: totalMins ? `${Math.floor(totalMins / 60)}h ${String(totalMins % 60).padStart(2, "0")}m` : "—",
      };
    }).sort((a, b) => (a.teacher.d.name ?? "").localeCompare(b.teacher.d.name ?? ""));
  const reportStaff = teachers.find((t) => t.id === reportStaffId) ?? teachers[0];
  const reportDays = reportStaff
    ? staffMonthDays(reportStaff, repYear, repMonth - 1, props.records, props.leaves, settings, props.events)
    : [];
  const reportSummary = staffMonthSummary(reportDays);
  return (
    <div id="staff-attendance-sheet" className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8 scroll-mt-4">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-display font-extrabold text-lg flex items-center gap-2 flex-1 min-w-52">
          <UserCheck size={20} style={{ color: settings.theme }} />
          Mark Teacher Attendance — Teacher Names (A–Z) • {props.role === "Principal" ? "Principal Portal" : props.role} • {date === today() ? "Today" : date}
        </h3>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white" style={{ background: settings.theme }}>
          <Link2 size={12} />Teachers check in from their own accounts
        </span>
      </div>
      <p className="text-sm text-[var(--dim)] mb-3">
        Every teacher is listed below name-wise (A–Z), exactly like student attendance.
        Put a tick (✓) on Present, Absent, Leave or Late in front of each name, then press
        Save Attendance — the whole list saves together. Teachers who checked in from their
        own accounts already show their tick and in/out time here; approved leave shows as Leave.
        A working day left unmarked counts as Absent automatically in the month-end report and
        salary deduction (Saturday, Sunday and holidays excluded).
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        <label className="text-xs font-extrabold text-[var(--dim)]">Date
          <input aria-label="Staff attendance date" type="date" className={panelInput + " block mt-1"}
            value={date} onChange={(e) => { setDate(e.target.value || today()); setMarks({}); setSheetError(""); }} /></label>
        <label className="text-xs font-extrabold text-[var(--dim)]">Portion
          <select aria-label="Staff attendance portion filter" className={panelInput + " block mt-1"}
            value={portionFilter} onChange={(e) => { setPortionFilter(e.target.value); setMarks({}); setSheetError(""); }}>
            <option value="all">All Portions</option>
            {props.allowedPortions.map((k) => (
              <option key={k} value={k}>{portionDisplayName(settings, k)}</option>
            ))}
          </select></label>
        <span className="flex items-end gap-2 pb-0.5">
          <button type="button" className={panelBtn} aria-label="Use today for teacher attendance"
            onClick={() => { setDate(today()); setMarks({}); setSheetError(""); }}>Today</button>
          <button type="button" className={panelBtn} aria-label="Mark all teachers Present"
            onClick={() => {
              const m: Record<number, string> = {};
              teachers.forEach((t) => { m[t.id] = "Present"; });
              setMarks(m); setSheetError("");
            }}>Mark All Present</button>
        </span>
      </div>
      {teachers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3" aria-label="Teacher attendance counts for selected date">
          {[...ATT_MARK_OPTIONS, ...((counts["Half Day"] ?? 0) > 0 ? ["Half Day"] : []), "Not Marked"].map((st) => (
            <span key={st} className="px-3 py-1.5 rounded-full text-xs font-extrabold text-white"
              style={{ background: ATT_MARK_COLORS[st] ?? (st === "Half Day" ? "#0d9488" : "#64748b") }}>
              {st} ({counts[st] ?? 0})
            </span>
          ))}
          <span className="px-3 py-1.5 rounded-full text-xs font-extrabold bg-[var(--surface2)] border border-[var(--border)]">
            Total ({teachers.length})
          </span>
        </div>
      )}
      {sheetError && <p role="alert" className="text-sm font-semibold text-red-600 mb-3">{sheetError}</p>}
      {teachers.length === 0 ? (
        <p className="text-sm text-[var(--dim)] mb-4">No teachers in this portion yet. Add teachers first from Teachers, then all their names will appear here for attendance.</p>
      ) : (<>
        <div className="grid xl:grid-cols-2 gap-4 mb-4">
          {teachers.map((t, idx) => {
            const rec = recordFor(t);
            const leave = leaveFor(t);
            const current = statusOf(t);
            return (
              <div key={t.id} className="rounded-3xl bg-[var(--surface2)] px-5 py-4"
                style={current ? { background: `${ATT_MARK_COLORS[current] ?? "#0d9488"}14` } : undefined}>
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="w-11 h-11 rounded-full grid place-items-center font-display text-sm font-extrabold shrink-0"
                    style={{ background: portionLight(t.d.portion), color: portionColor(t.d.portion), border: `1px solid ${portionBorder(t.d.portion)}` }} aria-hidden="true">
                    {initialsOf(t.d.name ?? "")}
                  </span>
                  <span className="flex-1 min-w-0">
                    <strong className="block leading-tight truncate">{idx + 1}. {t.d.name}</strong>
                    <span className="block text-xs text-[var(--dim)]">
                      {t.d.employeeId || "No ID"} • {t.d.designation || "Teacher"}
                      {current ? "" : " • Not Marked"}
                      {rec?.d.checkIn ? ` • In ${rec.d.checkIn}` : ""}
                      {rec?.d.checkOut ? ` • Out ${rec.d.checkOut}` : ""}
                      {rec && workedHours(rec.d) ? ` • ${workedHours(rec.d)}` : ""}
                      {rec?.d.source ? ` • ${rec.d.source}` : ""}
                      {!rec && leave ? ` • Approved leave ${leave.d.fromDate} to ${leave.d.toDate}` : ""}
                      {current === "Half Day" ? " • Half Day (Full Edit to change)" : ""}
                    </span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0"
                    style={portionPillStyle(t.d.portion)}>
                    {portionDisplayName(settings, t.d.portion)}
                  </span>
                  {rec && (
                    <button type="button" className={panelBtn + " shrink-0"} aria-label={`Edit attendance record of ${t.d.name}`}
                      onClick={() => props.onEdit(rec)}>
                      <Pencil size={14} />Full Edit
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1.5" role="group"
                  aria-label={`Mark attendance for ${t.d.name}`}>
                  {ATT_MARK_OPTIONS.map((st) => (
                    <button key={st} type="button" aria-pressed={current === st}
                      aria-label={`${t.d.name} ${st}`}
                      onClick={() => {
                        setMarks((prev) => ({ ...prev, [t.id]: st }));
                        setSheetError("");
                      }}
                      className={`relative min-h-11 px-1 py-2 rounded-xl text-[13px] sm:text-sm font-extrabold border ${current === st ? "text-white border-transparent" : "bg-[var(--surface)]"}`}
                      style={current === st
                        ? { background: ATT_MARK_COLORS[st] }
                        : { color: ATT_MARK_COLORS[st], borderColor: ATT_MARK_COLORS[st] }}>
                      {current === st && (
                        <span className="absolute -top-2 -right-1 w-5 h-5 rounded-full bg-white grid place-items-center shadow border"
                          style={{ color: ATT_MARK_COLORS[st], borderColor: ATT_MARK_COLORS[st] }} aria-hidden="true">
                          <Check size={13} strokeWidth={3.5} />
                        </span>
                      )}
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="sticky bottom-3 z-20 mb-4">
          <button type="button" disabled={props.busy || teachers.length === 0}
            className="inline-flex items-center gap-2 px-5 py-3.5 min-h-12 rounded-2xl text-white text-base font-bold shadow-xl disabled:opacity-50 w-full justify-center"
            style={{ background: settings.theme }}
            aria-label="Save teacher attendance"
            onClick={() => void saveSheet()}>
            <CheckCircle2 size={18} />{props.busy ? "Saving…" : `Save Attendance (${markedCount}/${teachers.length} marked)`}
          </button>
        </div>
      </>)}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5">
        <div className="flex flex-wrap items-center gap-2 mb-2.5">
          <p className="font-display font-extrabold flex-1 min-w-44">Monthly Teacher-wise Report</p>
          <input aria-label="Staff attendance report month" type="month" className={panelInput + " bg-[var(--surface)]"}
            value={month} onChange={(e) => setMonth(e.target.value || today().slice(0, 7))} />
          <button type="button" className={panelBtn} aria-label="Export monthly staff attendance CSV"
            onClick={() => download(`staff-attendance-${month}.csv`, toCsv(monthlyRows.map((r) => ({
              Teacher: r.teacher.d.name ?? "", "Employee ID": r.teacher.d.employeeId ?? "",
              Portion: portionDisplayName(settings, r.teacher.d.portion),
              Month: month, Days: String(r.days), Present: String(r.present),
              Late: String(r.late), Absent: String(r.absent), Leave: String(r.leave),
              "Half Day": String(r.half), Percentage: `${r.pct}%`, "Total Hours": r.hours,
            }))), "text/csv")}>
            <Download size={14} />Export CSV
          </button>
        </div>
        <div className="wide-table-scroll overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: 620 }}>
            <thead>
              <tr className="text-left text-xs text-[var(--dim)]">
                <th className="py-1.5 pr-2">Teacher</th><th className="py-1.5 pr-2">Portion</th>
                <th className="py-1.5 pr-2">Present</th><th className="py-1.5 pr-2">Late</th>
                <th className="py-1.5 pr-2">Absent</th><th className="py-1.5 pr-2">Leave</th>
                <th className="py-1.5 pr-2">%</th><th className="py-1.5">Hours</th>
              </tr>
            </thead>
            <tbody>
              {monthlyRows.map((r) => (
                <tr key={r.teacher.id} className="border-t border-[var(--border)]">
                  <td className="py-2 pr-2 font-bold">{r.teacher.d.name}
                    <span className="block text-[11px] text-[var(--dim)]">{r.teacher.d.employeeId}</span></td>
                  <td className="py-2 pr-2">{portionDisplayName(settings, r.teacher.d.portion)}</td>
                  <td className="py-2 pr-2 font-bold text-emerald-700">{r.present}</td>
                  <td className="py-2 pr-2 font-bold text-amber-700">{r.late}</td>
                  <td className="py-2 pr-2 font-bold text-red-700">{r.absent}</td>
                  <td className="py-2 pr-2 font-bold text-sky-700">{r.leave}</td>
                  <td className="py-2 pr-2 font-extrabold">{r.days ? `${r.pct}%` : "—"}</td>
                  <td className="py-2 font-bold">{r.hours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[var(--dim)] mt-2">
          Absent includes working days with no attendance marked (auto). Saturday, Sunday and holidays
          are excluded. This same data drives salary absent deduction.
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5 mt-3">
        <div className="flex flex-wrap items-center gap-2 mb-2.5">
          <p className="font-display font-extrabold flex-1 min-w-44">Month-End Report — One Teacher / Staff Member</p>
          <select aria-label="Month-end report staff member" className={panelInput + " bg-[var(--surface)]"}
            value={reportStaff?.id ?? 0} onChange={(e) => setReportStaffId(num(e.target.value))}>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.d.name} ({t.d.employeeId || "No ID"})</option>)}
          </select>
          <input aria-label="Month-end report month" type="month" className={panelInput + " bg-[var(--surface)]"}
            value={month} onChange={(e) => setMonth(e.target.value || today().slice(0, 7))} />
          <button type="button" className={panelBtn} aria-label="Export month-end staff report CSV"
            onClick={() => reportStaff && download(`staff-report-${reportStaff.d.name}-${month}.csv`, toCsv(reportDays.map((d) => ({
              Staff: reportStaff.d.name ?? "", "Employee ID": reportStaff.d.employeeId ?? "",
              Date: d.date, Day: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${d.date}T00:00:00`).getDay()] ?? "",
              "Check In": d.checkIn, "Check Out": d.checkOut, Status: d.status, Source: d.source,
            }))), "text/csv")}>
            <Download size={14} />Export CSV</button>
          <button type="button" className={panelBtn} aria-label="Print month-end staff report"
            onClick={() => {
              if (!reportStaff) return;
              const logo = logoFor(settings, reportStaff.d.portion);
              const rowsHtml = reportDays.map((d) =>
                `<tr><td style="padding:6px;border-bottom:1px solid #e5e7eb">${d.date}</td><td style="padding:6px;border-bottom:1px solid #e5e7eb">${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${d.date}T00:00:00`).getDay()] ?? ""}</td><td style="padding:6px;border-bottom:1px solid #e5e7eb">${escapeHtml(d.checkIn || "—")}</td><td style="padding:6px;border-bottom:1px solid #e5e7eb">${escapeHtml(d.checkOut || "—")}</td><td style="padding:6px;border-bottom:1px solid #e5e7eb"><strong>${escapeHtml(d.status)}</strong></td><td style="padding:6px;border-bottom:1px solid #e5e7eb">${escapeHtml(d.source || "—")}</td></tr>`).join("");
              const html = docPrintHtml(settings, "report", "Staff Attendance Report", `
                <div style="text-align:center;margin-bottom:12px">${logo ? `<img src="${logo}" alt="School logo" style="width:64px;height:64px;object-fit:contain" />` : ""}
                <h1 style="margin:4px 0">${escapeHtml(settings.schoolName || "School")}</h1>
                <h2 style="margin:2px 0">Staff Attendance Report — ${escapeHtml(reportStaff.d.name ?? "")} (${escapeHtml(reportStaff.d.employeeId ?? "")})</h2>
                <p>${escapeHtml(portionDisplayName(settings, reportStaff.d.portion))} • ${month} • Working days ${reportSummary.workingDays} • Present ${reportSummary.present} • Late ${reportSummary.late} • Absent ${reportSummary.absent} • Leave ${reportSummary.leave}</p></div>
                <table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr>${["Date", "Day", "Check In", "Check Out", "Status", "Source"].map((h) => `<th style="text-align:left;padding:6px;background:${escapeHtml(settings.theme ?? "#065f46")};color:#fff">${h}</th>`).join("")}</tr></thead>
                <tbody>${rowsHtml}</tbody></table>
                <p style="font-size:11px;opacity:.7">Working day with no attendance = Absent. Saturday, Sunday and holidays are Off.</p>
                `);
              if (!openPrintDialog(html)) download(`staff-report-${reportStaff.d.name}-${month}.html`, html, "text/html");
            }}>
            <Printer size={14} />Print Report</button>
        </div>
        {reportStaff ? (<>
          <div className="flex flex-wrap gap-1.5 mb-2.5 text-xs font-extrabold">
            <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)]">{reportStaff.d.name} • {month}</span>
            <span className="px-2.5 py-1.5 rounded-full bg-emerald-100 text-emerald-900">Present {reportSummary.present}</span>
            <span className="px-2.5 py-1.5 rounded-full bg-amber-100 text-amber-900">Late {reportSummary.late}</span>
            <span className="px-2.5 py-1.5 rounded-full bg-red-100 text-red-900">Absent {reportSummary.absent}</span>
            <span className="px-2.5 py-1.5 rounded-full bg-sky-100 text-sky-900">Leave {reportSummary.leave}</span>
            <span className="px-2.5 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)]">Working days {reportSummary.workingDays} • {reportSummary.pct}%</span>
          </div>
          <div className="wide-table-scroll overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 560 }}>
              <thead><tr className="text-left text-xs text-[var(--dim)]">
                <th className="py-1.5 pr-2">Date</th><th className="py-1.5 pr-2">Day</th>
                <th className="py-1.5 pr-2">Check In</th><th className="py-1.5 pr-2">Check Out</th>
                <th className="py-1.5 pr-2">Status</th><th className="py-1.5">Source</th>
              </tr></thead>
              <tbody>
                {reportDays.map((d) => (
                  <tr key={d.date} className="border-t border-[var(--border)]">
                    <td className="py-1.5 pr-2 font-bold">{d.date}</td>
                    <td className="py-1.5 pr-2">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${d.date}T00:00:00`).getDay()]}</td>
                    <td className="py-1.5 pr-2">{d.checkIn || "—"}</td>
                    <td className="py-1.5 pr-2">{d.checkOut || "—"}</td>
                    <td className="py-1.5 pr-2">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white ${
                        d.status === "Present" ? "bg-emerald-600" : d.status === "Late" ? "bg-amber-500"
                        : d.status === "Absent" ? "bg-red-600" : d.status === "Leave" ? "bg-sky-600"
                        : d.status === "Half Day" ? "bg-teal-600" : "bg-slate-400"}`}>{d.status}</span>
                    </td>
                    <td className="py-1.5 text-[var(--dim)]">{d.source || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>) : <p className="text-sm text-[var(--dim)]">No staff in this portion yet.</p>}
      </div>
    </div>
  );
}


function Dashboard(props: {
  settings: Record<string, string>; cur: string; records: Rec[]; students: number; teachers: number;
  role: string; invalidate: () => void;
  assignedClasses: string[] | null; teachingAssignments: string[] | null; teacherName: string;
  unreadMessages: number; teacherPeriods: Rec[];
  currentTeacher: Rec | null; staffAttendance: Rec[]; teacherLeaves: Rec[];
  flash: (m: string) => void; setBusy: (b: boolean) => void;
  feeCollected: number; feePending: number; attPct: number; presentToday: number; todayCount: number;
  payrollPending: number; busy: boolean; onSample: () => void; go: (v: string, s?: string) => void; allowed: string[];
  alerts: AlertItem[]; recentViews: string[]; pinned: string[];
  portionRecords: Rec[]; portionView: string; allowedPortions: string[];
  portionLabel: string; onPortion: (p: string) => void; totalRecords: number; unassignedCount: number;
}) {
  const { settings, cur, records } = props;
  const fees = records.filter((r) => r.module === "fees");
  const monthBars = MONTHS.map((m) => ({
    m: m.slice(0, 3),
    collected: fees.filter((f) => f.d.month === m).reduce((s, f) => s + num(f.d.paidAmount), 0),
    pending: fees.filter((f) => f.d.month === m).reduce((s, f) => s + Math.max(0, feeTotal(f.d) - num(f.d.paidAmount)), 0),
  })).filter((b) => b.collected + b.pending > 0);
  const maxBar = Math.max(1, ...monthBars.map((b) => b.collected + b.pending));
  const classStrength = (settings.classes || "").split(",").map((s) => s.trim()).filter(Boolean)
    .map((c) => ({ c, n: records.filter((r) => r.module === "students" && r.d.className === c && r.d.status === "Active").length }))
    .filter((x) => x.n > 0);
  const maxClass = Math.max(1, ...classStrength.map((x) => x.n));
  const defaulters = fees.filter((f) => f.d.status !== "Paid" && f.d.status !== "Waived")
    .sort((a, b) => (feeTotal(b.d) - num(b.d.paidAmount)) - (feeTotal(a.d) - num(a.d.paidAmount))).slice(0, 5);
  const absentToday = records.filter((r) => r.module === "attendance" && r.d.date === today() && r.d.status === "Absent");
  const cards = [
    { label: "Total Students", value: String(props.students), icon: GraduationCap, go: "students", sub: `${records.filter((r) => r.module === "students" && r.d.gender === "Female").length} girls • ${records.filter((r) => r.module === "students" && r.d.gender === "Male").length} boys` },
    { label: "Total Teachers", value: String(props.teachers), icon: Users, go: "teachers", sub: `${records.filter((r) => r.module === "teachers" && r.d.status === "Active").length} active` },
    { label: "Attendance Today", value: props.todayCount ? `${props.attPct}%` : "Not marked", icon: CalendarCheck, go: "attendance", sub: props.todayCount ? `${props.presentToday} present of ${props.todayCount}` : "Mark attendance now" },
    { label: "Fee Collected", value: `${cur} ${props.feeCollected.toLocaleString()}`, icon: Wallet, go: "fees", sub: `${cur} ${props.feePending.toLocaleString()} pending` },
    { label: "Fee Defaulters", value: String(defaulters.length ? fees.filter((f) => f.d.status === "Unpaid").length : 0), icon: AlertTriangle, go: "fees", sub: "Unpaid challans" },
    { label: "Payroll Pending", value: `${cur} ${props.payrollPending.toLocaleString()}`, icon: Banknote, go: "payroll", sub: props.role === "Principal" ? "Approve & send to Accountant" : "Approved salaries to pay" },
    { label: "Expenses This Month", value: `${cur} ${records.filter((r) => r.module === "expenses" && r.d.status !== "Cancelled" && (r.d.date ?? "").startsWith(today().slice(0, 7))).reduce((s2, r) => s2 + num(r.d.amount), 0).toLocaleString()}`, icon: Receipt, go: "expenses", sub: "Month-end report" },
    { label: "Staff Attendance Today", value: (() => {
        const todayStaff = props.staffAttendance.filter((a) => a.d.date === today());
        const checked = todayStaff.filter((a) => a.d.status === "Present" || a.d.status === "Late" || a.d.status === "Half Day").length;
        return `${checked} checked in`;
      })(), icon: UserCheck, go: "staffAttendance", sub: (() => {
        const todayStaff = props.staffAttendance.filter((a) => a.d.date === today());
        const late = todayStaff.filter((a) => a.d.status === "Late").length;
        const absent = todayStaff.filter((a) => a.d.status === "Absent").length;
        return `${late} late • ${absent} absent • tap for live list`;
      })() },
    { label: "Transport Routes", value: String(records.filter((r) => r.module === "transport").length), icon: Bus, go: "transport", sub: `${records.filter((r) => r.module === "transport").reduce((s, r) => s + num(r.d.assignedStudents), 0)} students riding` },
    { label: "Alerts", value: String(props.alerts.length), icon: Bell, go: "alerts", sub: `${props.alerts.filter((a) => a.level === "urgent").length} urgent • tap to open centre` },
    { label: props.assignedClasses !== null ? "Messages from Admin/Principal" : "Messages & Teacher Requests", value: props.unreadMessages ? `${props.unreadMessages} unread` : "All read", icon: MessageSquare, go: "messages", sub: props.assignedClasses !== null ? "Notices, instructions and replies" : "Teacher messages and pending requests" },
    { label: "Accounts Net (All Time)", value: `${cur} ${(records.filter((r) => r.module === "accounts" && r.d.type === "Income").reduce((s, r) => s + num(r.d.amount), 0) - records.filter((r) => r.module === "accounts" && r.d.type === "Expense").reduce((s, r) => s + num(r.d.amount), 0)).toLocaleString()}`, icon: Landmark, go: "accounts", sub: "Income minus expenses" },
    { label: "Pending Leaves", value: String(records.filter((r) => r.module === "leaves" && r.d.status === "Pending").length), icon: ClipboardList, go: "leaves", sub: "Waiting for approval" },
    { label: "Admission Inquiries", value: String(records.filter((r) => r.module === "inquiries" && r.d.status !== "Admitted" && r.d.status !== "Not Interested").length), icon: UserPlus, go: "inquiries", sub: "Open inquiries to follow up" },
  ];
  // Open dashboard: only the six key stats stay on top as big cards;
  // every secondary stat moves into the collapsed More Insights area.
  const primaryLabels = new Set(["Total Students", "Total Teachers", "Attendance Today", "Fee Collected", "Alerts"]);
  const visibleCards = cards.filter((c) => props.allowed.includes(c.go));
  const primaryCards = visibleCards.filter((c) => primaryLabels.has(c.label) || c.label.startsWith("Messages"));
  const secondaryCards = visibleCards.filter((c) => !primaryCards.includes(c));
  const shortcuts = [
    { label: "Mark Attendance", go: "attendance", icon: CalendarCheck },
    { label: "Fees & Challans", go: "fees", icon: Wallet },
    { label: "Students", go: "students", icon: GraduationCap },
    { label: "Messages", go: "messages", icon: MessageSquare },
  ].filter((x) => props.allowed.includes(x.go));
  // Teacher lands straight on My Classes (only in-charge classes); Admin/Principal get the same
  // overview below the portion cards. Roles without attendance access
  // (Accountant/Reception by default) do not see present/absent lists.
  const allClasses = props.allowed.includes("attendance") ? (
    <AllClassesOverview
      settings={settings} records={records} role={props.role}
      portionView={props.portionView} allowedPortions={props.allowedPortions}
      onPortion={props.onPortion} allowed={props.allowed} busy={props.busy}
      onSample={props.onSample} totalRecords={props.totalRecords}
      invalidate={props.invalidate}
      assignedClasses={props.assignedClasses} teacherName={props.teacherName}
    />
  ) : null;
  // Individual teacher summary: in-charge class fees + teaching-class
  // latest result. `records` is already strictly scoped for a teacher,
  // so these totals can only ever cover their own students/classes.
  const teacherSummary = props.assignedClasses !== null ? (() => {
    const monthFees = fees.filter((f) => f.d.month === thisMonth()
      && f.d.year === String(new Date().getFullYear()));
    const feeSet = monthFees.length ? monthFees : fees;
    const exams = records.filter((r) => r.module === "exams");
    const latestType = Array.from(new Set(exams.map((e) => e.d.examType ?? "").filter(Boolean)))
      .sort((a, b) => exams.filter((e) => e.d.examType === b)
        .reduce((m, e) => ((e.d.date ?? "") > m ? (e.d.date ?? "") : m), "")
        .localeCompare(exams.filter((e) => e.d.examType === a)
          .reduce((m, e) => ((e.d.date ?? "") > m ? (e.d.date ?? "") : m), "")))[0] ?? "";
    const latest = exams.filter((e) => e.d.examType === latestType);
    const pcts = latest.map((e) => (num(e.d.totalMarks) ? (num(e.d.obtained) / num(e.d.totalMarks)) * 100 : 0));
    const passing = num(settings.passingMarks) || 40;
    return {
      feeLabel: monthFees.length ? `${thisMonth()} fees` : "All fees",
      collected: feeSet.reduce((s, f) => s + num(f.d.paidAmount), 0),
      pending: feeSet.reduce((s, f) => s + Math.max(0, feeTotal(f.d) - num(f.d.paidAmount)), 0),
      defaulters: feeSet.filter((f) => feeTotal(f.d) - num(f.d.paidAmount) > 0 && f.d.status !== "Waived").length,
      latestType,
      avg: pcts.length ? Math.round(pcts.reduce((s, x) => s + x, 0) / pcts.length) : 0,
      passPct: pcts.length ? Math.round((pcts.filter((p) => p >= passing).length / pcts.length) * 100) : 0,
      appeared: latest.length,
    };
  })() : null;
  return (
    <section>
      {props.assignedClasses !== null && props.currentTeacher && (
        <div className="relative overflow-hidden rounded-[2rem] mb-6 h-40 sm:h-48 shadow-lg border border-[var(--border)]">
          <img src={classroomImg} alt="Teacher teaching students in a bright classroom" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "70% center" }} />
          <div className="absolute inset-0" style={{ background: `linear-gradient(0deg, ${settings.theme}f2 0%, ${settings.theme}66 48%, transparent 78%)` }} aria-hidden="true" />
          <div className="relative h-full flex flex-col justify-end px-6 sm:px-8 pb-8 text-white max-w-2xl">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/85">Teacher Dashboard</p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold drop-shadow-lg leading-tight">Welcome, {props.teacherName || "Teacher"}</h2>
            <p className="text-base font-bold text-white drop-shadow mt-1.5">{settings.schoolName} • {props.portionLabel} • Mark your attendance and check Today&apos;s Periods below.</p>
            <p className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white text-[12px] font-extrabold shadow" style={{ color: settings.theme }}>
                <GraduationCap size={14} />
                {props.assignedClasses?.length
                  ? `In-charge: ${props.assignedClasses.map((e) => inChargeLabel(settings, e)).join(", ")}`
                  : "No in-charge class assigned yet"}
              </span>
              {props.teachingAssignments?.length ? (
                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/25 backdrop-blur text-[12px] font-extrabold text-white shadow">
                  <BookOpen size={14} />
                  Teaches: {props.teachingAssignments.map((e) => teachingLabel(settings, e)).join(", ")}
                </span>
              ) : null}
            </p>
          </div>
        </div>
      )}
      {props.assignedClasses !== null && props.currentTeacher && (
        <MyAttendanceCard settings={settings} teacher={props.currentTeacher}
          records={props.staffAttendance.filter((r) => staffRecordMatch(r, props.currentTeacher as Rec))}
          leaves={props.teacherLeaves.filter((r) =>
            (r.d.applicantName ?? "").trim() === (props.currentTeacher?.d.name ?? "").trim())}
          busy={props.busy} setBusy={props.setBusy} flash={props.flash}
          invalidate={props.invalidate} go={props.go} />
      )}
      {props.role === "Teacher" && allClasses}
      {props.assignedClasses !== null && (
        <>
          <button type="button" aria-label="Open messages from Admin and Principal"
            onClick={() => props.go("messages")}
            className="w-full text-left mb-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white" style={{ background: settings.theme }}>
              <Link2 size={12} />Linked with Admin & Principal
            </span>
            <span className="text-sm font-semibold flex-1 min-w-44">
              Your timetable, classes and messages update automatically when Admin/Principal makes a change.
            </span>
            {props.unreadMessages > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-extrabold">
                {props.unreadMessages} unread
              </span>
            )}
            <span className="text-sm font-extrabold" style={{ color: settings.theme }}>Open Messages →</span>
          </button>
          <TodaysPeriods settings={settings} periods={props.teacherPeriods}
            onOpen={() => props.go("timetable")} />
        </>
      )}
      {teacherSummary && (
        <div className="grid sm:grid-cols-2 gap-6 mb-6">
          <button type="button" aria-label="Open fees of my in-charge class" onClick={() => props.go("fees")}
            className="text-left bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4">
            <span className="flex items-center gap-2 font-display font-extrabold">
              <Wallet size={18} style={{ color: settings.theme }} />My Class Fees
              <span className="ml-auto text-[11px] font-bold text-[var(--dim)]">{teacherSummary.feeLabel}</span>
            </span>
            <span className="grid grid-cols-3 gap-2 mt-3 text-center">
              <span className="rounded-xl bg-[var(--surface2)] py-2 px-1">
                <strong className="block text-sm" style={{ color: settings.theme }}>{cur} {teacherSummary.collected.toLocaleString()}</strong>
                <span className="block text-[10px] font-extrabold text-[var(--dim)]">COLLECTED</span>
              </span>
              <span className="rounded-xl bg-[var(--surface2)] py-2 px-1">
                <strong className="block text-sm text-red-600">{cur} {teacherSummary.pending.toLocaleString()}</strong>
                <span className="block text-[10px] font-extrabold text-[var(--dim)]">PENDING</span>
              </span>
              <span className="rounded-xl bg-[var(--surface2)] py-2 px-1">
                <strong className="block text-sm text-red-600">{teacherSummary.defaulters}</strong>
                <span className="block text-[10px] font-extrabold text-[var(--dim)]">DEFAULTERS</span>
              </span>
            </span>
            <span className="block text-xs font-bold mt-2.5" style={{ color: settings.theme }}>
              {props.assignedClasses?.length
                ? `Only ${props.assignedClasses.map((e) => inChargeLabel(settings, e)).join(", ")} — tap to open →`
                : "No in-charge class assigned yet — tap for details →"}
            </span>
          </button>
          <button type="button" aria-label="Open results of classes I teach" onClick={() => props.go("exams")}
            className="text-left bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4">
            <span className="flex items-center gap-2 font-display font-extrabold">
              <Award size={18} style={{ color: settings.theme }} />My Teaching Classes — Results
              <span className="ml-auto text-[11px] font-bold text-[var(--dim)]">{teacherSummary.latestType || "No exam yet"}</span>
            </span>
            <span className="grid grid-cols-3 gap-2 mt-3 text-center">
              <span className="rounded-xl bg-[var(--surface2)] py-2 px-1">
                <strong className="block text-sm">{teacherSummary.appeared ? `${teacherSummary.avg}%` : "—"}</strong>
                <span className="block text-[10px] font-extrabold text-[var(--dim)]">AVERAGE</span>
              </span>
              <span className="rounded-xl bg-[var(--surface2)] py-2 px-1">
                <strong className="block text-sm" style={{ color: settings.theme }}>{teacherSummary.appeared ? `${teacherSummary.passPct}%` : "—"}</strong>
                <span className="block text-[10px] font-extrabold text-[var(--dim)]">PASS</span>
              </span>
              <span className="rounded-xl bg-[var(--surface2)] py-2 px-1">
                <strong className="block text-sm">{teacherSummary.appeared}</strong>
                <span className="block text-[10px] font-extrabold text-[var(--dim)]">RESULTS</span>
              </span>
            </span>
            <span className="block text-xs font-bold mt-2.5" style={{ color: settings.theme }}>
              {props.teachingAssignments?.length
                ? `Only ${props.teachingAssignments.map((e) => teachingLabel(settings, e)).join(", ")} — tap to open →`
                : "No teaching class assigned yet — tap for details →"}
            </span>
          </button>
        </div>
      )}
      <div className="relative overflow-hidden rounded-[2rem] p-5 sm:p-8 mb-6 text-white shadow-lg border border-[var(--border)] min-h-[12rem] sm:min-h-[13.5rem] flex">
        <img src={props.portionView === "girls" ? libraryImg : campusImg}
          alt={props.portionView === "girls" ? "Students reading in the library" : "School campus with students and school bus"}
          className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${settings.theme}8c 0%, ${settings.theme}33 34%, ${settings.theme}99 62%, ${settings.theme}f5 100%)` }} aria-hidden="true" />
        <div className="relative mt-auto w-full">
        <div className="flex items-center gap-4">
          <span className="rounded-3xl bg-white/95 p-1 shadow-lg shrink-0"><SchoolLogo settings={settings} portion={props.portionView} className="w-12 h-12 sm:w-14 sm:h-14" iconSize={32} /></span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wider drop-shadow">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold mt-1 leading-[1.05] drop-shadow-lg">{settings.schoolName} — Dashboard</h2>
          </div>
        </div>
        <p className="text-base font-semibold drop-shadow mt-2">{settings.tagline} • School timings {settings.schoolStart}–{settings.schoolEnd} • {settings.workingDays}</p>
        <p className="mt-2 inline-block px-3 py-1 rounded-full bg-white/25 backdrop-blur text-xs font-extrabold">
          Showing: {props.portionLabel}{props.portionView === "all" && props.allowedPortions.length > 1 ? " (combined)" : ""}
        </p>
        </div>
      </div>

      {props.totalRecords > 0 && records.length === 0 && (
        <div className="mb-6 bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-5 shadow-sm">
          <p className="font-bold mb-1">No records in {props.portionLabel} yet.</p>
          <p className="text-sm text-[var(--dim)]">Add students and teachers for this portion, switch to another portion above, or assign unassigned records from Settings.</p>
        </div>
      )}
      {props.totalRecords === 0 && (
        <div className="mb-6 bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-5 shadow-sm">
          <p className="font-bold mb-1">Welcome! Your system is empty and ready.</p>
          <p className="text-sm text-[var(--dim)] mb-3">Add students and teachers from the modules, or load sample data to see every feature working first. Sample data can be removed anytime from Settings.</p>
          <button type="button" disabled={props.busy} onClick={props.onSample} aria-label="Load sample data"
            className="px-5 py-3 rounded-xl text-white font-bold text-sm" style={{ background: settings.theme }}>
            {props.busy ? "Loading…" : "Load Sample Data"}
          </button>
        </div>
      )}

      {shortcuts.length > 0 && (
        <div className="mb-8" aria-label="Quick shortcuts">
          <h3 className="font-display text-xl font-extrabold mb-4">Quick Shortcuts</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {shortcuts.map((x) => (
              <button key={x.go} type="button" aria-label={`Quick shortcut: ${x.label}`} onClick={() => props.go(x.go)}
                className="flex items-center gap-4 text-left bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                <span className="inline-grid place-items-center w-14 h-14 rounded-2xl text-white shadow shrink-0" style={{ background: `linear-gradient(135deg, ${settings.theme}, var(--gold))` }}><x.icon size={27} /></span>
                <span className="font-display text-lg font-extrabold flex-1">{x.label}</span>
                <span className="text-xl font-extrabold" style={{ color: settings.theme }} aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-6 mb-8" aria-label="Key statistics">
        {primaryCards.map((c) => (
          <button key={c.label} type="button" aria-label={c.label} onClick={() => props.go(c.go)}
            className="text-left bg-[var(--surface)] border border-[var(--border)] rounded-[1.75rem] p-6 sm:p-7 shadow-md transition hover:-translate-y-0.5 hover:shadow-xl">
            <span className="inline-grid place-items-center w-14 h-14 rounded-2xl text-white shadow" style={{ background: `linear-gradient(135deg, ${settings.theme}, var(--gold))` }}><c.icon size={27} /></span>
            <p className="font-display text-3xl sm:text-4xl font-extrabold mt-4 leading-tight">{c.value}</p>
            <p className="text-sm font-bold text-[var(--dim)] mt-1">{c.label}</p>
            <p className="text-xs text-[var(--dim)] mt-1">{c.sub}</p>
          </button>
        ))}
      </div>

      {props.assignedClasses === null && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8" aria-label="Portion summary">
        {PORTIONS.filter((x) => props.allowedPortions.includes(x.key)).map((x) => {
          const mine = props.portionRecords.filter((r) => normalizePortion(r.d.portion) === x.key);
          const stu = mine.filter((r) => r.module === "students" && r.d.status !== "Left" && r.d.status !== "Graduated").length;
          const tea = mine.filter((r) => r.module === "teachers").length;
          const attToday = mine.filter((r) => r.module === "attendance" && r.d.date === today());
          const attPct = attToday.length ? Math.round((attToday.filter((r) => r.d.status === "Present" || r.d.status === "Late").length / attToday.length) * 100) : null;
          const collected = mine.filter((r) => r.module === "fees").reduce((sum, r) => sum + num(r.d.paidAmount), 0);
          const pending = mine.filter((r) => r.module === "fees").reduce((sum, r) => sum + Math.max(0, feeTotal(r.d) - num(r.d.paidAmount)), 0);
          const active = props.portionView === x.key;
          return (
            <button key={x.key} type="button" aria-label={`Open ${portionDisplayName(settings, x.key)} dashboard`}
              aria-pressed={active} onClick={() => props.onPortion(active ? "all" : x.key)}
              className="text-left rounded-[2rem] p-5 border-2 overflow-hidden shadow-lg transition hover:-translate-y-1 hover:shadow-xl"
              style={{ background: x.light, borderColor: active ? x.color : x.border, color: "#1f2937" }}>
              <img src={PORTION_IMAGES[x.key]?.src} alt={PORTION_IMAGES[x.key]?.alt ?? portionDisplayName(settings, x.key)}
                className="-mx-5 -mt-5 mb-4 h-24 sm:h-28 w-[calc(100%+2.5rem)] max-w-none object-cover" loading="lazy" />
              <span className="flex items-center gap-2">
                <span className="w-10 h-10 rounded-2xl grid place-items-center text-white shrink-0" style={portionPillStyle(x.key)}>
                  <x.icon size={20} />
                </span>
                <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight flex-1">{portionDisplayName(settings, x.key)}</span>
                {active && <span className="text-[11px] font-extrabold px-2 py-1 rounded-full text-white" style={portionPillStyle(x.key)}>VIEWING</span>}
              </span>
              <span className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 text-sm">
                <span className="text-[var(--dim)]">Students</span><strong className="text-right">{stu}</strong>
                <span className="text-[var(--dim)]">Teachers / Staff</span><strong className="text-right">{tea}</strong>
                <span className="text-[var(--dim)]">Attendance today</span><strong className="text-right">{attPct === null ? "Not marked" : `${attPct}%`}</strong>
                <span className="text-[var(--dim)]">Fee collected</span><strong className="text-right">{cur} {collected.toLocaleString()}</strong>
                <span className="text-[var(--dim)]">Fee pending</span><strong className="text-right text-red-600">{cur} {pending.toLocaleString()}</strong>
              </span>
              <span className="block text-xs font-bold mt-3" style={{ color: x.color }}>
                {active ? "Tap to view All Portions combined" : `Tap to open ${portionDisplayName(settings, x.key)} only →`}
              </span>
            </button>
          );
        })}
      </div>
      )}
      {props.unassignedCount > 0 && (
        <button type="button" aria-label="Assign unassigned records in Settings"
          onClick={() => props.go("settings")}
          className="w-full text-left mb-4 rounded-2xl border border-amber-300 bg-amber-50 text-amber-900 px-4 py-3 text-sm font-semibold">
          ⚠ {props.unassignedCount} record(s) have no portion yet (including old Islamic Portion records). Tap to assign them to Boys or Girls in Settings →
        </button>
      )}

      {props.role !== "Teacher" && allClasses && (
        <details className="group mb-8">
          <summary className="cursor-pointer list-none bg-[var(--surface)] border border-[var(--border)] rounded-3xl px-6 py-5 font-display font-extrabold text-lg flex items-center gap-2 shadow-sm">
            <CalendarCheck size={20} style={{ color: settings.theme }} />
            All Classes — Today&apos;s Attendance
            <span className="ml-auto text-sm font-bold text-[var(--dim)] group-open:hidden">Open</span>
            <span className="ml-auto text-sm font-bold text-[var(--dim)] hidden group-open:inline">Close</span>
          </summary>
          <div className="mt-6">{allClasses}</div>
        </details>
      )}

      <details className="group mb-8">
        <summary className="cursor-pointer list-none bg-[var(--surface)] border border-[var(--border)] rounded-3xl px-6 py-5 font-display font-extrabold text-lg flex items-center gap-2 shadow-sm">
          <BarChart3 size={20} style={{ color: settings.theme }} />
          More Insights — more stats, school life, fees, class strength, alerts &amp; events
          <span className="ml-auto text-sm font-bold text-[var(--dim)] group-open:hidden">Open</span>
          <span className="ml-auto text-sm font-bold text-[var(--dim)] hidden group-open:inline">Close</span>
        </summary>

        {secondaryCards.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 mt-6" aria-label="More statistics">
            {secondaryCards.map((c) => (
              <button key={c.label} type="button" aria-label={c.label} onClick={() => props.go(c.go)}
                className="text-left bg-[var(--surface)] border border-[var(--border)] rounded-[1.75rem] p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                <span className="inline-grid place-items-center w-12 h-12 rounded-2xl text-white shadow" style={{ background: `linear-gradient(135deg, ${settings.theme}, var(--gold))` }}><c.icon size={24} /></span>
                <p className="font-display text-2xl sm:text-3xl font-extrabold mt-3 leading-tight">{c.value}</p>
                <p className="text-sm font-bold text-[var(--dim)] mt-1">{c.label}</p>
                <p className="text-xs text-[var(--dim)] mt-1">{c.sub}</p>
              </button>
            ))}
          </div>
        )}
      <div className="mt-8" aria-label="School life pictures">
        <div className="flex items-center gap-2 mb-2.5">
          <Sparkles size={18} style={{ color: "var(--gold)" }} />
          <h3 className="font-display text-2xl font-extrabold">School Life</h3>
          <span className="text-xs font-semibold text-[var(--dim)]">Tap a picture to open that area</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {[
            { src: classroomImg, label: "Students & Classes", go: "students", alt: "Students learning in a classroom", portion: "", pos: "center" },
            { src: campusImg, label: "Boys Portion", go: "students", alt: "School campus with students and the school bus", portion: "boys", pos: "center" },
            { src: libraryImg, label: "Girls Portion", go: "students", alt: "Students reading together in the school library", portion: "girls", pos: "center" },
            { src: campusImg, label: "Transport & Campus", go: "transport", alt: "School bus in front of the campus", portion: "", pos: "30% center" },
          ].filter((g) => props.allowed.includes(g.go)).map((g) => (
            <button key={g.label} type="button" aria-label={`Open ${g.label}`}
              onClick={() => { if (g.portion) props.onPortion(g.portion); props.go(g.go); }}
              className="relative overflow-hidden rounded-[2rem] border border-[var(--border)] shadow-lg text-left h-40 sm:h-48 group transition hover:shadow-xl">
              <img src={g.src} alt={g.alt} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: g.pos ?? "center" }} loading="lazy" />
              <span className="absolute inset-x-0 bottom-0 px-5 pt-10 pb-4 font-display text-2xl font-extrabold" style={g.portion ? { background: `linear-gradient(transparent, ${portionLight(g.portion)}f2)`, color: portionColor(g.portion) } : { background: `linear-gradient(transparent, ${settings.theme}e6)`, color: "#fff" }}>
                {g.label} →
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {props.allowed.includes("fees") && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
          <h3 className="font-display font-bold mb-3 flex items-center gap-2"><TrendingUp size={17} />Fee Collection by Month</h3>
          {monthBars.length === 0 ? <p className="text-sm text-[var(--dim)]">No fee challans yet. Generate challans from the Fees module.</p> : (
            <div className="flex items-end gap-3 h-36">
              {monthBars.map((b) => (
                <div key={b.m} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                  <span className="text-[10px] font-bold text-[var(--dim)]">{cur} {(b.collected + b.pending).toLocaleString()}</span>
                  <div className="w-full max-w-12 rounded-t-lg overflow-hidden flex flex-col justify-end bg-red-200" style={{ height: `${Math.max(8, ((b.collected + b.pending) / maxBar) * 100)}%` }}>
                    <div style={{ height: `${b.collected + b.pending ? (b.collected / (b.collected + b.pending)) * 100 : 0}%`, background: settings.theme }} />
                  </div>
                  <span className="text-xs font-bold">{b.m}</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-[var(--dim)] mt-2">Green = collected • Light red = pending</p>
        </div>
        )}

        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
          <h3 className="font-display font-bold mb-3 flex items-center gap-2"><GraduationCap size={17} />Class Strength</h3>
          {classStrength.length === 0 ? <p className="text-sm text-[var(--dim)]">No active students yet.</p> : classStrength.slice(0, 5).map((x) => (
            <div key={x.c} className="flex items-center gap-2 mb-1.5 text-sm">
              <span className="w-20 font-semibold">{x.c}</span>
              <div className="flex-1 h-4 rounded-full bg-[var(--surface2)] overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${(x.n / maxClass) * 100}%`, background: settings.theme }} />
              </div>
              <span className="w-8 text-right font-bold">{x.n}</span>
            </div>
          ))}
          {props.allowed.includes("students") && <button type="button" className="text-sm font-bold mt-3" style={{ color: settings.theme }} onClick={() => props.go("students")}>View All Students →</button>}
        </div>

        {props.allowed.includes("fees") && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
          <h3 className="font-display font-bold mb-2 flex items-center gap-2"><AlertTriangle size={17} className="text-red-600" />Top Fee Defaulters</h3>
          {defaulters.length === 0 ? <p className="text-sm text-[var(--dim)]">No pending fees. Excellent!</p> : defaulters.map((f) => (
            <div key={f.id} className="flex items-center gap-2 py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
              <span className="flex-1 font-semibold truncate">{f.d.studentName} <span className="text-[var(--dim)] font-normal">({portionDisplayName(settings, f.d.portion)} • {f.d.className} • {f.d.month})</span></span>
              <span className="font-bold text-red-600">{cur} {(feeTotal(f.d) - num(f.d.paidAmount)).toLocaleString()}</span>
            </div>
          ))}
          {props.allowed.includes("fees") && <button type="button" className="text-sm font-bold mt-2" style={{ color: settings.theme }} onClick={() => props.go("fees")}>View All →</button>}
        </div>
        )}

        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
          <h3 className="font-display font-bold mb-2 flex items-center gap-2"><CalendarCheck size={17} />Absent Today ({absentToday.length})</h3>
          {absentToday.length === 0 ? <p className="text-sm text-[var(--dim)]">{props.todayCount ? "Everyone marked is present today." : "Attendance not marked yet today."}</p>
            : absentToday.slice(0, 5).map((a) => (
              <div key={a.id} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                <span className="flex-1 font-semibold">{a.d.studentName}</span><span className="text-[var(--dim)]">{portionDisplayName(settings, a.d.portion)} • {a.d.className}</span>
              </div>
            ))}
          {props.allowed.includes("attendance") && <button type="button" className="text-sm font-bold mt-2" style={{ color: settings.theme }} onClick={() => props.go("attendance")}>View All →</button>}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
          <h3 className="font-display font-bold mb-2 flex items-center gap-2"><Bell size={17} />Latest Alerts</h3>
          {props.alerts.length === 0 ? <p className="text-sm text-[var(--dim)]">No alerts. Everything is on track.</p>
            : props.alerts.slice(0, 5).map((a) => (
              <button key={a.id} type="button" aria-label={a.title} onClick={() => props.go(a.go, a.search ?? "")}
                className="flex w-full text-left items-start gap-2 py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${a.level === "urgent" ? "bg-red-600" : a.level === "warning" ? "bg-amber-500" : "bg-sky-500"}`} />
                <span className="flex-1 min-w-0"><strong className="block truncate">{a.title}</strong>
                <span className="block text-xs text-[var(--dim)] truncate">{a.detail}</span></span>
              </button>
            ))}
          {props.allowed.includes("alerts") && <button type="button" className="text-sm font-bold mt-2" style={{ color: settings.theme }} onClick={() => props.go("alerts")}>View All →</button>}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
          <h3 className="font-display font-bold mb-2 flex items-center gap-2"><CalendarDays size={17} />Upcoming Events & Notices</h3>
          {records.filter((r) => r.module === "events" && (r.d.date ?? "") >= today() && r.d.status !== "Cancelled")
            .sort((a, b) => (a.d.date ?? "").localeCompare(b.d.date ?? "")).slice(0, 3).map((e) => (
              <div key={e.id} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
                <span className="font-bold w-28 shrink-0">{e.d.date}</span>
                <span className="flex-1 font-semibold truncate">{e.d.title}</span>
                <span className="text-[var(--dim)]">{e.d.eventType}</span>
              </div>
            ))}
          {records.filter((r) => r.module === "notices" && r.d.status === "Published").slice(0, 2).map((n) => (
            <div key={n.id} className="flex py-1.5 border-b border-[var(--border)] last:border-0 text-sm">
              <Megaphone size={15} className="mt-0.5 mr-2 shrink-0" style={{ color: settings.theme }} />
              <span className="flex-1"><strong>{n.d.title}</strong> <span className="text-[var(--dim)]">— {n.d.message}</span></span>
            </div>
          ))}
          {records.filter((r) => r.module === "events" || r.module === "notices").length === 0 && (
            <p className="text-sm text-[var(--dim)]">No events or notices yet. Add them from Calendar & Events / Notice Board.</p>
          )}
          {props.allowed.includes("events") && <button type="button" className="text-sm font-bold mt-3" style={{ color: settings.theme }} onClick={() => props.go("events")}>View All →</button>}
        </div>
      </div>
      </details>

      {(props.pinned.length > 0 || props.recentViews.length > 0) && (
        <div className="flex flex-wrap items-center gap-2.5 mt-6">
          {props.pinned.length > 0 && <span className="text-xs font-extrabold text-[var(--dim)] flex items-center gap-1"><Star size={13} />PINNED</span>}
          {props.pinned.filter((k) => props.allowed.includes(k)).map((k) => (
            <button key={k} type="button" aria-label={`Open pinned ${k}`} onClick={() => props.go(k)}
              className="px-4 py-2.5 rounded-full text-white text-sm font-bold capitalize" style={{ background: settings.theme }}>
              {MODULES.find((m) => m.key === k)?.label ?? k}
            </button>
          ))}
          {props.recentViews.filter((k) => k !== "dashboard" && props.allowed.includes(k)).length > 0 && (
            <span className="text-xs font-extrabold text-[var(--dim)] ml-2">RECENT</span>
          )}
          {props.recentViews.filter((k) => k !== "dashboard" && props.allowed.includes(k)).slice(0, 5).map((k) => (
            <button key={k} type="button" aria-label={`Open recent ${k}`} onClick={() => props.go(k)}
              className="px-4 py-2.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-sm font-bold capitalize">
              {MODULES.find((m) => m.key === k)?.label ?? k}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Reports({ records, settings, cur, reportType, setReportType, portionLabel, portionView, allowed }: {
  records: Rec[]; settings: Record<string, string>; cur: string;
  reportType: string; setReportType: (v: string) => void; portionLabel: string; portionView: string;
  allowed: string[];
}) {
  // Only the report format selected in Settings → Print Formats is
  // shown/printed here; other formats are not offered in Reports.
  const format = num(settings.printFormat) || 1;
  const fees = records.filter((r) => r.module === "fees");
  const defs: Record<string, { label: string; rows: Record<string, string>[]; totalLabel: string; total: string }> = {
    "fee-defaulters": {
      label: "Fee Defaulters Report",
      rows: fees.filter((f) => f.d.status !== "Paid").map((f) => ({ Portion: portionDisplayName(settings, f.d.portion), Student: f.d.studentName ?? "", Class: f.d.className ?? "", Month: f.d.month ?? "", Total: String(feeTotal(f.d)), Paid: f.d.paidAmount ?? "0", Balance: String(feeTotal(f.d) - num(f.d.paidAmount)), Status: f.d.status ?? "" })),
      totalLabel: "Total Pending", total: `${cur} ${fees.filter((f) => f.d.status !== "Paid").reduce((s, f) => s + feeTotal(f.d) - num(f.d.paidAmount), 0).toLocaleString()}`,
    },
    "fee-collection": {
      label: "Fee Collection Report",
      rows: MONTHS.map((m) => ({ Month: m, Challans: String(fees.filter((f) => f.d.month === m).length), Collected: String(fees.filter((f) => f.d.month === m).reduce((s, f) => s + num(f.d.paidAmount), 0)), Pending: String(fees.filter((f) => f.d.month === m).reduce((s, f) => s + Math.max(0, feeTotal(f.d) - num(f.d.paidAmount)), 0)) })).filter((r) => r.Challans !== "0"),
      totalLabel: "Total Collected", total: `${cur} ${fees.reduce((s, f) => s + num(f.d.paidAmount), 0).toLocaleString()}`,
    },
    "class-strength": {
      label: "Class Strength Report",
      rows: (settings.classes || "").split(",").map((s) => s.trim()).filter(Boolean).map((c) => {
        const list = records.filter((r) => r.module === "students" && r.d.className === c);
        return { Class: c, Total: String(list.length), "Boys Portion": String(list.filter((s) => normalizePortion(s.d.portion) === "boys").length), "Girls Portion": String(list.filter((s) => normalizePortion(s.d.portion) === "girls").length), Unassigned: String(list.filter((s) => !normalizePortion(s.d.portion)).length), Active: String(list.filter((s) => s.d.status === "Active").length) };
      }).filter((r) => r.Total !== "0"),
      totalLabel: "Total Students", total: String(records.filter((r) => r.module === "students").length),
    },
    attendance: {
      label: "Attendance Summary Report",
      rows: Array.from(new Set(records.filter((r) => r.module === "attendance").map((r) => r.d.date))).sort().reverse().slice(0, 30).map((date) => {
        const list = records.filter((r) => r.module === "attendance" && r.d.date === date);
        const present = list.filter((r) => r.d.status === "Present" || r.d.status === "Late").length;
        return { Date: date ?? "", Marked: String(list.length), Present: String(present), Absent: String(list.filter((r) => r.d.status === "Absent").length), Percentage: `${list.length ? Math.round((present / list.length) * 100) : 0}%` };
      }),
      totalLabel: "Days Recorded", total: String(new Set(records.filter((r) => r.module === "attendance").map((r) => r.d.date)).size),
    },
    "exam-toppers": {
      label: "Exam Toppers Report",
      rows: (() => {
        const byStudent = new Map<string, { cls: string; portion: string; obt: number; max: number }>();
        records.filter((r) => r.module === "exams").forEach((r) => {
          const k = `${r.d.studentName}|${r.d.examType}`;
          const cur2 = byStudent.get(k) ?? { cls: r.d.className ?? "", portion: portionDisplayName(settings, r.d.portion), obt: 0, max: 0 };
          cur2.obt += num(r.d.obtained); cur2.max += num(r.d.totalMarks); byStudent.set(k, cur2);
        });
        return Array.from(byStudent.entries()).map(([k, v]) => {
          const [student, exam] = k.split("|");
          const pct = v.max ? Math.round((v.obt / v.max) * 100) : 0;
          return { Portion: v.portion, Student: student ?? "", Class: v.cls, Exam: exam ?? "", Obtained: String(v.obt), Total: String(v.max), Percentage: `${pct}%`, Grade: gradeOf(pct) };
        }).sort((a, b) => num(b.Percentage) - num(a.Percentage)).slice(0, 30);
      })(),
      totalLabel: "Students Ranked", total: String(new Set(records.filter((r) => r.module === "exams").map((r) => r.d.studentName)).size),
    },
    payroll: {
      label: "Payroll Report",
      rows: records.filter((r) => r.module === "payroll").map((r) => ({ Portion: portionDisplayName(settings, r.d.portion), Employee: r.d.teacherName ?? "", "Employee ID": r.d.employeeId ?? "", Month: `${r.d.month ?? ""} ${r.d.year ?? ""}`, Basic: r.d.basic ?? "", "Absent Days": r.d.absentDays ?? "0", "Absent Deduction": r.d.absentDeduction ?? "0", Net: String(payrollNet(r.d)), Approval: payrollApproval(r.d), Status: r.d.status ?? "" })),
      totalLabel: "Total Net Payroll", total: `${cur} ${records.filter((r) => r.module === "payroll").reduce((s, r) => s + payrollNet(r.d), 0).toLocaleString()}`,
    },
    accounts: {
      label: "Accounts Ledger Report",
      rows: records.filter((r) => r.module === "accounts").map((r) => ({ Portion: portionDisplayName(settings, r.d.portion), Title: r.d.title ?? "", Type: r.d.type ?? "", Category: r.d.category ?? "", Amount: r.d.amount ?? "", Date: r.d.date ?? "", Method: r.d.method ?? "", Status: r.d.status ?? "" })),
      totalLabel: "Net (Income - Expense)",
      total: `${cur} ${(records.filter((r) => r.module === "accounts" && r.d.type === "Income").reduce((s2, r) => s2 + num(r.d.amount), 0) - records.filter((r) => r.module === "accounts" && r.d.type === "Expense").reduce((s2, r) => s2 + num(r.d.amount), 0)).toLocaleString()}`,
    },
    expenses: {
      label: "Expenses Report",
      rows: records.filter((r) => r.module === "expenses" && r.d.status !== "Cancelled")
        .sort((a, b) => (b.d.date ?? "").localeCompare(a.d.date ?? ""))
        .map((r) => ({ Date: r.d.date ?? "", Expense: r.d.title ?? "", Category: r.d.category ?? "", "Paid To": r.d.paidTo ?? "", Method: r.d.method ?? "", "Receipt No": r.d.receiptNo ?? "", Portion: portionDisplayName(settings, r.d.portion), Amount: r.d.amount ?? "", Status: r.d.status ?? "" })),
      totalLabel: "Grand Total Expenses",
      total: `${cur} ${records.filter((r) => r.module === "expenses" && r.d.status !== "Cancelled").reduce((s2, r) => s2 + num(r.d.amount), 0).toLocaleString()}`,
    },
    leaves: {
      label: "Leave Applications Report",
      rows: records.filter((r) => r.module === "leaves").map((r) => ({ Portion: portionDisplayName(settings, r.d.portion), Applicant: r.d.applicantName ?? "", Type: r.d.applicantType ?? "", Class: r.d.className || "—", From: r.d.fromDate ?? "", To: r.d.toDate ?? "", LeaveType: r.d.leaveType ?? "", Status: r.d.status ?? "" })),
      totalLabel: "Pending Approvals", total: String(records.filter((r) => r.module === "leaves" && r.d.status === "Pending").length),
    },
    "staff-attendance": {
      label: "Staff Attendance Report",
      rows: Array.from(new Set(records.filter((r) => r.module === "staffAttendance").map((r) => r.d.teacherName))).map((name) => {
        const list = records.filter((r) => r.module === "staffAttendance" && r.d.teacherName === name);
        const present = list.filter((r) => r.d.status === "Present" || r.d.status === "Late" || r.d.status === "Half Day").length;
        return { Employee: name ?? "", "Employee ID": list[0]?.d.employeeId ?? "", Portion: portionDisplayName(settings, list[0]?.d.portion), Days: String(list.length), Present: String(list.filter((r) => r.d.status === "Present").length), Late: String(list.filter((r) => r.d.status === "Late").length), Absent: String(list.filter((r) => r.d.status === "Absent").length), Leave: String(list.filter((r) => r.d.status === "On Leave").length), Percentage: `${list.length ? Math.round((present / list.length) * 100) : 0}%` };
      }),
      totalLabel: "Staff Tracked", total: String(new Set(records.filter((r) => r.module === "staffAttendance").map((r) => r.d.teacherName)).size),
    },
    inquiries: {
      label: "Admission Inquiries Report",
      rows: records.filter((r) => r.module === "inquiries").map((r) => ({ Portion: portionDisplayName(settings, r.d.portion), Student: r.d.studentName ?? "", Parent: r.d.parentName ?? "", Phone: r.d.phone ?? "", Class: r.d.className ?? "", Source: r.d.source ?? "", FollowUp: r.d.followUpDate ?? "", Status: r.d.status ?? "" })),
      totalLabel: "Admitted", total: String(records.filter((r) => r.module === "inquiries" && r.d.status === "Admitted").length),
    },
    transport: {
      label: "Transport Report",
      rows: records.filter((r) => r.module === "transport").map((r) => ({ Portion: portionDisplayName(settings, r.d.portion), Route: r.d.routeName ?? "", Vehicle: r.d.vehicleNo ?? "", Driver: r.d.driver ?? "", Capacity: r.d.capacity ?? "", Students: r.d.assignedStudents ?? "", Charges: r.d.monthlyCharges ?? "", Status: r.d.status ?? "" })),
      totalLabel: "Students Riding", total: String(records.filter((r) => r.module === "transport").reduce((s, r) => s + num(r.d.assignedStudents), 0)),
    },
  };
  const visibleDefs = Object.fromEntries(Object.entries(defs).filter(([k]) =>
    (k !== "payroll" || allowed.includes("payroll"))
    && (k !== "accounts" || allowed.includes("accounts"))
    && (k !== "expenses" || allowed.includes("expenses"))));
  const def = visibleDefs[reportType] ?? visibleDefs["fee-defaulters"];
  const cols = def && def.rows.length ? Object.keys(def.rows[0] ?? {}) : [];
  const color = FORMAT_COLORS[format - 1] ?? "#065f46";
  return (
    <section>
      <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight mb-1">Reports
        <span className="ml-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-bold align-middle" style={portionView === "boys" || portionView === "girls" ? portionPillStyle(portionView) : { background: settings.theme, color: "#fff" }}>{portionLabel}</span>
      </h2>
      <p className="text-sm text-[var(--dim)] mb-3">Reports follow the portion switcher — pick Boys or Girls above for that wing only, or All Portions for combined totals.</p>
      <div className="flex flex-wrap gap-2 mb-3">
        {Object.entries(visibleDefs).map(([k, v]) => (
          <button key={k} type="button" aria-label={v.label} onClick={() => setReportType(k)}
            className={`px-3 py-2 rounded-xl text-sm font-bold ${reportType === k ? "text-white" : "bg-[var(--surface)] border border-[var(--border)]"}`}
            style={reportType === k ? { background: settings.theme } : undefined}>{v.label.replace(" Report", "")}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-white"
          style={{ background: FORMAT_COLORS[format - 1] ?? "#065f46" }}>
          Print Format: {format}. {FORMAT_NAMES[format - 1] ?? ""}
        </span>
        <span className="text-[11px] font-semibold text-[var(--dim)]">
          Selected in Settings → Print Formats — change it there only.
        </span>
        <span className="flex-1" />
        <button type="button" aria-label="Export report CSV" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold"
          onClick={() => def && download(`${reportType}.csv`, toCsv(def.rows), "text/csv")}><Download size={16} />CSV</button>
        <button type="button" data-print-now="1" aria-label="Print report now" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-sm font-bold"
          style={{ background: settings.theme }}
          onClick={() => {
            const el = document.getElementById("report-print");
            const html = docPrintHtml(settings, "report", def?.label ?? "Report", el?.outerHTML ?? "");
            if (!openPrintDialog(html)) download(`${reportType}-format${format}.html`, html, "text/html");
          }}><Printer size={16} />Print Now</button>
      </div>

      <div id="report-print" style={{
        background: "#fff", color: "#111", borderRadius: 14, padding: format === 5 ? 0 : 22, overflow: "hidden",
        border: format === 3 ? `4px double ${color}` : format === 2 ? undefined : `2px solid ${color}`,
        borderTop: format === 2 ? `14px solid ${color}` : undefined,
        fontFamily: format === 4 ? "Georgia, serif" : undefined,
      }}>
        <div style={format === 5 ? { background: color, color: "#fff", padding: "16px 22px", textAlign: "center" } : { textAlign: "center", borderBottom: `2px solid ${color}`, paddingBottom: 10, marginBottom: 14 }}>
          {logoFor(settings, portionView) && (
            <img src={logoFor(settings, portionView)} alt={`${settings.schoolName} logo`}
              style={{ width: 68, height: 68, objectFit: "contain", margin: "0 auto 6px", display: "block", background: "#fff", borderRadius: 12, padding: 4 }} />
          )}
          <div style={{ fontSize: 22, fontWeight: 800 }}>{settings.schoolName}</div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>{settings.tagline} • Session {settings.session}</div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6, color: format === 5 ? "#fff" : color }}>{def?.label}</div>
          <div style={{ fontSize: 12, fontWeight: 700 }}>Portion: {portionLabel}</div>
          <div style={{ fontSize: 11, opacity: 0.75 }}>Generated on {today()}</div>
        </div>
        <div style={format === 5 ? { padding: "14px 22px 22px" } : undefined}>
          {!def || def.rows.length === 0 ? <p style={{ fontSize: 14, opacity: 0.7 }}>No data for this report yet.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 480 }}>
                <thead><tr style={{ background: color, color: "#fff" }}>{cols.map((c) => <th key={c} style={{ textAlign: "left", padding: 8 }}>{c}</th>)}</tr></thead>
                <tbody>
                  {def.rows.map((r, i) => (
                    <tr key={i} style={{ borderBottom: "1px solid #e5e7eb", background: i % 2 ? "#f9fafb" : "#fff" }}>
                      {cols.map((c) => <td key={c} style={{ padding: 8 }}>{r[c]}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16, fontWeight: 800, fontSize: 15, color }}>
            <span>{def?.totalLabel}</span><span>{def?.total}</span>
          </div>
        </div>
      </div>
      <AnalyticsCharts records={records} settings={settings} cur={cur} />
      <CustomReportBuilder records={records} settings={settings} cur={cur} />
    </section>
  );
}


function CustomReportBuilder({ records, settings, cur }: { records: Rec[]; settings: Record<string, string>; cur: string }) {
  const [moduleKey, setModuleKey] = useState("students");
  const [statusF, setStatusF] = useState("All");
  const [classF, setClassF] = useState("All");
  const [monthF, setMonthF] = useState("All");
  const [portionF, setPortionF] = useState("All");
  const [fromF, setFromF] = useState("");
  const [toF, setToF] = useState("");
  const cfg = MODULES.find((m) => m.key === moduleKey);
  const dateOf = (r: Rec) => r.d.date || r.d.dueDate || r.d.fromDate || r.d.paymentDate || r.d.admissionDate || r.d.joiningDate || "";
  const rows = records.filter((r) => r.module === moduleKey)
    .filter((r) => portionF === "All" || portionDisplayName(settings, r.d.portion) === portionF)
    .filter((r) => statusF === "All" || r.d.status === statusF)
    .filter((r) => classF === "All" || r.d.className === classF)
    .filter((r) => monthF === "All" || r.d.month === monthF)
    .filter((r) => !fromF || dateOf(r) >= fromF)
    .filter((r) => !toF || (dateOf(r) && dateOf(r) <= toF));
  const cols = cfg ? cfg.cols : [];
  const statuses = Array.from(new Set(records.filter((r) => r.module === moduleKey).map((r) => r.d.status).filter(Boolean) as string[]));
  const classes = Array.from(new Set(records.filter((r) => r.module === moduleKey).map((r) => r.d.className).filter(Boolean) as string[]));
  const moneyTotal = rows.reduce((s2, r) => s2 + (num(r.d.amount) || (r.module === "fees" ? feeTotal(r.d) - num(r.d.paidAmount) : 0) || (r.module === "payroll" ? payrollNet(r.d) : 0)), 0);
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 mt-5">
      <h3 className="font-display font-bold mb-1 flex items-center gap-2"><Sparkles size={18} />Custom Report Builder</h3>
      <p className="text-xs text-[var(--dim)] mb-3">Pick any module and filters, preview live, then export CSV or print straight away. {rows.length} row(s){moneyTotal ? ` • money total ${cur} ${moneyTotal.toLocaleString()}` : ""}.</p>
      <div className="flex flex-wrap gap-2 mb-3">
        <select aria-label="Custom report module" className={panelInput} value={moduleKey}
          onChange={(e) => { setModuleKey(e.target.value); setStatusF("All"); setClassF("All"); setMonthF("All"); }}>
          {MODULES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <select aria-label="Custom report portion" className={panelInput} value={portionF} onChange={(e) => setPortionF(e.target.value)}>
          <option>All</option>
          {PORTIONS.map((x) => <option key={x.key}>{portionDisplayName(settings, x.key)}</option>)}
          <option>Shared (All Portions)</option><option>Unassigned</option>
        </select>
        <select aria-label="Custom report status" className={panelInput} value={statusF} onChange={(e) => setStatusF(e.target.value)}>
          <option>All</option>{statuses.map((x) => <option key={x}>{x}</option>)}
        </select>
        <select aria-label="Custom report class" className={panelInput} value={classF} onChange={(e) => setClassF(e.target.value)}>
          <option>All</option>{classes.map((x) => <option key={x}>{x}</option>)}
        </select>
        <select aria-label="Custom report month" className={panelInput} value={monthF} onChange={(e) => setMonthF(e.target.value)}>
          <option>All</option>{MONTHS.map((x) => <option key={x}>{x}</option>)}
        </select>
        <input aria-label="Custom report from date" type="date" className={panelInput} value={fromF} onChange={(e) => setFromF(e.target.value)} />
        <input aria-label="Custom report to date" type="date" className={panelInput} value={toF} onChange={(e) => setToF(e.target.value)} />
        <button type="button" className={panelBtn} aria-label="Export custom report CSV"
          onClick={() => download(`custom-${moduleKey}-report.csv`, toCsv(rows.map((r) => Object.fromEntries(cols.map((c) => [c, cellValue(r, c, cur, settings)])))), "text/csv")}>
          <Download size={14} />Export CSV</button>
        <button type="button" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-white text-sm font-bold" style={{ background: settings.theme }}
          data-print-now="1" aria-label="Print custom report now"
          onClick={() => {
            const head = cols.map((c) => `<th style="text-align:left;padding:8px;background:${escapeHtml(settings.theme ?? "#065f46")};color:#fff">${escapeHtml(c)}</th>`).join("");
            const body = rows.map((r) => `<tr>${cols.map((c) => `<td style="padding:8px;border-bottom:1px solid #e5e7eb">${escapeHtml(cellValue(r, c, cur, settings))}</td>`).join("")}</tr>`).join("");
            const html = docPrintHtml(settings, "report", `${cfg?.label ?? "Report"} Report`, `<h1>${escapeHtml(settings.schoolName ?? "")}</h1><h2>${escapeHtml(cfg?.label ?? "")} Custom Report • Portion: ${escapeHtml(portionF)} • Session ${escapeHtml(settings.session ?? "")}</h2><p>Generated ${today()} • ${rows.length} rows</p><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`);
            if (!openPrintDialog(html)) download(`custom-${moduleKey}-report.html`, html, "text/html");
          }}><Printer size={14} />Print Now</button>
      </div>
      {rows.length === 0 ? <p className="text-sm text-[var(--dim)]">No rows match these filters.</p> : (
        <div className="wide-table-scroll overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead><tr className="bg-[var(--surface2)] text-left">
              {cols.map((c) => <th key={c} className="px-3 py-2 font-bold capitalize whitespace-nowrap">{c.replace(/([A-Z])/g, " $1")}</th>)}
            </tr></thead>
            <tbody>
              {rows.slice(0, 50).map((r) => (
                <tr key={r.id} className="border-t border-[var(--border)]">
                  {cols.map((c) => <td key={c} className="px-3 py-2 whitespace-nowrap">{c === "status" ? <StatusPill value={r.d.status ?? ""} /> : cellValue(r, c, cur, settings)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 50 && <p className="text-xs text-[var(--dim)] mt-2">Showing first 50 of {rows.length} rows in preview. Export includes all rows.</p>}
        </div>
      )}
    </div>
  );
}

function AnalyticsCharts({ records, settings, cur }: { records: Rec[]; settings: Record<string, string>; cur: string }) {
  const theme = settings.theme ?? "#065f46";
  const by = (m: string) => records.filter((r) => r.module === m);
  const subjectAvg = SUBJECTS.map((sub) => {
    const list = by("exams").filter((e) => e.d.subject === sub && num(e.d.totalMarks) > 0);
    return { sub, avg: list.length ? Math.round(list.reduce((s2, e) => s2 + (num(e.d.obtained) / num(e.d.totalMarks)) * 100, 0) / list.length) : -1 };
  }).filter((x) => x.avg >= 0).sort((a, b) => b.avg - a.avg).slice(0, 8);
  const incomeExpense = MONTHS.map((m) => {
    const rows = by("accounts").filter((a) => MONTHS[new Date(`${a.d.date || today()}T00:00:00`).getMonth()] === m);
    return { m: m.slice(0, 3), income: rows.filter((a) => a.d.type === "Income").reduce((s2, a) => s2 + num(a.d.amount), 0), expense: rows.filter((a) => a.d.type === "Expense").reduce((s2, a) => s2 + num(a.d.amount), 0) };
  }).filter((x) => x.income + x.expense > 0);
  const maxIE = Math.max(1, ...incomeExpense.map((x) => Math.max(x.income, x.expense)));
  const payrollMonths = MONTHS.map((m) => ({ m, total: by("payroll").filter((x) => x.d.month === m).reduce((s2, x) => s2 + payrollNet(x.d), 0) })).filter((x) => x.total > 0);
  const maxPay = Math.max(1, ...payrollMonths.map((x) => x.total));
  const attClasses = Array.from(new Set(by("attendance").map((a) => a.d.className).filter(Boolean) as string[])).map((c) => {
    const list = by("attendance").filter((a) => a.d.className === c);
    return { c, pct: list.length ? Math.round((list.filter((a) => a.d.status === "Present" || a.d.status === "Late").length / list.length) * 100) : 0 };
  }).sort((a, b) => b.pct - a.pct).slice(0, 8);
  return (
    <div className="grid lg:grid-cols-2 gap-4 mt-5">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
        <h3 className="font-display font-bold mb-3">Exam Average by Subject</h3>
        {subjectAvg.length === 0 ? <p className="text-sm text-[var(--dim)]">No exam results yet.</p>
          : subjectAvg.map((x) => <MiniBar key={x.sub} label={x.sub} value={x.avg} max={100} suffix={`% (${gradeOf(x.avg)})`} theme={theme} />)}
      </div>
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
        <h3 className="font-display font-bold mb-3">Attendance % by Class</h3>
        {attClasses.length === 0 ? <p className="text-sm text-[var(--dim)]">No attendance marked yet.</p>
          : attClasses.map((x) => <MiniBar key={x.c} label={x.c} value={x.pct} max={100} suffix="%" theme={theme} />)}
      </div>
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
        <h3 className="font-display font-bold mb-3">Income vs Expense by Month ({cur})</h3>
        {incomeExpense.length === 0 ? <p className="text-sm text-[var(--dim)]">No accounts entries yet.</p> : incomeExpense.map((x) => (
          <div key={x.m} className="mb-2">
            <MiniBar label={`${x.m} income`} value={x.income} max={maxIE} theme={theme} />
            <MiniBar label={`${x.m} expense`} value={x.expense} max={maxIE} theme="#dc2626" />
          </div>
        ))}
      </div>
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6">
        <h3 className="font-display font-bold mb-3">Payroll Cost by Month ({cur})</h3>
        {payrollMonths.length === 0 ? <p className="text-sm text-[var(--dim)]">No salary slips yet.</p>
          : payrollMonths.map((x) => <MiniBar key={x.m} label={x.m} value={x.total} max={maxPay} theme={theme} />)}
      </div>
    </div>
  );
}

function SettingsPanel({ draft, setDraft, records, busy, setBusy, flash, invalidate, onSample, role, nextEmployeeId }: {
  draft: Record<string, string>; setDraft: (d: Record<string, string>) => void; records: Rec[];
  busy: boolean; setBusy: (b: boolean) => void; flash: (m: string) => void;
  invalidate: () => void; onSample: () => void; role: string; nextEmployeeId: string;
}) {
  const inputCls = "w-full rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-3 text-[15px] mt-1.5";
  const set = (k: string, v: string) => setDraft({ ...draft, [k]: v });
  const users: Record<string, string> = (() => { try { return JSON.parse(draft.users || "{}") as Record<string, string>; } catch { return {}; } })();
  const enabled = (draft.enabledModules || "").split(",").filter(Boolean);
  const [wipeConfirm, setWipeConfirm] = useState("");
  const [assignTarget, setAssignTarget] = useState("boys");
  const [assignScope, setAssignScope] = useState("all");
  const [logoError, setLogoError] = useState("");
  const [printerForm, setPrinterForm] = useState({ id: "", name: "", type: "A4", paper: "A4", copies: "1", margin: "10", isDefault: false });
  const [printerError, setPrinterError] = useState("");
  const [usbConnecting, setUsbConnecting] = useState(false);
  const [usbMessage, setUsbMessage] = useState("");
  const [usbGranted, setUsbGranted] = useState<UsbPrinterDevice[]>([]);
  const [themeForm, setThemeForm] = useState<CustomTheme>({
    id: "", name: "", primary: "#065f46", accent: "#f59e0b",
    bg: "#e9f4ee", sidebar: "#ffffff", surface: "#ffffff", text: "#10231a",
  });
  const [themeError, setThemeError] = useState("");
  /* Keyboard shortcuts editor: Change → press the new key combo →
     Save. Saved at once into server settings (keyboardShortcuts),
     so the new keys work immediately and after reload/login. */
  const [shortcutCapture, setShortcutCapture] = useState<ShortcutId | null>(null);
  const [shortcutPending, setShortcutPending] = useState<{ id: ShortcutId; combo: string } | null>(null);
  const [shortcutError, setShortcutError] = useState("");
  async function persistShortcuts(next: Record<ShortcutId, string>, message: string) {
    const prevDraft = draft;
    setDraft({ ...draft, keyboardShortcuts: JSON.stringify(next) });
    setBusy(true);
    try {
      await api.saveSettings({ entries: [{ key: "keyboardShortcuts", value: JSON.stringify(next) }] });
      invalidate(); flash(message);
      return true;
    } catch {
      setDraft(prevDraft);
      setShortcutError("Shortcut save nahi ho saka — dobara try karein.");
      return false;
    } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!shortcutCapture) return;
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") { setShortcutCapture(null); setShortcutError(""); return; }
      if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
      const combo = eventShortcutCombo(e);
      if (!combo) {
        setShortcutError("Ye key nahi chalegi — Ctrl ya Alt ke sath koi letter/number dabayein (maslan Ctrl + Shift + S), ya F-key. Browser ki reserved keys (Ctrl+T/W/N) bhi nahi chalti.");
        return;
      }
      const current = parseKeyboardShortcuts(draft);
      const clash = SHORTCUT_DEFS.find((d) => d.id !== shortcutCapture && current[d.id] === combo);
      if (clash) {
        setShortcutError(`${formatShortcutCombo(combo)} pehle se "${clash.action}" ke liye hai — koi aur key dabayein, ya Esc se cancel karein.`);
        return;
      }
      setShortcutError("");
      setShortcutPending({ id: shortcutCapture, combo });
      setShortcutCapture(null);
    };
    window.addEventListener("keydown", onCapture, true);
    return () => window.removeEventListener("keydown", onCapture, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortcutCapture, draft.keyboardShortcuts]);
  const usbAvailable = usbApi() !== undefined;
  /* USB devices the user already gave this browser permission for
     (Chrome remembers the grant, so they can be re-added in one
     click without the picker). */
  useEffect(() => {
    const usb = usbApi();
    if (!usb || typeof usb.getDevices !== "function") return;
    let alive = true;
    usb.getDevices()
      .then((devices) => { if (alive) setUsbGranted(devices); })
      .catch(() => { /* permission list unavailable; Connect button still works */ });
    return () => { alive = false; };
  }, []);
  const canEditLogo = role === "Admin" || role === "Principal";
  async function persistLogo(key: string, value: string, label: string) {
    setDraft({ ...draft, [key]: value });
    setBusy(true);
    try {
      await api.saveSettings({ entries: [{ key, value }] });
      invalidate();
      flash(value ? `${label} saved. It now appears on the login screen, header, dashboard and print formats.`
        : `${label} removed.`);
    } catch { flash("Could not save the logo. Please try a smaller image."); }
    finally { setBusy(false); }
  }
  async function applyTheme(themeKey: string, primary: string, name: string) {
    setDraft({ ...draft, themeName: themeKey, theme: primary });
    setBusy(true);
    try {
      await api.saveSettings({ entries: [{ key: "themeName", value: themeKey }, { key: "theme", value: primary }] });
      invalidate();
      flash(`${name} theme applied everywhere — login, sidebar, buttons and dashboard.`);
    } catch { flash("Could not apply the theme. Please try again."); }
    finally { setBusy(false); }
  }

  /* Custom themes: saved immediately (like logo/theme) into the
     customThemes setting; applying one also saves themeName/theme so
     it stays applied after reload and on every device. */
  async function persistCustomThemes(next: CustomTheme[], apply: CustomTheme | null, message: string) {
    const entries = [{ key: "customThemes", value: JSON.stringify(next) }];
    const nextDraft: Record<string, string> = { ...draft, customThemes: JSON.stringify(next) };
    if (apply) {
      entries.push({ key: "themeName", value: `custom:${apply.id}` }, { key: "theme", value: apply.primary });
      nextDraft.themeName = `custom:${apply.id}`;
      nextDraft.theme = apply.primary;
    }
    setDraft(nextDraft);
    setBusy(true);
    try {
      await api.saveSettings({ entries });
      invalidate(); flash(message);
      return true;
    } catch {
      setDraft(draft);
      flash("Could not save the theme. Please try again.");
      return false;
    } finally { setBusy(false); }
  }
  async function saveCustomTheme() {
    const name = themeForm.name.trim();
    if (!name) { setThemeError("Theme name likhein — pehle theme ka naam dein."); return; }
    const colours = [themeForm.primary, themeForm.accent, themeForm.bg, themeForm.sidebar, themeForm.surface, themeForm.text];
    if (!colours.every((c) => HEX_RE.test(c))) { setThemeError("Har colour sahi hex hona chahiye, maslan #065f46."); return; }
    const existing = parseCustomThemes(draft);
    if (existing.some((t) => t.id !== themeForm.id && t.name.trim().toLowerCase() === name.toLowerCase())) {
      setThemeError(`"${name}" naam ka theme pehle se hai — doosra naam dein ya usi ko Edit karein.`);
      return;
    }
    setThemeError("");
    const isNew = !themeForm.id;
    const saved: CustomTheme = {
      ...themeForm, name,
      id: themeForm.id || `t${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
    };
    const next = isNew ? [...existing, saved] : existing.map((t) => (t.id === saved.id ? saved : t));
    const wasActive = draft.themeName === `custom:${saved.id}`;
    const ok = await persistCustomThemes(next, isNew || wasActive ? saved : null,
      isNew ? `"${name}" theme save ho gaya aur apply bhi ho gaya — poori app par yehi theme rahega.`
        : wasActive ? `"${name}" theme update ho gaya aur applied hai.`
        : `"${name}" theme update ho gaya. Apply karne ke liye neeche list se Apply dabayein.`);
    if (ok) setThemeForm(saved);
  }
  async function deleteCustomTheme(t: CustomTheme) {
    if (typeof window !== "undefined" && !window.confirm(`"${t.name}" theme delete kar dein?`)) return;
    const next = parseCustomThemes(draft).filter((x) => x.id !== t.id);
    const wasActive = draft.themeName === `custom:${t.id}`;
    if (themeForm.id === t.id) {
      setThemeForm({ id: "", name: "", primary: "#065f46", accent: "#f59e0b", bg: "#e9f4ee", sidebar: "#ffffff", surface: "#ffffff", text: "#10231a" });
    }
    if (wasActive) {
      const entries = [
        { key: "customThemes", value: JSON.stringify(next) },
        { key: "themeName", value: "emerald-gold" }, { key: "theme", value: "#065f46" },
      ];
      setDraft({ ...draft, customThemes: JSON.stringify(next), themeName: "emerald-gold", theme: "#065f46" });
      setBusy(true);
      try {
        await api.saveSettings({ entries });
        invalidate();
        flash(`"${t.name}" theme delete ho gaya — Emerald Gold theme wapas apply ho gaya.`);
      } catch { setDraft(draft); flash("Could not delete the theme. Please try again."); }
      finally { setBusy(false); }
      return;
    }
    await persistCustomThemes(next, null, `"${t.name}" theme delete ho gaya.`);
  }

  /* Printer profiles: saved immediately (like logo/theme) into the
     printers + printerDefaults settings keys. */
  async function persistPrinters(next: PrinterProfile[], defaults: Record<string, string>, message: string): Promise<boolean> {
    setDraft({ ...draft, printers: JSON.stringify(next), printerDefaults: JSON.stringify(defaults) });
    setBusy(true);
    try {
      await api.saveSettings({ entries: [
        { key: "printers", value: JSON.stringify(next) },
        { key: "printerDefaults", value: JSON.stringify(defaults) },
      ] });
      invalidate(); flash(message);
      return true;
    } catch (e) {
      // Revert the draft so an unsaved printer never looks saved.
      setDraft(draft);
      flash(`Could not save printers: ${e instanceof Error ? e.message : "please try again."}`);
      return false;
    }
    finally { setBusy(false); }
  }
  function testPrintPrinter(profile: PrinterProfile) {
    const html = wrapPrintHtml("Printer Test",
      `<div style="text-align:center;padding:24px"><h1>${escapeHtml(draft.schoolName || "School")}</h1>`
      + `<h2>Printer Test</h2><p>${escapeHtml(printerSummary(profile))}</p>`
      + `<p>If this page printed on the right paper, this printer is ready. Fee challan prints 3 copies on one A4 page: School Copy, Parent Copy, Record Copy.</p></div>`, profile);
    if (openPrintDialog(html)) {
      flash(`Print dialog opening for ${profile.name} — your connected printer will appear there, just press Print.`);
    } else {
      download(`test-print-${profile.name.replace(/\s+/g, "-").toLowerCase()}.html`, html, "text/html");
      flash("The browser blocked the print dialog, so the test print file was downloaded — open it to print.");
    }
  }
  /* Save a USB printer the user selected in Chrome's permission
     picker as the permanent default for every document. */
  async function addUsbPrinter(device: UsbPrinterDevice) {
    const name = usbDeviceName(device);
    const id = usbPrinterId(device);
    const current = parsePrinters(draft);
    const existing = current.find((x) => x.id === id);
    const profile: PrinterProfile = {
      id, name,
      type: existing?.type ?? "A4", paper: existing?.paper ?? "A4",
      copies: existing?.copies ?? 1, margin: existing?.margin ?? 8,
      isDefault: true, connection: "USB",
      usbVendorId: device.vendorId, usbProductId: device.productId,
    };
    const next = [...current.filter((x) => x.id !== id).map((x) => ({ ...x, isDefault: false })), profile];
    const allDefaults = Object.fromEntries(PRINT_DOCS.map((d) => [d.kind, profile.id]));
    const saved = await persistPrinters(next, allDefaults,
      `Printer "${name}" connected by USB and saved as the permanent default printer for every document. Press Test Print to check it.`);
    setUsbMessage(saved
      ? `Connected: ${name} is now your permanent default printer (USB). Press Test Print below — the print dialog opens and your connected printer appears there, just press Print.`
      : `Printer "${name}" was selected, but it could not be saved. Please press Connect Printer and try again.`);
  }
  /* Connect Printer button: Chrome shows its own permission picker
     (WebUSB). classCode 7 = printer class; "show all" is the
     fallback for printers that do not report that class. */
  async function connectUsbPrinter(showAll: boolean) {
    if (usbConnecting) return;
    setUsbMessage("");
    const usb = usbApi();
    if (!usb) {
      setUsbMessage("USB printer permission (WebUSB) is not available in this browser or window. Open this software in Chrome or Edge on the computer connected to the printer and press Connect Printer there. For a normal A4 printer there is no problem: press any Print button — the print dialog opens and the connected printer appears there, just press Print. You can also add the printer manually below.");
      return;
    }
    setUsbConnecting(true);
    try {
      const device = await usb.requestDevice({ filters: showAll ? [] : [{ classCode: 7 }] });
      await addUsbPrinter(device);
      if (typeof usb.getDevices === "function") {
        usb.getDevices().then(setUsbGranted).catch(() => { /* list refresh is optional */ });
      }
    } catch (e) {
      const errorName = e instanceof Error ? e.name : "";
      if (errorName === "NotFoundError") {
        setUsbMessage(showAll
          ? "No USB device was selected. Make sure the printer is switched on and connected to this computer by USB cable, then press Connect Printer again. For a normal A4 / Wi-Fi printer, press any Print button — the print dialog opens and the connected printer appears there."
          : "No USB printer was selected, or none was found. Make sure the printer is switched on and connected by USB cable, then try again — or press \"Printer Not Showing? Show All USB Devices\" below. For a normal A4 / Wi-Fi printer, press any Print button and choose the connected printer in the print dialog.");
      } else if (errorName === "SecurityError" || errorName === "NotAllowedError") {
        setUsbMessage("The browser blocked USB permission in this window. Open this software in Chrome or Edge on the computer connected to the printer, press Connect Printer and allow the permission there. Until then, printing still works: press any Print button — the print dialog opens with your connected printer, just press Print.");
      } else {
        setUsbMessage("Could not connect the USB printer. Check the printer is on and the USB cable is connected, then press Connect Printer again. Printing still works through the normal print dialog: press any Print button and choose your connected printer there.");
      }
    } finally {
      setUsbConnecting(false);
    }
  }
  async function savePrinter() {
    const name = printerForm.name.trim();
    if (!name) { setPrinterError("Printer name is required — for example Office A4 Printer or Fee Counter Thermal."); return; }
    setPrinterError("");
    const current = parsePrinters(draft);
    const previous = current.find((x) => x.id === printerForm.id);
    const profile: PrinterProfile = {
      id: printerForm.id || `printer-${Date.now()}`,
      name, type: printerForm.type, paper: printerForm.paper,
      copies: Math.min(20, Math.max(1, Math.round(Number(printerForm.copies) || 1))),
      margin: Math.min(25, Math.max(0, Math.round(Number(printerForm.margin) || 0))),
      isDefault: printerForm.isDefault,
      connection: previous?.connection,
      usbVendorId: previous?.usbVendorId, usbProductId: previous?.usbProductId,
    };
    const next = (printerForm.id
      ? current.map((x) => (x.id === profile.id ? profile : x))
      : [...current, profile])
      .map((x) => (profile.isDefault && x.id !== profile.id ? { ...x, isDefault: false } : x));
    setPrinterForm({ id: "", name: "", type: "A4", paper: "A4", copies: "1", margin: "10", isDefault: false });
    await persistPrinters(next, parsePrinterDefaults(draft),
      `Printer "${name}" saved (${profile.type}, ${profile.paper}, ${profile.copies} cop${profile.copies === 1 ? "y" : "ies"}${profile.isDefault ? ", default" : ""}). It now appears when printing.`);
  }
  async function deletePrinter(profile: PrinterProfile) {
    const next = parsePrinters(draft).filter((x) => x.id !== profile.id);
    const defaults = Object.fromEntries(
      Object.entries(parsePrinterDefaults(draft)).filter(([, v]) => v !== profile.id));
    if (printerForm.id === profile.id) {
      setPrinterForm({ id: "", name: "", type: "A4", paper: "A4", copies: "1", margin: "10", isDefault: false });
    }
    await persistPrinters(next, defaults, `Printer "${profile.name}" deleted.`);
  }
  async function handleLogoFile(file: File, key: string, label: string) {
    setLogoError("");
    if (!canEditLogo) { setLogoError("Only Admin or Principal can change the school logo."); return; }
    if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
      setLogoError("SVG logos are not supported for safety. Please upload a PNG, JPG or WebP image.");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setLogoError("Please choose a PNG, JPG or WebP image for the logo.");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setLogoError("That image is larger than 12 MB. Please choose a smaller photo.");
      return;
    }
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("load"));
        img.src = url;
      });
      URL.revokeObjectURL(url);
      // Resize/compress so a large phone photo fits saved settings.
      let dataUrl = "";
      for (const [maxSide, quality] of [[512, 0.88], [384, 0.82], [256, 0.78]] as const) {
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx2d = canvas.getContext("2d");
        if (!ctx2d) throw new Error("canvas");
        ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL("image/webp", quality);
        if (!dataUrl.startsWith("data:image/webp")) dataUrl = canvas.toDataURL("image/png");
        if (dataUrl.length <= 650000) break;
      }
      if (dataUrl.length > 850000) {
        setLogoError("That image is still too large after resizing. Please use a simpler/smaller logo image.");
        return;
      }
      await persistLogo(key, dataUrl, label);
    } catch {
      setLogoError("Could not read that image. Please try another PNG, JPG or WebP file.");
    }
  }
  const logoControl = (key: string, label: string, fallbackNote?: string) => {
    const value = (draft[key] ?? "").trim();
    return (
      <div key={key} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3">
        <p className="text-sm font-extrabold mb-2">{label}</p>
        <div className="flex items-center gap-3">
          {value ? (
            <span className="w-20 h-20 rounded-2xl bg-white border border-[var(--border)] grid place-items-center overflow-hidden shrink-0">
              <img src={value} alt={`${label} preview`} className="w-full h-full object-contain p-1" />
            </span>
          ) : (
            <span aria-label="School initials placeholder" className="w-20 h-20 rounded-2xl grid place-items-center text-white font-display text-2xl font-extrabold shrink-0" style={{ background: draft.theme }}>
              {schoolInitials(draft)}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs text-[var(--dim)] mb-2">
              {value ? "Logo uploaded. Preview shown here." : fallbackNote ?? "No logo yet — school initials are shown. Add your logo here."}
            </p>
            <div className="flex flex-wrap gap-2">
              <label className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-extrabold shadow-sm ${canEditLogo && !busy ? "cursor-pointer" : "opacity-50"}`}
                style={{ background: draft.theme }}>
                <Plus size={17} />{value ? "Change Logo" : "Add Logo / Upload Logo"}
                <input aria-label={`Upload ${label}`} type="file" accept="image/png,image/jpeg,image/webp"
                  className="hidden" disabled={!canEditLogo || busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleLogoFile(file, key, label);
                  }} />
              </label>
              {value && (
                <button type="button" disabled={!canEditLogo || busy} aria-label={`Remove ${label}`}
                  onClick={() => void persistLogo(key, "", label)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-red-300 text-red-600 text-sm font-extrabold disabled:opacity-50">
                  <Trash2 size={16} />Remove Logo
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  async function saveAll() {
    setBusy(true);
    try {
      const entries = Object.entries(draft)
        .filter(([key]) => key !== "users"
          && !["portionIslamicName", "portionIslamicEnabled", "logoIslamic", "biometricDeviceName", "biometricDeviceId", "biometricStatus"].includes(key))
        .map(([key, value]) => ({ key, value }));
      const filled = Object.fromEntries(Object.entries(users).filter(([, v]) => v.trim()));
      if (Object.keys(filled).length) entries.push({ key: "usersPartial", value: JSON.stringify(filled) });
      await api.saveSettings({ entries });
      invalidate(); flash("Settings saved. Everything is now controlled from here.");
    } catch { flash("Could not save settings."); } finally { setBusy(false); }
  }
  const field = (key: string, label: string, type = "text") => (
    <label key={key} className="text-xs font-bold text-[var(--dim)]">{label}
      <input aria-label={label} type={type} className={inputCls} value={draft[key] ?? ""} onChange={(e) => set(key, e.target.value)} />
    </label>
  );
  /* Print formats save permanently the moment they are selected —
     no need to press Save All Settings — and every print of that
     document uses the saved design until it is changed again. */
  async function persistFormat(key: string, value: string, label: string, formatName: string) {
    setDraft({ ...draft, [key]: value });
    setBusy(true);
    try {
      await api.saveSettings({ entries: [{ key, value }] });
      invalidate();
      flash(`${label} ${value}. ${formatName} saved as the permanent default — every print will use this design until you change it.`);
    } catch {
      setDraft(draft);
      flash(`Could not save the ${label}. Please try again.`);
    } finally { setBusy(false); }
  }
  const formatField = (key: string, label: string) => (
    <label key={key} className="text-xs font-bold text-[var(--dim)]">{label} (Permanent Default)
      <select aria-label={`${label} permanent default`} className={inputCls} value={draft[key] ?? "1"} disabled={busy}
        onChange={(e) => void persistFormat(key, e.target.value, label, FORMAT_NAMES[num(e.target.value) - 1] ?? "")}>
        {FORMAT_NAMES.map((n, i) => <option key={n} value={String(i + 1)}>{i + 1}. {n}</option>)}
      </select>
      <span className="block mt-1 font-semibold">Select once here — saved permanently, no Save button needed. Previews show only this format.</span>
    </label>
  );
  const section = (title: string, icon: typeof Settings, children: React.ReactNode) => (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8 shadow-sm">
      <h3 className="font-display text-lg font-extrabold mb-5 flex items-center gap-2.5">{(() => { const I = icon; return <I size={20} />; })()}{title}</h3>
      {children}
    </div>
  );

  return (
    <section>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex-1">Settings</h2>
        <button type="button" disabled={busy} onClick={saveAll} aria-label="Save all settings"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-bold disabled:opacity-50"
          style={{ background: draft.theme }}><CheckCircle2 size={16} />{busy ? "Saving…" : "Save All Settings"}</button>
      </div>
      <p className="text-sm text-[var(--dim)] mb-4">Everything in the system is controlled from here — school profile, theme, print formats, printers, classes, subjects, fees rules, module on/off and login passwords. Logged in as {role}.</p>

      {section("School Profile", GraduationCap, (
        <div>
          <div className="grid sm:grid-cols-2 gap-5">
            {field("schoolName", "School Name")}{field("tagline", "Tagline / Motto")}
            {field("address", "Address")}{field("phone", "Phone", "tel")}
            {field("email", "Email", "email")}{field("principalName", "Principal Name")}
            {field("session", "Academic Session")}{field("currency", "Currency Symbol")}
            {field("schoolStart", "School Start Time", "time")}{field("schoolEnd", "School End Time", "time")}
            {field("workingDays", "Working Days")}{field("receiptPrefix", "Challan Prefix")}
            {field("admissionPrefix", "Admission No Prefix")}
          </div>
          <div className="mt-4">
            <p className="font-display font-extrabold mb-1">School Logo</p>
            <p className="text-xs text-[var(--dim)] mb-2.5">
              Upload a PNG, JPG or WebP logo. It is resized automatically, saved immediately, and shown on the
              login screen, header, dashboard, fee challans, report cards, ID cards, salary slips and print reports.
              {!canEditLogo && " Only Admin or Principal can change the logo."}
            </p>
            {logoError && <p role="alert" className="text-sm font-semibold text-red-600 mb-2.5">{logoError}</p>}
            {logoControl("schoolLogo", "School Logo")}
            <p className="text-xs font-extrabold text-[var(--dim)] mt-3 mb-2">
              OPTIONAL — SEPARATE LOGO PER PORTION (falls back to the main school logo)
            </p>
            <div className="grid sm:grid-cols-2 gap-5">
              {logoControl("logoBoys", "Boys Portion Logo", "Uses the main school logo.")}
              {logoControl("logoGirls", "Girls Portion Logo", "Uses the main school logo.")}
            </div>
          </div>
        </div>
      ))}

      {section("Android App — App + Website Connected", Smartphone, (
        <div>
          <p className="text-sm text-[var(--dim)] leading-relaxed mb-4">
            <strong className="text-[var(--text)]">App aur website aik dusre se connected hain</strong> — dono aik hi
            server aur aik hi database use karte hain. Students, teachers, fees, attendance — jo change app par
            karo ge woh website par foran dikhega, aur jo website par karo ge woh app par. Alag data nahi hai,
            aik hi system hai.
          </p>
          <a href="/School-Management.apk" download="School-Management.apk"
            aria-label="Download Android App (APK)"
            className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-2xl text-white text-base font-extrabold shadow-md transition hover:brightness-110 active:scale-[0.99]"
            style={{ background: draft.theme }}>
            <Download size={20} />Download Android App (APK)
          </a>
          <p className="text-xs text-[var(--dim)] mt-3 leading-relaxed">
            Ye permanent download link hai: <strong className="text-[var(--text)]">/School-Management.apk</strong> —
            login screen par bhi yehi button hai, taake har teacher apne mobile par app install kar sake.
            Download karke file tap karo, Install dabao, phir apne hi username/password se login karo.
            Agar Android "unknown apps" ki permission mange to Allow kar do. App ke liye internet zaroori hai,
            kyunki data server par hai — isi liye app aur website hamesha aik jaisay rehte hain.
          </p>
        </div>
      ))}

      {section("Employee ID (Auto)", IdCard, (
        <div>
          <div className="grid sm:grid-cols-2 gap-5">
            {field("employeePrefix", "Employee ID Prefix")}
            {field("employeeStart", "Employee ID Starting Number", "number")}
          </div>
          <p className="text-xs text-[var(--dim)] mt-3 leading-relaxed">
            Every new teacher/staff member automatically gets the next ID
            {nextEmployeeId ? <> — the next one will be <strong className="text-[var(--text)]">{nextEmployeeId}</strong></> : null}.
            You never type it manually; it shows read-only in the Add Teacher form and appears in the Teachers list, Payroll and salary slips.
            IDs are unique and are <strong className="text-[var(--text)]">never reused</strong>, even after an employee is deleted.
            Changing the prefix or raising the starting number affects only new employees — existing IDs stay the same.
          </p>
        </div>
      ))}

      {section("Portions — Boys / Girls Wings", Layers, (() => {
        let rolePortions: Record<string, string[]> = {};
        try { rolePortions = JSON.parse(draft.rolePortions || "{}") as Record<string, string[]>; } catch { rolePortions = {}; }
        const unassigned = records.filter((r) => !normalizePortion(r.d.portion));
        const unassignedStudents = unassigned.filter((r) => r.module === "students").length;
        const unassignedTeachers = unassigned.filter((r) => r.module === "teachers").length;
        const assignList = unassigned.filter((r) =>
          assignScope === "all" ? true : assignScope === "students" ? r.module === "students" : r.module === "teachers");
        const toggleRolePortion = (roleName: string, key: string) => {
          const current = rolePortions[roleName] ?? PORTIONS.map((x) => x.key);
          const next = current.includes(key) ? current.filter((x) => x !== key) : [...current, key];
          set("rolePortions", JSON.stringify({ ...rolePortions, [roleName]: next }));
        };
        return (
          <div className="grid gap-4">
            <p className="text-xs text-[var(--dim)]">
              The school runs in 2 separate portions — Boys and Girls. Students, teachers, fees, attendance, exams, timetable, payroll and
              reports stay separate per portion; the switcher at the top opens one portion or All Portions combined.
              The system opens on the Boys Portion by default. Employee IDs stay globally unique across all portions.
            </p>
            <div className="grid sm:grid-cols-2 gap-5">
              {PORTIONS.map((x) => (
                <div key={x.key} className="rounded-2xl border p-3" style={{ background: x.light, borderColor: x.border, color: "#1f2937" }}>
                  <p className="flex items-center gap-2 font-display font-extrabold text-sm mb-2">
                    <span className="w-8 h-8 rounded-xl grid place-items-center text-white" style={portionPillStyle(x.key)}><x.icon size={16} /></span>
                    {x.short}
                    <span className="ml-auto text-[11px] text-[var(--dim)]">
                      {records.filter((r) => r.module === "students" && normalizePortion(r.d.portion) === x.key).length} students •{" "}
                      {records.filter((r) => r.module === "teachers" && normalizePortion(r.d.portion) === x.key).length} staff
                    </span>
                  </p>
                  <label className="text-xs font-bold text-[var(--dim)]">{x.short} Portion Name
                    <input aria-label={`${x.short} portion name`} className={inputCls} value={draft[x.nameKey] ?? x.name}
                      onChange={(e) => set(x.nameKey, e.target.value)} /></label>
                  <button type="button" aria-label={`Toggle ${x.short} portion enabled`}
                    onClick={() => set(x.enabledKey, draft[x.enabledKey] === "off" ? "on" : "off")}
                    className={`mt-2 w-full px-3 py-2 rounded-xl text-sm font-bold border ${draft[x.enabledKey] !== "off" ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"}`}
                    style={draft[x.enabledKey] !== "off" ? portionPillStyle(x.key) : undefined}>
                    {draft[x.enabledKey] !== "off" ? "Portion ON" : "Portion OFF (hidden, data kept)"}
                  </button>
                </div>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-5">
              <label className="text-xs font-bold text-[var(--dim)]">Default Portion for New Records (in All Portions view)
                <select aria-label="Default portion for new records" className={inputCls} value={draft.defaultPortion ?? "boys"}
                  onChange={(e) => set("defaultPortion", e.target.value)}>
                  {PORTIONS.map((x) => <option key={x.key} value={x.key}>{draft[x.nameKey] || x.name}</option>)}
                </select></label>
              <p className="text-xs text-[var(--dim)] self-end pb-2">
                When a single portion is open, new records automatically go to that portion. Fees, attendance, exams,
                payroll and leaves inherit the student/teacher portion automatically.
              </p>
            </div>
            <div>
              <p className="text-sm font-extrabold mb-1">Portion Access by Login Role</p>
              <p className="text-xs text-[var(--dim)] mb-2">Choose which portions each role can view and manage. Admin always sees all portions. Changes apply after Save All Settings.</p>
              <div className="grid gap-2.5">
                {Object.keys(ROLES).filter((r) => r !== "Admin").map((roleName) => {
                  const current = rolePortions[roleName] ?? PORTIONS.map((x) => x.key);
                  return (
                    <div key={roleName} className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-extrabold w-28">{roleName}</span>
                      {PORTIONS.map((x) => {
                        const on = current.includes(x.key);
                        return (
                          <button key={x.key} type="button" aria-label={`Toggle ${draft[x.nameKey] || x.name} access for ${roleName}`}
                            onClick={() => toggleRolePortion(roleName, x.key)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border ${on ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)] text-[var(--dim)]"}`}
                            style={on ? portionPillStyle(x.key) : undefined}>
                            {draft[x.nameKey] || x.name}{on ? " ✓" : ""}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-amber-900">
              <p className="text-sm font-extrabold mb-1">Unassigned Records (old data without a portion)</p>
              <p className="text-xs mb-2.5">
                {unassigned.length} record(s) unassigned — {unassignedStudents} student(s), {unassignedTeachers} teacher/staff,
                {" "}{unassigned.length - unassignedStudents - unassignedTeachers} other. Nothing is deleted; assign them into a portion here,
                or select records inside any module and use Assign Portion.
              </p>
              <div className="flex flex-wrap gap-2 items-end">
                <label className="text-xs font-bold">Assign
                  <select aria-label="Unassigned assign scope" className={inputCls + " bg-white"} value={assignScope} onChange={(e) => setAssignScope(e.target.value)}>
                    <option value="all">All unassigned records</option>
                    <option value="students">Unassigned students only</option>
                    <option value="teachers">Unassigned teachers/staff only</option>
                  </select></label>
                <label className="text-xs font-bold">To Portion
                  <select aria-label="Unassigned assign target portion" className={inputCls + " bg-white"} value={assignTarget} onChange={(e) => setAssignTarget(e.target.value)}>
                    {PORTIONS.map((x) => <option key={x.key} value={x.key}>{draft[x.nameKey] || x.name}</option>)}
                    <option value="shared">Shared (All Portions)</option>
                  </select></label>
                <button type="button" disabled={busy || !assignList.length} aria-label="Bulk assign unassigned records"
                  className="px-4 py-2.5 rounded-xl bg-amber-600 text-white text-sm font-bold disabled:opacity-50"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      for (const rec of assignList) {
                        await api.saveRecord({ id: rec.id, module: rec.module, data: JSON.stringify({ ...rec.d, portion: assignTarget }) });
                      }
                      invalidate();
                      flash(`${assignList.length} unassigned record(s) moved to ${portionDisplayName(draft, assignTarget)}.`);
                    } catch { flash("Could not assign unassigned records."); } finally { setBusy(false); }
                  }}>
                  Assign {assignList.length} Record(s)
                </button>
              </div>
            </div>
          </div>
        );
      })())}

      {section("Keyboard Shortcuts", Keyboard, (
        <div>
          <p className="text-xs text-[var(--dim)] mb-3">
            Har shortcut ke samne <strong>Change</strong> dabayein, phir nayi key dabayein
            (maslan <strong>Ctrl + Shift + S</strong> ya <strong>Alt + G</strong>) aur <strong>Save</strong> karein —
            nayi key foran kaam karegi aur permanent save rahegi, reload ya dobara login ke baad bhi.
            Jo key pehle se kisi aur shortcut par hai, woh nahi lagegi (error aayega).
            <strong>Esc</strong> hamesha search/list band karta hai. Print hamesha isi tab mein hota hai, new tab nahi khulta.
            Typing ke doran sirf Ctrl wale shortcuts chalte hain.
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            {SHORTCUT_DEFS.map((sc) => {
              const current = parseKeyboardShortcuts(draft);
              const capturing = shortcutCapture === sc.id;
              const pending = shortcutPending?.id === sc.id ? shortcutPending.combo : null;
              return (
                <div key={sc.id} className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5">
                  <kbd className={`shrink-0 min-w-24 text-center px-2.5 py-1.5 rounded-lg border text-xs font-extrabold ${capturing ? "border-amber-400 bg-amber-100 text-amber-900 animate-pulse" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                    {capturing ? "Key dabayein…" : formatShortcutCombo(pending ?? current[sc.id])}
                  </kbd>
                  <span className="text-sm font-semibold flex-1 min-w-0">{sc.action}
                    {pending && <span className="block text-[11px] font-bold text-amber-700">Nayi key — Save dabayein</span>}
                    {!pending && current[sc.id] !== sc.def && <span className="block text-[11px] font-bold text-[var(--dim)]">Default: {formatShortcutCombo(sc.def)}</span>}
                  </span>
                  {pending ? (
                    <>
                      <button type="button" disabled={busy} aria-label={`Save ${sc.action} shortcut`}
                        className="shrink-0 px-3 py-2 rounded-xl text-white text-xs font-extrabold disabled:opacity-60"
                        style={{ background: draft.theme }}
                        onClick={async () => {
                          const next = { ...parseKeyboardShortcuts(draft), [sc.id]: pending };
                          if (await persistShortcuts(next, `"${sc.action}" shortcut ab ${formatShortcutCombo(pending)} hai — foran kaam karega.`)) {
                            setShortcutPending(null);
                          }
                        }}>Save</button>
                      <button type="button" disabled={busy} aria-label={`Cancel ${sc.action} shortcut change`}
                        className="shrink-0 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold disabled:opacity-60"
                        onClick={() => { setShortcutPending(null); setShortcutError(""); }}>Cancel</button>
                    </>
                  ) : (
                    <button type="button" disabled={busy} aria-label={`Change ${sc.action} shortcut`}
                      className="shrink-0 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold disabled:opacity-60"
                      onClick={() => { setShortcutError(""); setShortcutPending(null); setShortcutCapture(capturing ? null : sc.id); }}>
                      {capturing ? "Cancel" : "Change"}
                    </button>
                  )}
                </div>
              );
            })}
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5">
              <kbd className="shrink-0 min-w-24 text-center px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold">Esc</kbd>
              <span className="text-sm font-semibold flex-1">Close search / shortcuts / sheet</span>
              <span className="text-[11px] font-bold text-[var(--dim)]">Fixed</span>
            </div>
          </div>
          {shortcutCapture && (
            <p role="status" className="text-xs font-extrabold text-amber-700 mt-3">
              Ab nayi key dabayein — Ctrl ya Alt ke sath letter/number (maslan Ctrl + Shift + S). Cancel ke liye Esc dabayein.
            </p>
          )}
          {shortcutError && <p role="alert" className="text-xs font-bold text-red-600 mt-3">{shortcutError}</p>}
          <button type="button" disabled={busy} aria-label="Reset shortcuts to defaults"
            className="mt-4 px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-extrabold disabled:opacity-60"
            onClick={async () => {
              if (typeof window !== "undefined" && !window.confirm("Tamam shortcuts default keys par wapas kar dein?")) return;
              setShortcutCapture(null); setShortcutPending(null); setShortcutError("");
              const defaults = Object.fromEntries(SHORTCUT_DEFS.map((d) => [d.id, d.def])) as Record<ShortcutId, string>;
              await persistShortcuts(defaults, "Shortcuts default keys par wapas ho gaye.");
            }}>
            Reset Defaults
          </button>
        </div>
      ))}

      {section("Theme — Choose Your Colours", Eye, (
        <div>
          <p className="text-xs text-[var(--dim)] mb-3">
            Pick one of the 5 themes, or create your own theme below — it applies instantly to the
            login screen, sidebar, buttons, dashboard cards and print headers. Dark mode keeps
            working with every theme, custom themes included.
            Current theme: <strong className="text-[var(--text)]">{draft.themeName === "custom" ? "Custom colour" : activeTheme(draft).name}</strong>
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {THEMES.map((t) => {
              const active = draft.themeName === t.key;
              return (
                <button key={t.key} type="button" disabled={busy} aria-label={`Apply ${t.name} theme`} aria-pressed={active}
                  onClick={() => void applyTheme(t.key, t.primary, t.name)}
                  className={`text-left rounded-3xl border-2 p-3 shadow-sm disabled:opacity-60 ${active ? "" : "border-[var(--border)]"}`}
                  style={{ background: t.light.bg, borderColor: active ? t.accent : undefined }}>
                  <span className="flex gap-1.5 mb-2.5" aria-hidden="true">
                    <span className="w-8 h-8 rounded-full border-2 border-white shadow" style={{ background: t.primary }} />
                    <span className="w-8 h-8 rounded-full border-2 border-white shadow -ml-3" style={{ background: t.accent }} />
                    <span className="w-8 h-8 rounded-full border-2 border-white shadow -ml-3" style={{ background: t.light.surface2 }} />
                  </span>
                  <span className="block font-display font-extrabold text-sm" style={{ color: t.primary }}>{t.name}</span>
                  <span className="block text-[11px] font-bold mt-0.5" style={{ color: t.light.dim }}>
                    {active ? "✓ Applied now" : "Tap to apply"}
                  </span>
                  <span className="mt-2 block h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${t.primary}, ${t.accent})` }} aria-hidden="true" />
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-end gap-3 mt-4">
            <label className="text-xs font-bold text-[var(--dim)]">Or pick a custom main colour
              <input aria-label="Custom theme colour" type="color" className="block w-16 h-11 rounded-xl border border-[var(--border)] bg-[var(--surface2)] mt-1 cursor-pointer"
                value={draft.theme ?? "#064e3b"}
                onChange={(e) => setDraft({ ...draft, themeName: "custom", theme: e.target.value })} />
            </label>
            {draft.themeName === "custom" && (
              <button type="button" disabled={busy} aria-label="Apply custom theme colour"
                onClick={() => void applyTheme("custom", draft.theme ?? "#064e3b", "Custom")}
                className="px-4 py-2.5 rounded-xl text-white text-sm font-extrabold disabled:opacity-60"
                style={{ background: draft.theme }}>Apply Custom Colour</button>
            )}
            <p className="text-[11px] text-[var(--dim)] flex-1 min-w-44">Custom colour changes the main colour only and keeps the Emerald Gold background. Choose a theme above anytime to go back.</p>
          </div>
          <div className="mt-6 rounded-3xl border-2 border-[var(--border)] bg-[var(--surface2)] p-4 sm:p-5">
            <p className="font-display font-extrabold text-lg flex items-center gap-2">
              <Sparkles size={20} style={{ color: draft.theme }} />
              {themeForm.id ? `Edit Theme — ${themeForm.name || "Custom Theme"}` : "Create Theme — Apna Theme Banayein"}
            </p>
            <p className="text-xs text-[var(--dim)] mt-1 mb-4 leading-relaxed">
              Theme ka naam dein, colours choose karein, preview dekhein aur Save Theme dabayein.
              Save karte hi naya theme poori app/website par apply ho jayega aur permanent save rahega —
              reload ya dobara login ke baad bhi yehi rahega. Boys light blue aur Girls light pink
              portion colours theme se nahi badalte, woh hamesha wohi rahenge.
            </p>
            <div className="grid lg:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-[var(--dim)]">Theme Name
                  <input aria-label="Custom theme name" className={inputCls} value={themeForm.name}
                    placeholder="Maslan: My School Theme"
                    onChange={(e) => setThemeForm({ ...themeForm, name: e.target.value })} />
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
                  {([
                    ["primary", "Primary / Main Colour"],
                    ["accent", "Accent Colour"],
                    ["bg", "Background Colour"],
                    ["sidebar", "Sidebar / Task Bar Colour"],
                    ["surface", "Card / Surface Colour"],
                    ["text", "Text Colour"],
                  ] as [keyof CustomTheme, string][]).map(([key, label]) => (
                    <label key={key} className="text-xs font-bold text-[var(--dim)]">{label}
                      <span className="flex items-center gap-1.5 mt-1">
                        <input aria-label={label} type="color"
                          className="w-12 h-11 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer"
                          value={HEX_RE.test(themeForm[key]) ? themeForm[key] : "#000000"}
                          onChange={(e) => setThemeForm({ ...themeForm, [key]: e.target.value })} />
                        <input aria-label={`${label} hex`} className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5 text-xs font-bold uppercase"
                          value={themeForm[key]}
                          onChange={(e) => setThemeForm({ ...themeForm, [key]: e.target.value.trim() })} />
                      </span>
                    </label>
                  ))}
                </div>
                {themeError && <p role="alert" className="text-xs font-bold text-red-600 mt-3">{themeError}</p>}
                <div className="flex flex-wrap gap-2 mt-4">
                  <button type="button" disabled={busy} aria-label="Save custom theme"
                    onClick={() => void saveCustomTheme()}
                    className="px-5 py-3 rounded-2xl text-white text-sm font-extrabold disabled:opacity-60"
                    style={{ background: HEX_RE.test(themeForm.primary) ? themeForm.primary : draft.theme }}>
                    {themeForm.id ? "Save Theme Changes" : "Save Theme"}
                  </button>
                  {themeForm.id && (
                    <button type="button" disabled={busy} aria-label="Cancel editing theme, create a new theme"
                      onClick={() => { setThemeError(""); setThemeForm({ id: "", name: "", primary: "#065f46", accent: "#f59e0b", bg: "#e9f4ee", sidebar: "#ffffff", surface: "#ffffff", text: "#10231a" }); }}
                      className="px-4 py-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-sm font-extrabold disabled:opacity-60">
                      New Theme Banayein
                    </button>
                  )}
                </div>
              </div>
              <div aria-label="Theme live preview">
                <p className="text-xs font-bold text-[var(--dim)] mb-1.5">Live Preview</p>
                <div className="rounded-3xl border border-[var(--border)] overflow-hidden shadow-sm flex min-h-52"
                  style={{ background: themeForm.bg, color: themeForm.text }}>
                  <div className="w-28 sm:w-36 shrink-0 p-3" style={{ background: themeForm.sidebar }}>
                    <p className="font-display font-extrabold text-sm truncate">{draft.schoolName || "My School"}</p>
                    <p className="text-[10px] font-bold opacity-70 mb-3">Task Bar</p>
                    <span className="block rounded-xl px-2.5 py-2 text-[11px] font-extrabold text-white mb-1.5" style={{ background: themeForm.primary }}>Dashboard</span>
                    <span className="block rounded-xl px-2.5 py-2 text-[11px] font-bold mb-1.5" style={{ background: themeForm.surface, color: themeForm.text }}>Students</span>
                    <span className="block rounded-xl px-2.5 py-2 text-[11px] font-bold" style={{ background: themeForm.surface, color: themeForm.text }}>Fees</span>
                  </div>
                  <div className="flex-1 min-w-0 p-3 sm:p-4">
                    <p className="font-display font-extrabold truncate">{themeForm.name.trim() || "My Theme"}</p>
                    <div className="rounded-2xl p-3 mt-2 shadow-sm" style={{ background: themeForm.surface, color: themeForm.text }}>
                      <p className="text-xs font-extrabold">Total Students</p>
                      <p className="font-display text-2xl font-extrabold" style={{ color: themeForm.primary }}>48</p>
                      <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ background: themeForm.accent }}>Accent</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      <span className="rounded-full px-2 py-1 text-[10px] font-extrabold" style={{ background: "#dbeafe", color: "#1e40af" }}>Boys Portion</span>
                      <span className="rounded-full px-2 py-1 text-[10px] font-extrabold" style={{ background: "#fce7f3", color: "#9d174d" }}>Girls Portion</span>
                    </div>
                    <span className="inline-block rounded-xl px-3 py-2 text-[11px] font-extrabold text-white mt-3" style={{ background: themeForm.primary }}>Main Button</span>
                  </div>
                </div>
              </div>
            </div>
            {parseCustomThemes(draft).length > 0 && (
              <div className="mt-5">
                <p className="text-xs font-extrabold tracking-wide text-[var(--dim)] mb-2">SAVED CUSTOM THEMES</p>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {parseCustomThemes(draft).map((t) => {
                    const active = draft.themeName === `custom:${t.id}`;
                    return (
                      <div key={t.id} className="rounded-3xl border-2 p-3.5 bg-[var(--surface)]"
                        style={{ borderColor: active ? t.accent : "var(--border)" }}>
                        <div className="flex items-center gap-2">
                          <span className="flex shrink-0" aria-hidden="true">
                            {[t.primary, t.accent, t.bg, t.sidebar, t.surface].map((c, i) => (
                              <span key={i} className={`w-6 h-6 rounded-full border-2 border-white shadow ${i ? "-ml-2" : ""}`} style={{ background: c }} />
                            ))}
                          </span>
                          <span className="font-display font-extrabold text-sm truncate flex-1 min-w-0">{t.name}</span>
                          {active && <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full text-white shrink-0" style={{ background: t.primary }}>✓ Applied</span>}
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          <button type="button" disabled={busy || active} aria-label={`Apply ${t.name} theme`}
                            onClick={() => void persistCustomThemes(parseCustomThemes(draft), t, `"${t.name}" theme apply ho gaya — poori app par yehi theme permanent rahega.`)}
                            className="px-3 py-2 rounded-xl text-white text-xs font-extrabold disabled:opacity-50"
                            style={{ background: t.primary }}>
                            {active ? "Applied Hai" : "Apply"}
                          </button>
                          <button type="button" disabled={busy} aria-label={`Edit ${t.name} theme`}
                            onClick={() => { setThemeError(""); setThemeForm(t); }}
                            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] text-xs font-extrabold disabled:opacity-50">
                            Edit
                          </button>
                          <button type="button" disabled={busy} aria-label={`Delete ${t.name} theme`}
                            onClick={() => void deleteCustomTheme(t)}
                            className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-extrabold disabled:opacity-50">
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="grid sm:grid-cols-3 gap-3 mt-4">
            {[{ src: campusImg, label: "Campus" }, { src: classroomImg, label: "Classroom" }, { src: libraryImg, label: "Reading Room" }].map((g) => (
              <figure key={g.label} className="overflow-hidden rounded-[1.75rem] border border-[var(--border)] shadow-md">
                <img src={g.src} alt={g.label} className="h-48 sm:h-56 w-full object-cover" loading="lazy" />
                <figcaption className="text-[11px] font-extrabold px-2 py-1 bg-[var(--surface2)]">{g.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      ))}

      {section("Print Formats & Student ID Cards", Printer, (
        <div className="grid gap-3">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {formatField("challanFormat", "Fee Challan Format")}
            {formatField("reportCardFormat", "Report Card Format")}
            <label className="text-xs font-bold text-[var(--dim)]">Student ID Card Format (Permanent Default)
              <select aria-label="Student ID Card Format permanent default" className={inputCls} value={draft.idCardFormat ?? "8"} disabled={busy}
                onChange={(e) => void persistFormat("idCardFormat", e.target.value, "Student ID Card Format", ID_FORMAT_NAMES[num(e.target.value) - 1] ?? "")}>
                {ID_FORMAT_NAMES.map((n, i) => <option key={n} value={String(i + 1)}>{i + 1}. {n}</option>)}
              </select>
              <span className="block mt-1 font-semibold">
                6 Classic Portrait • 7 Classic Landscape • 8 Modern Portrait • 9 Modern Landscape — with school logo + school name. Boys cards print light blue and Girls cards print light pink in every format. Every ID card prints at exactly 3.2 × 2.1 inch (portrait: 2.1 × 3.2 inch).
              </span>
            </label>
            {formatField("printFormat", "Print Report Format")}
            {formatField("salaryFormat", "Salary Slip Format")}
            <label className="text-xs font-bold text-[var(--dim)]">ID Card Colour
              <span className="flex items-center gap-2 mt-1">
                <input aria-label="ID card colour" type="color" className="w-14 h-11 rounded-xl border border-[var(--border)] bg-[var(--surface2)] cursor-pointer"
                  value={draft.idCardColor || draft.theme || "#065f46"}
                  onChange={(e) => set("idCardColor", e.target.value)} />
                <button type="button" aria-label="Use theme colour for ID cards"
                  onClick={() => set("idCardColor", "")}
                  className="px-3 py-2.5 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface2)] text-xs font-extrabold">
                  Use Theme Colour
                </button>
              </span>
            </label>
            {field("idCardTagline", "ID Card Tagline (blank = school tagline)")}
            {field("idCardValidity", "ID Card Validity Text (blank = Valid for Session)")}
          </div>
          <p className="text-xs font-semibold rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 leading-relaxed">
            Permanent formats: select a format once here in Settings and it is saved permanently.
            Print previews and Reports show ONLY the format selected here — the other formats are not shown there.
            Every print of that document will always use that design until you change it here. Fee challan
            always prints 3 copies on one A4 page: School Copy, Parent Copy and Record Copy, with dashed cut lines.
          </p>
          <p className="text-xs text-[var(--dim)]">
            Challan / Report Card / Salary / Print formats: 1 Classic • 2 Modern Band • 3 Bordered Royal • 4 Minimal Clean • 5 Bold Header.
            Student ID cards also have Classic/Modern Portrait &amp; Landscape (6–9) showing school logo, school name, photo placeholder,
            class/section, portion, roll no, father name, parent mobile and session. Print one card from a student, or the whole
            class sheet from Students → Print Class ID Cards. School name and logo come from School Profile above.
          </p>
        </div>
      ))}


      {section("Printers — Permanent Default Printer", Printer, (() => {
        const printers = parsePrinters(draft);
        const defaults = parsePrinterDefaults(draft);
        const smallBtn = "inline-flex items-center gap-1.5 px-3 py-2 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold disabled:opacity-50";
        return (
          <div className="grid gap-4">
            <p className="text-xs text-[var(--dim)] leading-relaxed">
              Add every printer the school uses — for example the office A4 printer, a thermal printer at the fee
              counter, or an ID card printer. Each profile remembers its <strong className="text-[var(--text)]">paper size,
              copies and margins</strong>, and you choose a <strong className="text-[var(--text)]">default printer for each
              document</strong> below. When printing, that printer is pre-selected (you can change it in the print
              preview) and its paper/copies/margins are applied to the print layout.
            </p>
            <div className="rounded-2xl border-2 p-4" style={{ borderColor: draft.theme, background: "var(--surface2)" }}>
              <p className="font-display font-extrabold text-lg flex items-center gap-2">
                <Printer size={21} style={{ color: draft.theme }} />Add Printer / Connect Printer
              </p>
              <p className="text-sm text-[var(--dim)] mt-1.5 mb-3.5 leading-relaxed">
                Press the button and give permission in Chrome — select your USB printer in the browser&apos;s
                own picker. The printer name is then saved as your <strong className="text-[var(--text)]">permanent
                default printer</strong> for every document (fee challan, report card, ID card, salary slip and
                reports). Fee challan still prints 3 copies on one A4 page: School Copy, Parent Copy, Record Copy.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button type="button" disabled={busy || usbConnecting}
                  aria-label="Add printer connect USB printer with browser permission"
                  className="inline-flex items-center gap-2 px-6 py-3.5 min-h-14 rounded-2xl text-white text-base font-extrabold disabled:opacity-50"
                  style={{ background: draft.theme }}
                  onClick={() => void connectUsbPrinter(false)}>
                  <Printer size={20} />{usbConnecting ? "Connecting… select your printer" : "Add Printer / Connect Printer (USB Permission)"}
                </button>
                <button type="button" disabled={busy || usbConnecting}
                  aria-label="Show all USB devices to connect printer"
                  className={smallBtn}
                  onClick={() => void connectUsbPrinter(true)}>
                  Printer Not Showing? Show All USB Devices
                </button>
                {printers.find((x) => x.isDefault) && (
                  <button type="button" disabled={busy || usbConnecting}
                    aria-label={`Test print on ${printers.find((x) => x.isDefault)?.name ?? "default printer"}`}
                    className={smallBtn}
                    onClick={() => {
                      const profile = printers.find((x) => x.isDefault);
                      if (profile) testPrintPrinter(profile);
                    }}>
                    <Printer size={14} />Test Print — {printers.find((x) => x.isDefault)?.name}
                  </button>
                )}
              </div>
              {!usbAvailable && (
                <p role="status" className="text-xs font-semibold rounded-xl border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2.5 mt-3.5 leading-relaxed">
                  USB printer permission (WebUSB) is not available in this browser or window. Open this software
                  in Chrome or Edge on the computer connected to the printer and press Connect Printer there.
                  For a normal A4 printer there is no problem: press any Print button — the print dialog opens
                  and the connected printer appears there, just press Print. You can also add the printer
                  manually below.
                </p>
              )}
              {usbMessage && (
                <p role="status" aria-live="polite" className="text-sm font-semibold rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 mt-3.5 leading-relaxed">
                  {usbMessage}
                </p>
              )}
              {usbGranted.length > 0 && (
                <div className="mt-3.5">
                  <p className="text-xs font-extrabold text-[var(--dim)] mb-2">
                    Permission already granted in this browser — add in one click:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {usbGranted.map((device) => {
                      const id = usbPrinterId(device);
                      const saved = printers.find((x) => x.id === id);
                      return (
                        <span key={id} className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold">
                          <Printer size={15} style={{ color: draft.theme }} />{usbDeviceName(device)}
                          {saved?.isDefault
                            ? <span className="text-xs font-extrabold" style={{ color: draft.theme }}>Connected — Permanent Default ✓</span>
                            : (
                              <button type="button" disabled={busy || usbConnecting} className={smallBtn}
                                aria-label={`Add ${usbDeviceName(device)} as permanent default printer`}
                                onClick={() => void addUsbPrinter(device)}>
                                Add as Permanent Default
                              </button>
                            )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
              <p className="text-[11px] text-[var(--dim)] mt-3.5 leading-relaxed">
                <strong className="text-[var(--text)]">Please note:</strong> a website cannot see the list of all
                Windows printers by itself. Only after you give permission does Chrome hand over the one USB
                device you selected — that is the printer saved above. For a normal A4, network or Wi-Fi printer,
                press any Print button: the print dialog opens straight away, the printer connected to this
                computer appears there automatically, and your saved paper size, copies and margins are already
                applied. Just press Print in the dialog.
              </p>
            </div>

            <div className="rounded-2xl border-2 p-4" style={{ borderColor: draft.theme, background: "var(--surface2)" }}>
              <p className="font-display font-extrabold text-base flex items-center gap-2">
                <Printer size={19} style={{ color: draft.theme }} />Default Printer (Permanent)
              </p>
              <p className="text-xs text-[var(--dim)] mt-1 mb-3 leading-relaxed">
                Select your printer once — it is saved permanently and auto-selected for every print
                (fee challan, report card, ID card, salary slip and reports) until you change it.
                Fee challan always uses one A4 page with 3 copies: School Copy, Parent Copy, Record Copy.
              </p>
              {printers.length > 0 ? (
                <label className="text-xs font-bold text-[var(--dim)] block">Permanent Default Printer
                  <select aria-label="Permanent default printer" className={inputCls} disabled={busy}
                    value={printers.find((x) => x.isDefault)?.id ?? ""}
                    onChange={(e) => {
                      const id = e.target.value;
                      void persistPrinters(
                        printers.map((x) => ({ ...x, isDefault: x.id === id })),
                        defaults,
                        id
                          ? `${printers.find((x) => x.id === id)?.name ?? "Printer"} saved as the permanent default printer — it will be auto-selected for every print.`
                          : "Permanent default printer cleared.");
                    }}>
                    <option value="">Select default printer…</option>
                    {printers.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} — {x.type}, {paperLabel(x.paper)}, {x.copies} cop{x.copies === 1 ? "y" : "ies"}, {x.margin}mm margins
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy} aria-label="Add office A4 printer as permanent default"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-11 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
                    style={{ background: draft.theme }}
                    onClick={() => {
                      const profile: PrinterProfile = {
                        id: `printer-${Date.now()}`, name: "Office A4 Printer", type: "A4",
                        paper: "A4", copies: 1, margin: 8, isDefault: true,
                      };
                      const allDefaults = Object.fromEntries(PRINT_DOCS.map((d) => [d.kind, profile.id]));
                      void persistPrinters([profile], allDefaults,
                        "Office A4 Printer saved as the permanent default printer (A4, 1 copy, 8mm margins) for every document. Press any Print button — the dialog opens with your connected printer, just press Print.");
                    }}>
                    <Plus size={16} />Add Office A4 Printer as Permanent Default
                  </button>
                  <span className="text-xs font-semibold text-[var(--dim)]">
                    One click — A4 paper, 1 copy, 8mm margins. You can edit it below any time.
                  </span>
                </div>
              )}
            </div>

            {printers.length === 0 ? (
              <p className="text-sm font-semibold text-[var(--dim)]">No printer added yet. Add your first printer below — printing uses browser defaults (A4, 1 copy) until then.</p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-5">
                {printers.map((x) => (
                  <div key={x.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3.5">
                    <p className="font-display font-extrabold flex flex-wrap items-center gap-2">
                      <Printer size={17} style={{ color: draft.theme }} />{x.name}
                      {x.isDefault && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full text-white" style={{ background: draft.theme }}>Default</span>
                      )}
                      {x.connection === "USB" && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]">USB Connected ✓</span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--dim)] font-semibold mt-1">
                      {x.connection === "USB" ? "USB • " : ""}{x.type} • Paper {x.paper} • {x.copies} cop{x.copies === 1 ? "y" : "ies"} • {x.margin}mm margins
                    </p>
                    <p className="text-[11px] text-[var(--dim)] mt-1">
                      Default for: {PRINT_DOCS.filter((d) => defaults[d.kind] === x.id).map((d) => d.label).join(", ") || "—"}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      <button type="button" className={smallBtn} disabled={busy} aria-label={`Edit printer ${x.name}`}
                        onClick={() => {
                          setPrinterError("");
                          setPrinterForm({ id: x.id, name: x.name, type: x.type, paper: x.paper,
                            copies: String(x.copies), margin: String(x.margin), isDefault: x.isDefault });
                        }}><Pencil size={13} />Edit</button>
                      <button type="button" className={smallBtn} disabled={busy} aria-label={`Test print on ${x.name}`}
                        onClick={() => testPrintPrinter(x)}><Printer size={13} />Test Print</button>
                      {!x.isDefault && (
                        <button type="button" className={smallBtn} disabled={busy}
                          aria-label={`Make ${x.name} the permanent default printer`}
                          onClick={() => void persistPrinters(
                            printers.map((y) => ({ ...y, isDefault: y.id === x.id })), defaults,
                            `${x.name} saved as the permanent default printer — it will be auto-selected for every print.`)}>
                          <CheckCircle2 size={13} />Make Permanent Default
                        </button>
                      )}
                      <button type="button" disabled={busy} aria-label={`Delete printer ${x.name}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-11 rounded-xl border border-red-300 text-red-600 text-xs font-extrabold disabled:opacity-50"
                        onClick={() => void deletePrinter(x)}><Trash2 size={13} />Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-2xl border-2 border-dashed border-[var(--border)] p-3.5">
              <p className="font-display font-extrabold mb-2.5">{printerForm.id ? "Edit Printer" : "Add Printer Manually (Normal A4 / Wi-Fi Printer)"}</p>
              {printerError && <p role="alert" className="text-sm font-semibold text-red-600 mb-2.5">{printerError}</p>}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="text-xs font-bold text-[var(--dim)]">Printer Name *
                  <input aria-label="Printer name" className={inputCls} placeholder="e.g. Office A4 Printer"
                    value={printerForm.name} onChange={(e) => setPrinterForm({ ...printerForm, name: e.target.value })} />
                </label>
                <label className="text-xs font-bold text-[var(--dim)]">Printer Type
                  <select aria-label="Printer type" className={inputCls} value={printerForm.type}
                    onChange={(e) => {
                      const type = e.target.value;
                      setPrinterForm({ ...printerForm, type,
                        paper: type === "Thermal" ? "Thermal 80mm" : type === "ID Card Printer" ? "Card" : printerForm.paper });
                    }}>
                    {PRINTER_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-[var(--dim)]">Paper Size
                  <select aria-label="Printer paper size" className={inputCls} value={printerForm.paper}
                    onChange={(e) => setPrinterForm({ ...printerForm, paper: e.target.value })}>
                    {PAPER_SIZES.map((t) => <option key={t} value={t}>{paperLabel(t)}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-[var(--dim)]">Copies
                  <input aria-label="Printer copies" type="number" min={1} max={20} className={inputCls}
                    value={printerForm.copies} onChange={(e) => setPrinterForm({ ...printerForm, copies: e.target.value })} />
                </label>
                <label className="text-xs font-bold text-[var(--dim)]">Margins (mm)
                  <input aria-label="Printer margins in millimetres" type="number" min={0} max={25} className={inputCls}
                    value={printerForm.margin} onChange={(e) => setPrinterForm({ ...printerForm, margin: e.target.value })} />
                </label>
                <label className="flex items-center gap-2.5 text-sm font-bold pt-5 cursor-pointer">
                  <input aria-label="Make this the default printer" type="checkbox" className="w-5 h-5"
                    checked={printerForm.isDefault}
                    onChange={(e) => setPrinterForm({ ...printerForm, isDefault: e.target.checked })} />
                  Default printer (on/off)
                </label>
              </div>
              <div className="flex flex-wrap gap-2 mt-3.5">
                <button type="button" disabled={busy} aria-label={printerForm.id ? "Save printer changes" : "Add printer"}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-11 rounded-xl text-white text-sm font-extrabold disabled:opacity-50"
                  style={{ background: draft.theme }} onClick={() => void savePrinter()}>
                  <Plus size={16} />{printerForm.id ? "Save Printer" : "Add Printer"}
                </button>
                {printerForm.id && (
                  <button type="button" className={smallBtn} aria-label="Cancel editing printer"
                    onClick={() => setPrinterForm({ id: "", name: "", type: "A4", paper: "A4", copies: "1", margin: "10", isDefault: false })}>
                    Cancel Edit
                  </button>
                )}
              </div>
            </div>

            <div>
              <p className="font-display font-extrabold mb-1">Permanent Printer per Document</p>
              <p className="text-xs text-[var(--dim)] mb-2.5">
                Select once — saved permanently and auto-selected whenever that document is printed.
                Leave on &ldquo;Default printer&rdquo; to use the permanent default printer above.
              </p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {PRINT_DOCS.map((d) => (
                  <label key={d.kind} className="text-xs font-bold text-[var(--dim)]">{d.label} Printer
                    <select aria-label={`Permanent printer for ${d.label}`} className={inputCls}
                      value={defaults[d.kind] ?? ""} disabled={busy || printers.length === 0}
                      onChange={(e) => void persistPrinters(printers,
                        { ...defaults, [d.kind]: e.target.value },
                        e.target.value
                          ? `${d.label} will now print on ${printers.find((x) => x.id === e.target.value)?.name ?? "the selected printer"}.`
                          : `${d.label} will use the default printer.`)}>
                      <option value="">Default printer</option>
                      {printers.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.paper})</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          </div>
        );
      })())}

      {section("Academic Setup", BookOpen, (
        <div className="grid gap-3">
          <label className="text-xs font-bold text-[var(--dim)]">Classes (comma separated)
            <textarea aria-label="Classes list" className={inputCls} rows={2} value={draft.classes ?? ""} onChange={(e) => set("classes", e.target.value)} /></label>
          <label className="text-xs font-bold text-[var(--dim)]">Subjects (comma separated)
            <textarea aria-label="Subjects list" className={inputCls} rows={2} value={draft.subjects ?? ""} onChange={(e) => set("subjects", e.target.value)} /></label>
          <label className="text-xs font-bold text-[var(--dim)]">Fee Heads (comma separated)
            <input aria-label="Fee heads" className={inputCls} value={draft.feeHeads ?? ""} onChange={(e) => set("feeHeads", e.target.value)} /></label>
          <div className="grid sm:grid-cols-2 gap-5">
            {field("lateFeePerDay", "Late Fee Per Day", "number")}
            {field("passingMarks", "Passing Percentage (%)", "number")}
          </div>
        </div>
      ))}

      {section("Modules On / Off", LayoutDashboard, (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {MODULES.map((m) => {
            const on = enabled.includes(m.key);
            return (
              <button key={m.key} type="button" aria-label={`Toggle ${m.label} module`}
                onClick={() => set("enabledModules", (on ? enabled.filter((x) => x !== m.key) : [...enabled, m.key]).join(","))}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-bold border ${on ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)] text-[var(--dim)]"}`}
                style={on ? { background: draft.theme } : undefined}>
                <m.icon size={16} />{m.label}<span className="ml-auto text-xs">{on ? "ON" : "OFF"}</span>
              </button>
            );
          })}
        </div>
      ))}

      {section("Login Users & Passwords", ShieldCheck, (
        <div className="grid sm:grid-cols-2 gap-5">
          <p className="text-xs text-[var(--dim)] sm:col-span-2 leading-relaxed">
            The login screen shows user tiles — Admin, Principal, Vice Principal, Coordinator,
            Accountant, Reception, and Teachers with their in-charge class. The
            <strong className="text-[var(--text)]"> Admin </strong> creates and
            assigns every role from <strong className="text-[var(--text)]">Users</strong> in the
            sidebar — role, portion, username and password; new users appear on the login
            screen automatically with their role label. The fields below only change the default
            office passwords.
          </p>
          {Object.keys(ROLES).filter((r) => r !== "Teacher").map((r) => (
            <label key={r} className="text-xs font-bold text-[var(--dim)]">{r} Password (username: {({
              Admin: "admin", Principal: "principal", "Vice Principal": "viceprincipal",
              Coordinator: "coordinator",
              Accountant: "accountant", Reception: "reception",
            } as Record<string, string>)[r] ?? r.toLowerCase()})
              <input aria-label={`${r} password`} type="text" placeholder="Leave blank to keep current" className={inputCls} value={users[r] ?? ""}
                onChange={(e) => set("users", JSON.stringify({ ...users, [r]: e.target.value }))} />
            </label>
          ))}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:col-span-2">
            <p className="text-sm font-extrabold mb-1">Teacher Accounts (individual username + password)</p>
            <p className="text-xs text-[var(--dim)] mb-2.5">
              Every teacher signs in with their own username/password from the same single login as
              Admin (there is no separate teacher login) and sees only their in-charge classes.
              Create or change a teacher login from Teachers → Add/Edit Teacher (In-charge Classes, Login Username,
              Login Password, Login Active). Passwords are stored hashed and are never shown again.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="Toggle shared teacher login"
                aria-pressed={draft.sharedTeacherLogin === "on"}
                onClick={() => set("sharedTeacherLogin", draft.sharedTeacherLogin === "on" ? "off" : "on")}
                className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${draft.sharedTeacherLogin === "on" ? "bg-amber-600 text-white border-transparent" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                Shared Teacher Login: {draft.sharedTeacherLogin === "on" ? "ON (fallback)" : "OFF (recommended)"}
              </button>
              {draft.sharedTeacherLogin === "on" && (
                <label className="text-xs font-bold text-[var(--dim)] flex-1 min-w-44">Shared Teacher Password
                  <input aria-label="Teacher password" type="text" placeholder="Leave blank to keep current"
                    className={inputCls} value={users.Teacher ?? ""}
                    onChange={(e) => set("users", JSON.stringify({ ...users, Teacher: e.target.value }))} />
                </label>
              )}
            </div>
            <p className="text-[11px] text-[var(--dim)] mt-2">
              The shared login is only a fallback — username &quot;teacher&quot; in the same single login;
              anyone using it can see all classes in the allowed portions.
              Keep it OFF and give every teacher their own account. Press Save All Settings after changing this.
            </p>
            <div className="grid sm:grid-cols-2 gap-2 mt-3">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <p className="text-sm font-extrabold mb-1">Teacher Fee Collecting</p>
                <p className="text-[11px] text-[var(--dim)] mb-2">
                  Teachers always SEE fees of their in-charge class students (view + challan print +
                  reminders). Turn this ON only if teachers may also collect/edit those fees.
                </p>
                <button type="button" aria-label="Toggle teacher fee collecting"
                  aria-pressed={draft.teacherFeeCollect === "on"}
                  onClick={() => set("teacherFeeCollect", draft.teacherFeeCollect === "on" ? "off" : "on")}
                  className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${draft.teacherFeeCollect === "on" ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                  style={draft.teacherFeeCollect === "on" ? { background: draft.theme } : undefined}>
                  Fee Collecting: {draft.teacherFeeCollect === "on" ? "ON (teachers can collect)" : "OFF (view/print only)"}
                </button>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <p className="text-sm font-extrabold mb-1">Teacher Marks Entry</p>
                <p className="text-[11px] text-[var(--dim)] mb-2">
                  Teachers always SEE results of the classes/subjects they teach. Turn this OFF to make
                  results view/print only; ON lets each teacher enter marks for their own class + subject.
                </p>
                <button type="button" aria-label="Toggle teacher marks entry"
                  aria-pressed={draft.teacherMarksEntry !== "off"}
                  onClick={() => set("teacherMarksEntry", draft.teacherMarksEntry === "off" ? "on" : "off")}
                  className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${draft.teacherMarksEntry !== "off" ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                  style={draft.teacherMarksEntry !== "off" ? { background: draft.theme } : undefined}>
                  Marks Entry: {draft.teacherMarksEntry !== "off" ? "ON (own subject)" : "OFF (view/print only)"}
                </button>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 mt-3">
              <p className="text-sm font-extrabold mb-1">Teacher Self-Attendance (own login check-in)</p>
              <p className="text-[11px] text-[var(--dim)] mb-2">
                Every teacher marks their own attendance after logging in: exact check-in time is
                recorded, status becomes Present or Late from the school start time plus grace
                minutes, and Admin/Principal see it live in Staff Attendance. Teachers cannot mark
                twice, mark for another teacher, or backdate — corrections stay with Admin/Principal.
              </p>
              <div className="grid sm:grid-cols-2 gap-2 mb-2">
                <label className="text-xs font-bold text-[var(--dim)]">School Start Time
                  <input aria-label="School start time for attendance" type="time" className={inputCls}
                    value={draft.schoolStart ?? "08:00"} onChange={(e) => set("schoolStart", e.target.value)} /></label>
                <label className="text-xs font-bold text-[var(--dim)]">Late Grace Minutes
                  <input aria-label="Late grace minutes" type="number" min="0" max="120" className={inputCls}
                    value={draft.lateGraceMinutes ?? "10"} onChange={(e) => set("lateGraceMinutes", e.target.value)} /></label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-label="Toggle teacher self attendance"
                  aria-pressed={draft.selfAttendance !== "off"}
                  onClick={() => set("selfAttendance", draft.selfAttendance === "off" ? "on" : "off")}
                  className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${draft.selfAttendance !== "off" ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                  style={draft.selfAttendance !== "off" ? { background: draft.theme } : undefined}>
                  Self-Attendance: {draft.selfAttendance !== "off" ? "ON (teachers check in themselves)" : "OFF (office marks only)"}
                </button>
                <button type="button" aria-label="Toggle check out required"
                  aria-pressed={draft.checkOutRequired === "on"}
                  onClick={() => set("checkOutRequired", draft.checkOutRequired === "on" ? "off" : "on")}
                  className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${draft.checkOutRequired === "on" ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                  style={draft.checkOutRequired === "on" ? { background: draft.theme } : undefined}>
                  Check-Out: {draft.checkOutRequired === "on" ? "REQUIRED" : "Optional"}
                </button>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 mt-3">
              <p className="text-sm font-extrabold mb-1">Timetable Conflict Handling</p>
              <p className="text-[11px] text-[var(--dim)] mb-2">
                When a new period clashes (same teacher in two classes, same class with two subjects,
                or the same room double-booked): Block stops the save; Warn shows the clash and lets
                Admin/Principal save anyway. Every saved period is delivered to the teacher account
                with a notification either way.
              </p>
              <div className="flex flex-wrap gap-2">
                {[["block", "Block — do not save clashing periods"], ["warn", "Warn — allow saving after warning"]].map(([value, label]) => (
                  <button key={value} type="button" aria-label={`Timetable conflict ${value}`}
                    aria-pressed={(draft.timetableConflict || "block") === value}
                    onClick={() => set("timetableConflict", value ?? "block")}
                    className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${(draft.timetableConflict || "block") === value ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)]"}`}
                    style={(draft.timetableConflict || "block") === value ? { background: draft.theme } : undefined}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-[var(--dim)] mt-2">
              Assign each teacher&apos;s in-charge class (fees + attendance) and teaching classes/subjects
              (results) from Teachers → Add/Edit Teacher. Timetable periods also count as teaching
              classes automatically. Press Save All Settings after changing these toggles.
            </p>
          </div>
          <p className="text-xs text-[var(--dim)] sm:col-span-2">Roles: Admin creates/assigns all roles (Users, full control except salaries) • Principal (all modules, staff attendance portal, salaries approval) • Vice Principal (academics + staff attendance + expenses view) • Coordinator (both portions, or one portion assigned in Users) • Teacher (own account, only in-charge classes) • Accountant (fee challans, approved salaries, expenses) • Reception (students, fees, transport). Salaries stay only with the Principal until approved and forwarded to the Accountant — this cannot be granted to other roles here.</p>
        </div>
      ))}


      {section("Appearance & Sessions", Moon, (
        <div className="grid sm:grid-cols-2 gap-5">
          <label className="text-xs font-bold text-[var(--dim)]">Dark Mode
            <select aria-label="Dark mode setting" className={inputCls} value={draft.darkMode ?? "auto"} onChange={(e) => set("darkMode", e.target.value)}>
              <option value="auto">Auto (follow device)</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select></label>
          {field("sessions", "Academic Sessions (comma separated)")}
          <label className="text-xs font-bold text-[var(--dim)] sm:col-span-2">Holidays (comma separated, shown on Calendar)
            <input aria-label="Holidays list" className={inputCls} placeholder="e.g. 14 Aug Independence Day, Eid Holidays, Winter Break"
              value={draft.holidays ?? ""} onChange={(e) => set("holidays", e.target.value)} /></label>
          <p className="text-xs text-[var(--dim)] sm:col-span-2">Dark mode can also be toggled instantly with the moon/sun button at the top. Pin favourite modules with the star next to any module name; pinned modules stay on top.</p>
        </div>
      ))}

      {section("Grading, Attendance & Budget Rules", BarChart3, (
        <div className="grid sm:grid-cols-2 gap-5">
          <label className="text-xs font-bold text-[var(--dim)] sm:col-span-2">Grading Scale (Grade:Minimum %, comma separated)
            <input aria-label="Grading scale" className={inputCls} value={draft.gradingScale ?? ""} onChange={(e) => set("gradingScale", e.target.value)} /></label>
          {field("attendanceTarget", "Attendance Target (%)", "number")}
          {field("lowAttendanceThreshold", "Low Attendance Alert Below (%)", "number")}
          {field("monthlyBudget", "Monthly Budget", "number")}
          {field("pettyCashLimit", "Petty Cash Limit", "number")}
          <p className="text-xs text-[var(--dim)] sm:col-span-2">Grading scale applies everywhere: report cards, positions, toppers and profiles. Attendance threshold drives low-attendance alerts.</p>
        </div>
      ))}

      {section("Payroll Rules", Banknote, (
        <div className="grid sm:grid-cols-2 gap-5">
          {field("allowanceHeads", "Allowance Heads (comma separated)")}
          {field("deductionHeads", "Deduction Heads (comma separated)")}
          {field("taxPercent", "Income Tax % (auto in new slips)", "number")}
          {field("providentPercent", "Provident Fund % (auto in new slips)", "number")}
          <p className="text-xs text-[var(--dim)] sm:col-span-2">Overtime, loan/advance installment, tax and provident fund are deducted in net salary and printed on the salary slip. Paying a slip reduces the loan balance automatically. Salaries are visible only to the Principal until approved and forwarded to the Accountant. Absent days (Saturday, Sunday and holidays excluded) deduct automatically: monthly salary ÷ working days in month × absent days.</p>
        </div>
      ))}

      {section("Fee Challan & Holidays", Layers, (
        <div className="grid sm:grid-cols-2 gap-5">

          {field("feeDueDay", "Fee Challan Due Day of Month (1-28)", "number")}
          <label className="text-xs font-bold text-[var(--dim)]">Holiday Dates (off days, YYYY-MM-DD comma separated)
            <input aria-label="Holiday dates" className={inputCls}
              value={draft.holidayDates ?? ""} onChange={(e) => set("holidayDates", e.target.value)}
              placeholder="2026-12-25, 2027-01-01" /></label>
          <p className="text-xs text-[var(--dim)] sm:col-span-2">
            Saturday and Sunday are automatic off days. Holiday dates above (and Calendar events
            marked Holiday) are also excluded from staff attendance and salary absent deduction —
            a working day with no attendance counts Absent.
          </p>
        </div>
      ))}

      {section("Message & Notice Templates", Megaphone, (
        <div className="grid gap-3">
          <label className="text-xs font-bold text-[var(--dim)]">Fee Reminder Template — placeholders: {"{school} {student} {class} {month} {amount}"}
            <textarea aria-label="Fee reminder template" className={inputCls} rows={3} value={draft.feeReminderTemplate ?? ""} onChange={(e) => set("feeReminderTemplate", e.target.value)} /></label>
          <label className="text-xs font-bold text-[var(--dim)]">Notice Share Template — placeholders: {"{message} {school}"}
            <textarea aria-label="Notice template" className={inputCls} rows={2} value={draft.noticeTemplate ?? ""} onChange={(e) => set("noticeTemplate", e.target.value)} /></label>
        </div>
      ))}

      {section("Approvals & Audit Controls", ShieldCheck, (
        <div className="grid sm:grid-cols-2 gap-5">
          <label className="text-xs font-bold text-[var(--dim)]">Leave Approval Workflow
            <select aria-label="Approval workflow" className={inputCls} value={draft.approvalWorkflow ?? "on"} onChange={(e) => set("approvalWorkflow", e.target.value)}>
              <option value="on">On — Pending → Approve/Reject</option>
              <option value="off">Off — set status directly</option>
            </select></label>
          <label className="text-xs font-bold text-[var(--dim)]">Activity / Audit Log
            <select aria-label="Audit log setting" className={inputCls} value={draft.auditLogEnabled ?? "on"} onChange={(e) => set("auditLogEnabled", e.target.value)}>
              <option value="on">On — record every change</option>
              <option value="off">Off</option>
            </select></label>
          <p className="text-xs text-[var(--dim)] sm:col-span-2">Deleted records go to the Recycle Bin (Admin) and can be restored; the Activity Log shows who did what and when.</p>
        </div>
      ))}

      {section("Role Permission Matrix", ShieldCheck, (() => {
        let matrix: Record<string, string[]> = {};
        try { matrix = JSON.parse(draft.rolePermissions || "{}") as Record<string, string[]>; } catch { matrix = {}; }
        const permKeys = [
          { key: "dashboard", label: "Dashboard" }, { key: "alerts", label: "Alerts" },
          { key: "messages", label: "Messages & Requests" },
          ...MODULES.map((m) => ({ key: m.key, label: m.label })),
          { key: "reports", label: "Reports" }, { key: "activity", label: "Activity Log" },
          { key: "trash", label: "Recycle Bin" }, { key: "settings", label: "Settings" },
        ];
        const togglePerm = (roleName: string, key: string) => {
          const current = matrix[roleName] ?? ROLES[roleName]?.modules ?? [];
          const next = current.includes(key) ? current.filter((x) => x !== key) : [...current, key];
          set("rolePermissions", JSON.stringify({ ...matrix, [roleName]: next }));
        };
        return (
          <div className="grid gap-4">
            <p className="text-xs text-[var(--dim)]">Control exactly which modules each login role can see. Admin always has full access and cannot be locked out. Changes apply after Save All Settings.</p>
            {Object.keys(ROLES).filter((r) => r !== "Admin").map((roleName) => {
              const current = matrix[roleName] ?? ROLES[roleName]?.modules ?? [];
              return (
                <div key={roleName}>
                  <p className="text-sm font-extrabold mb-1.5">{roleName} <span className="text-xs font-semibold text-[var(--dim)]">({current.length} areas allowed)</span></p>
                  <div className="flex flex-wrap gap-1.5">
                    {permKeys.map((pk) => {
                      const on = current.includes(pk.key);
                      return (
                        <button key={pk.key} type="button" aria-label={`Toggle ${pk.label} for ${roleName}`}
                          onClick={() => togglePerm(roleName, pk.key)}
                          className={`px-2.5 py-1.5 rounded-full text-xs font-bold border ${on ? "text-white border-transparent" : "border-[var(--border)] bg-[var(--surface2)] text-[var(--dim)]"}`}
                          style={on ? { background: draft.theme } : undefined}>
                          {pk.label}{on ? " ✓" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <button type="button" className="justify-self-start px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold"
              aria-label="Reset role permissions to defaults"
              onClick={() => set("rolePermissions", "{}")}>Reset Permissions to Defaults</button>
          </div>
        );
      })())}

      {section("Data — Backup, Sample & Reset", Database, (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold"
            aria-label="Download full backup"
            onClick={() => download("school-backup.json", JSON.stringify({ settings: draft, records: records.filter((r) => r.module !== "payroll").map((r) => ({ module: r.module, data: r.d })) }, null, 2), "application/json")}>
            <Download size={16} />Download Backup (JSON)</button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold cursor-pointer">
            <RefreshCw size={16} />Import Backup
            <input aria-label="Import backup file" type="file" accept=".json" className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const parsed = JSON.parse(await file.text()) as {
                    settings?: Record<string, string>;
                    records?: { module: string; data: Record<string, string> }[];
                  };
                  const items = (parsed.records ?? [])
                    .filter((r) => r.module !== "notifications")
                    .map((r) => ({ module: r.module, data: JSON.stringify(r.data) }));
                  if (!items.length && !parsed.settings) { flash("No records found in that backup file."); return; }
                  setBusy(true);
                  if (items.length) await api.bulkInsert({ items });
                  // Restore settings too (school profile, logo, formats…).
                  // Passwords are never in a backup, so teacher logins
                  // must be recreated after restoring to a new system.
                  const settingEntries = Object.entries(parsed.settings ?? {})
                    .filter(([key, value]) => typeof value === "string"
                      && key !== "users" && !key.startsWith("__"))
                    .map(([key, value]) => ({ key, value }));
                  if (settingEntries.length) await api.saveSettings({ entries: settingEntries });
                  invalidate();
                  flash(`Imported ${items.length} records${settingEntries.length ? " and settings (including school logo)" : ""} from backup.`);
                } catch { flash("Could not import that file."); } finally { setBusy(false); }
              }} />
          </label>
          <button type="button" disabled={busy} onClick={onSample} aria-label="Load sample data"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold">
            <Plus size={16} />Load Sample Data</button>
          <span className="text-sm text-[var(--dim)] self-center">{records.length} total records saved • Salary records stay with the Principal and are not included in this backup. • Import wizard: open any module and use Import CSV (export first to get exact column names), or restore a full JSON backup here.</span>
        </div>
      ))}

      <div className="bg-[var(--surface)] border border-red-300 rounded-2xl p-4 mb-4">
        <h3 className="font-display font-bold mb-2 flex items-center gap-2 text-red-700"><Trash2 size={18} />Danger Zone — Delete Data</h3>
        <p className="text-xs text-[var(--dim)] mb-3">Delete all records of one module, or wipe the whole system. Download a backup first. This cannot be undone.</p>
        <div className="flex flex-wrap gap-2">
          {[...MODULES.map((m) => m.key), "messages", "notifications", "all"].map((k) => (
            <button key={k} type="button" aria-label={`Delete all ${k} data`}
              onClick={async () => {
                if (wipeConfirm !== k) { setWipeConfirm(k); flash(`Tap again to confirm deleting ${k === "all" ? "ALL data" : k}.`); return; }
                setBusy(true);
                try { await api.wipeModule({ module: k }); invalidate(); setWipeConfirm(""); flash(k === "all" ? "All data deleted." : `${k} data deleted.`); }
                catch { flash("Could not delete data."); } finally { setBusy(false); }
              }}
              className={`px-3 py-2 rounded-xl text-xs font-bold capitalize ${wipeConfirm === k ? "bg-red-600 text-white" : "border border-red-300 text-red-700 bg-[var(--surface)]"}`}>
              {wipeConfirm === k ? `Confirm delete ${k}` : `Delete ${k}`}
            </button>
          ))}
        </div>
      </div>

      <button type="button" disabled={busy} onClick={saveAll} aria-label="Save settings bottom"
        className="w-full py-3.5 rounded-2xl text-white font-bold disabled:opacity-50" style={{ background: draft.theme }}>
        {busy ? "Saving…" : "Save All Settings"}
      </button>
    </section>
  );
}
