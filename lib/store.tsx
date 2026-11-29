"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { SEED_DATA } from "./seed";
import { getSupabase, hasSupabase } from "./supabaseClient";
import {
  AppSetting,
  AppUser,
  Assignment,
  AuditLog,
  Booking,
  ClassAttendance,
  ClassRule,
  ClassRuleSkip,
  Exercise,
  GymClass,
  GymData,
  Member,
  Payment,
  Payroll,
  ProgressEntry,
  Routine,
  RoutineDay,
  RoutineExercise,
  Trainer,
  TrainerAttendance,
} from "./types";
import { computePayrollForWeek, mondayOfWeekISO } from "./payroll";
import { todayISO } from "./utils";

const STORAGE_KEY = "gestion-del-gym-v1";
const SESSION_KEY = "gestion-del-gym-session";

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function nextId(items: { id: number }[]): number {
  return items.reduce((m, i) => Math.max(m, i.id), 0) + 1;
}

interface GymContextValue {
  data: GymData;
  loading: boolean;
  mode: "supabase" | "demo";
  syncStatus: { mode: "supabase" | "demo"; loadErrors: string[]; usingSeed: boolean };
  currentUser: AppUser | null;
  login: (username: string, pin: string) => string | null;
  logout: () => void;
  setupAdmin: (name: string, username: string, pin: string) => string | null;
  createUser: (u: Omit<AppUser, "id">) => string | null;
  updateUser: (u: AppUser) => void;
  deleteUser: (id: number) => void;
  saveMember: (m: Member) => void;
  deleteMember: (id: number) => void;
  saveClass: (c: GymClass) => void;
  deleteClass: (id: number) => void;
  saveClassRule: (r: ClassRule) => void;
  deleteClassRule: (id: number) => void;
  skipClassDay: (ruleId: number, date: string) => void;
  restoreClassDay: (ruleId: number, date: string) => void;
  setClassCoach: (classId: number, coach: string) => void;
  setRuleCoach: (ruleId: number, coach: string) => void;
  saveSetting: (key: string, value: string) => void;
  bookMember: (classId: number, memberId: number) => void;
  cancelBooking: (classId: number, memberId: number) => void;
  setAttendance: (bookingId: number, attended: boolean | null) => void;
  checkIn: (classId: number, memberId: number) => boolean;
  savePayment: (p: Payment) => void;
  deletePayment: (id: number) => void;
  markPaid: (id: number) => void;
  saveExercise: (e: Exercise) => void;
  deleteExercise: (id: number) => void;
  saveRoutine: (r: Routine) => void;
  deleteRoutine: (id: number) => void;
  addRoutineDay: (routineId: number, title: string) => void;
  deleteRoutineDay: (routineId: number, dayId: number) => void;
  addRoutineExercise: (routineId: number, dayId: number, ex: Omit<RoutineExercise, "id" | "routineDayId">) => void;
  deleteRoutineExercise: (routineId: number, dayId: number, exId: number) => void;
  assignRoutine: (memberId: number, routineId: number) => void;
  removeAssignment: (id: number) => void;
  saveProgress: (p: ProgressEntry) => void;
  deleteProgress: (id: number) => void;
  // --- Módulo de entrenadores / asistencia / nómina (solo capa de datos) ---
  logAudit: (action: string, entity: string, entityId: number | null, actor: string, details: string) => void;
  saveTrainer: (t: Trainer, actor: string) => void;
  setTrainerPay: (
    trainerId: number,
    patch: { payMode: Trainer["payMode"]; hourlyRateCents: number | null; weeklyFixedCents: number | null; effectiveDate: string },
    actor: string
  ) => void;
  trainerForUser: (user: AppUser | null) => Trainer | null;
  ensureRealClass: (classId: number) => number;
  clockIn: (
    trainerId: number,
    classId: number,
    actor: string,
    opts?: { manual?: boolean }
  ) => { ok: boolean; error?: string; record?: TrainerAttendance };
  confirmClass: (
    attendanceId: number,
    taught: "impartida" | "no_impartida" | "cubierta",
    opts: { substituteTrainerId?: number | null; reason?: string; notes?: string },
    actor: string
  ) => { ok: boolean; error?: string };
  validateAttendance: (attendanceId: number, approve: boolean, actor: string) => void;
  recordClassAttendance: (
    classId: number,
    trainerId: number,
    entries: { memberId: number | null; guestName: string; attended: boolean; kind: ClassAttendance["kind"] }[],
    actor: string,
    incidents?: string
  ) => { ok: boolean; error?: string };
  correctClassAttendance: (id: number, patch: Partial<ClassAttendance>, actor: string) => void;
  correctTrainerAttendance: (id: number, patch: Partial<TrainerAttendance>, actor: string) => boolean;
  generatePayroll: (weekStart: string, actor: string) => void;
  markPayrollPaid: (payrollId: number, actor: string, paidAmountCents?: number) => void;
  deleteTrainer: (id: number, actor: string) => void;
}

const GymContext = createContext<GymContextValue | null>(null);

export function useGym(): GymContextValue {
  const ctx = useContext(GymContext);
  if (!ctx) throw new Error("useGym debe usarse dentro de GymProvider");
  return ctx;
}

/** Lee un ajuste por clave, con valor por defecto si aún no está guardado. */
export function getSetting(settings: AppSetting[] | undefined, key: string, fallback: string): string {
  return settings?.find((s) => s.key === key)?.value ?? fallback;
}

// --- Mapeo Supabase <-> tipos (las tablas usan snake_case) ---
function fromDbRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const camel = k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
    out[camel] = v;
  }
  if (table === "payments") {
    out.amountCents = (row as { amount_cents?: number }).amount_cents ?? 0;
  }
  if (table === "app_users") {
    out.pin = (row as { pin_hash?: string }).pin_hash ?? "";
  }
  return out;
}

function toDbRow(table: string, item: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(item)) {
    if (k === "days" || k === "exercises") continue;
    const snake = k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
    out[snake] = v;
  }
  if (table === "payments") {
    out.amount_cents = (item as { amountCents?: number }).amountCents ?? 0;
    delete out.amount_cents;
  }
  if (table === "app_users") {
    // Demo: se guarda el PIN como pin_hash (hash real en producción: ver README).
    out.pin_hash = (item as { pin?: string }).pin ?? "";
    delete out.pin;
  }
  if (table === "routines") {
    out.days = (item as { days?: unknown }).days ?? [];
  }
  if (table === "class_rules") {
    // days es un array de enteros (0=domingo … 6=sábado); el bucle genérico lo omite.
    out.days = (item as { days?: unknown }).days ?? [];
  }
  if (table === "members" && !(item as { membershipType?: string }).membershipType) {
    // La columna membership_type aún no existe en la base viva hasta que se
    // corra supabase/migration-member-membership-type.sql: si el valor está
    // vacío no se envía, para que el guardado del resto del cliente no falle
    // por una columna desconocida. Con un tipo asignado, el guardado solo se
    // persiste en Supabase después de correr esa migración (en local sí se ve).
    delete out.membership_type;
  }
  if (table === "classes") {
    // Las sesiones virtuales nunca se sincronizan como filas reales.
    delete out.virtual;
    delete out.rule_id;
  }
  if (
    table === "trainer_attendance" ||
    table === "class_attendance" ||
    table === "audit_log" ||
    table === "trainer_pay_history"
  ) {
    // created_at lo pone el servidor (DEFAULT now()): es la hora del servidor,
    // nunca la del teléfono. No se envía.
    delete out.created_at;
  }
  return out;
}

const TABLES: (keyof GymData)[] = [
  "members",
  "classes",
  "classRules",
  "classRuleSkips",
  "settings",
  "bookings",
  "payments",
  "exercises",
  "routines",
  "assignments",
  "progress",
  "users",
  "trainers",
  "trainerPayHistory",
  "trainerAttendance",
  "classAttendance",
  "payrolls",
  "auditLog",
];
const TABLE_NAME: Record<keyof GymData, string> = {
  members: "members",
  classes: "classes",
  classRules: "class_rules",
  classRuleSkips: "class_rule_skips",
  settings: "settings",
  bookings: "bookings",
  payments: "payments",
  exercises: "exercises",
  routines: "routines",
  assignments: "assignments",
  progress: "progress",
  users: "app_users",
  trainers: "trainers",
  trainerPayHistory: "trainer_pay_history",
  trainerAttendance: "trainer_attendance",
  classAttendance: "class_attendance",
  payrolls: "payrolls",
  auditLog: "audit_log",
};

// --- Horarios semanales (clases en serie): las reglas generan sesiones virtuales ---
const EXPAND_WEEKS = 12;

function toISODateLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function expandClasses(classes: GymClass[], rules: ClassRule[], skips: ClassRuleSkip[]): GymClass[] {
  const out = [...classes];
  const today = todayISO();
  const start = new Date(today + "T12:00:00");
  const skipSet = new Set(skips.map((s) => `${s.ruleId}|${s.date}`));
  const realKeys = new Set(classes.map((c) => `${c.date}|${c.startTime}|${c.title}`));
  let seq = 0;
  for (const rule of rules) {
    if (!rule.active) continue;
    for (let i = 0; i < EXPAND_WEEKS * 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = toISODateLocal(d);
      if (iso < rule.startDate) continue;
      if (!rule.days.includes(d.getDay())) continue;
      if (skipSet.has(`${rule.id}|${iso}`)) continue;
      if (realKeys.has(`${iso}|${rule.startTime}|${rule.title}`)) continue;
      out.push({
        id: -(rule.id * 1000000 + seq),
        title: rule.title,
        type: rule.type,
        date: iso,
        startTime: rule.startTime,
        durationMin: rule.durationMin,
        coach: rule.coach,
        capacity: rule.capacity,
        notes: rule.notes,
        virtual: true,
        ruleId: rule.id,
      });
      seq++;
    }
  }
  return out.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
}

// Marca en notas cuando el entrenador de una clase se cambia a mano un día concreto:
// esos días mandan sobre la serie y un cambio de entrenador de la serie no los toca.
const MANUAL_COACH_MARK = "Entrenador manual";
function markManualCoach(notes: string): string {
  if ((notes || "").includes(MANUAL_COACH_MARK)) return notes;
  return notes ? `${notes} · ${MANUAL_COACH_MARK}` : MANUAL_COACH_MARK;
}

/** Suma minutos a una hora HH:MM y devuelve HH:MM (p. ej. 19:00 + 60 → 20:00). */
function addMinutesToHHMM(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (h || 0) * 60 + (m || 0) + minutes;
  const hh = Math.floor(total / 60) % 24;
  const mm = ((total % 60) + 60) % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** Fecha/hora local de inicio de una clase a partir de su fecha y hora. */
function classStartDate(date: string, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00`);
}

export function GymProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<GymData>(() => clone(SEED_DATA));
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [usingSeed, setUsingSeed] = useState(false);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const mode: "supabase" | "demo" = hasSupabase ? "supabase" : "demo";

  // Carga inicial
  useEffect(() => {
    async function load() {
      // Sesión guardada
      try {
        const rawSession = localStorage.getItem(SESSION_KEY);
        if (rawSession) {
          const parsed = JSON.parse(rawSession) as AppUser;
          setCurrentUser(parsed);
        }
      } catch {
        /* sin sesión */
      }
      const sb = getSupabase();
      if (!sb) {
        // Modo demo: localStorage o semilla
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as GymData;
            if (parsed && Array.isArray(parsed.members)) {
              // Datos guardados antes de los horarios semanales: normalizar.
              if (!Array.isArray(parsed.classRules)) parsed.classRules = [];
              if (!Array.isArray(parsed.classRuleSkips)) parsed.classRuleSkips = [];
              if (!Array.isArray(parsed.settings)) parsed.settings = [];
              // Datos guardados antes del módulo de entrenadores: normalizar.
              if (!Array.isArray(parsed.trainers)) parsed.trainers = [];
              if (!Array.isArray(parsed.trainerPayHistory)) parsed.trainerPayHistory = [];
              if (!Array.isArray(parsed.trainerAttendance)) parsed.trainerAttendance = [];
              if (!Array.isArray(parsed.classAttendance)) parsed.classAttendance = [];
              if (!Array.isArray(parsed.payrolls)) parsed.payrolls = [];
              if (!Array.isArray(parsed.auditLog)) parsed.auditLog = [];
              setData(parsed);
            }
          }
        } catch {
          /* semilla */
        }
        setLoading(false);
        return;
      }
      try {
        const loaded: Partial<GymData> = {};
        const failed: string[] = [];
        for (const key of TABLES) {
          try {
            const { data: rows, error } = await sb.from(TABLE_NAME[key]).select("*").order("id");
            if (error) throw error;
            loaded[key] = (rows || []).map((r) => fromDbRow(TABLE_NAME[key], r as Record<string, unknown>)) as never;
          } catch (tableError) {
            // Una tabla que aún no existe (p. ej. class_rules antes de correr la migración)
            // no debe tumbar toda la carga: se sigue con las demás.
            console.warn(`No se pudo cargar ${TABLE_NAME[key]}, se sigue sin esa tabla:`, tableError);
            failed.push(TABLE_NAME[key]);
            loaded[key] = [] as never;
          }
        }
        setLoadErrors(failed);
        // Si Supabase está vacío y es la primera vez, sembrar desde los datos iniciales
        const empty = (loaded.members as Member[] | undefined)?.length === 0;
        if (empty) {
          setUsingSeed(true);
          setData(clone(SEED_DATA));
        } else {
          setData((prev) => ({ ...prev, ...(loaded as GymData) }));
        }
      } catch (e) {
        console.warn("No se pudo cargar Supabase, usando modo local:", e);
      }
      setLoading(false);
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persistencia en modo demo
  useEffect(() => {
    if (loading || mode !== "demo") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* almacenamiento lleno */
    }
  }, [data, loading, mode]);

  useEffect(() => {
    try {
      if (currentUser) localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      /* sin storage */
    }
  }, [currentUser]);

  async function syncRow(table: keyof GymData, item: Record<string, unknown>, deleted = false) {
    const sb = getSupabase();
    if (!sb) return;
    try {
      if (deleted) {
        await sb.from(TABLE_NAME[table]).delete().eq("id", item.id as number);
      } else {
        const row = toDbRow(TABLE_NAME[table], item);
        await sb.from(TABLE_NAME[table]).upsert(row);
      }
    } catch (e) {
      console.warn("Sync Supabase falló (se guarda en local):", e);
    }
  }

  function update<K extends keyof GymData>(key: K, fn: (items: GymData[K]) => GymData[K]) {
    setData((prev) => {
      const next = { ...prev, [key]: fn(prev[key]) };
      return next;
    });
  }

  const value: GymContextValue = useMemo(() => {
    const rules = data.classRules ?? [];
    const ruleSkips = data.classRuleSkips ?? [];
    const expandedClasses = expandClasses(data.classes, rules, ruleSkips);
    const login = (username: string, pin: string): string | null => {
      const user = data.users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
      if (!user || user.pin !== pin) return "Usuario o PIN incorrectos";
      setCurrentUser(user);
      return null;
    };
    const logout = () => setCurrentUser(null);
    const setupAdmin = (name: string, username: string, pin: string): string | null => {
      if (data.users.some((u) => u.role === "administrador")) return "Ya existe una cuenta de administrador";
      if (data.users.some((u) => u.username.toLowerCase() === username.trim().toLowerCase()))
        return "Ese usuario ya existe";
      if (pin.length < 4) return "El PIN debe tener al menos 4 dígitos";
      const admin: AppUser = { id: nextId(data.users), name, username: username.trim(), role: "administrador", memberId: null, pin };
      update("users", (items) => [...items, admin]);
      void syncRow("users", admin as unknown as Record<string, unknown>);
      setCurrentUser(admin);
      return null;
    };
    const createUser = (u: Omit<AppUser, "id">): string | null => {
      if (data.users.some((x) => x.username.toLowerCase() === u.username.trim().toLowerCase()))
        return "Ese usuario ya existe";
      const user: AppUser = { ...u, id: nextId(data.users), username: u.username.trim() };
      update("users", (items) => [...items, user]);
      void syncRow("users", user as unknown as Record<string, unknown>);
      return null;
    };
    const updateUser = (u: AppUser) => {
      update("users", (items) => items.map((x) => (x.id === u.id ? u : x)));
      void syncRow("users", u as unknown as Record<string, unknown>);
    };
    const deleteUser = (id: number) => {
      const u = data.users.find((x) => x.id === id);
      if (u?.role === "administrador") return;
      update("users", (items) => items.filter((x) => x.id !== id));
      if (u) void syncRow("users", u as unknown as Record<string, unknown>, true);
    };
    const saveMember = (m: Member) => {
      const item = m.id ? m : { ...m, id: nextId(data.members) };
      update("members", (items) => (m.id ? items.map((x) => (x.id === m.id ? item : x)) : [...items, item]));
      void syncRow("members", item as unknown as Record<string, unknown>);
    };
    const deleteMember = (id: number) => {
      update("members", (items) => items.filter((x) => x.id !== id));
      update("payments", (items) => items.filter((x) => x.memberId !== id));
      update("bookings", (items) => items.filter((x) => x.memberId !== id));
      update("assignments", (items) => items.filter((x) => x.memberId !== id));
      update("progress", (items) => items.filter((x) => x.memberId !== id));
      void syncRow("members", { id } as Record<string, unknown>, true);
    };
    const saveClass = (c: GymClass) => {
      const item = c.id ? c : { ...c, id: nextId(data.classes) };
      update("classes", (items) => (c.id ? items.map((x) => (x.id === c.id ? item : x)) : [...items, item]));
      void syncRow("classes", item as unknown as Record<string, unknown>);
    };
    const saveClassRule = (r: ClassRule) => {
      const item = r.id ? r : { ...r, id: nextId(rules) };
      update("classRules", (items) => (r.id ? items.map((x) => (x.id === r.id ? item : x)) : [...items, item]));
      void syncRow("classRules", item as unknown as Record<string, unknown>);
      // Si cambia la hora de la serie, las clases sueltas que coinciden con el horario
      // anterior se mueven a la nueva hora para que no queden dos sesiones ese día.
      // Los días que se quitan de la serie no se borran: esas clases de la semana en curso se quedan.
      const old = r.id ? rules.find((x) => x.id === r.id) : undefined;
      if (old && old.startTime !== r.startTime) {
        const affected = data.classes.filter((c) => {
          if (c.title !== old.title || c.startTime !== old.startTime) return false;
          if (c.date < old.startDate) return false;
          const weekday = new Date(c.date + "T12:00:00").getDay();
          return old.days.includes(weekday);
        });
        if (affected.length > 0) {
          const ids = new Set(affected.map((c) => c.id));
          update("classes", (items) => items.map((x) => (ids.has(x.id) ? { ...x, startTime: r.startTime } : x)));
          for (const c of affected) void syncRow("classes", { ...c, startTime: r.startTime } as unknown as Record<string, unknown>);
        }
      }
    };
    const deleteClassRule = (id: number) => {
      const skips = ruleSkips.filter((s) => s.ruleId === id);
      update("classRules", (items) => items.filter((x) => x.id !== id));
      update("classRuleSkips", (items) => items.filter((x) => x.ruleId !== id));
      void syncRow("classRules", { id } as Record<string, unknown>, true);
      for (const s of skips) void syncRow("classRuleSkips", s as unknown as Record<string, unknown>, true);
    };
    const skipClassDay = (ruleId: number, date: string) => {
      if (ruleSkips.some((s) => s.ruleId === ruleId && s.date === date)) return;
      const skip: ClassRuleSkip = { id: nextId(ruleSkips), ruleId, date };
      update("classRuleSkips", (items) => [...items, skip]);
      void syncRow("classRuleSkips", skip as unknown as Record<string, unknown>);
    };
    const restoreClassDay = (ruleId: number, date: string) => {
      const skip = ruleSkips.find((s) => s.ruleId === ruleId && s.date === date);
      update("classRuleSkips", (items) => items.filter((x) => !(x.ruleId === ruleId && x.date === date)));
      if (skip) void syncRow("classRuleSkips", skip as unknown as Record<string, unknown>, true);
    };
    // Cambiar el entrenador de una sesión: si es de una serie, solo cambia ese día
    // (la sesión se convierte en clase real con el nuevo entrenador).
    // El cambio manual queda marcado: un cambio de la serie no lo sobrescribe.
    const setClassCoach = (classId: number, coach: string) => {
      const cls = expandedClasses.find((c) => c.id === classId);
      if (!cls) return;
      const name = coach.trim() || "—";
      if (cls.virtual) {
        const real: GymClass = {
          id: nextId(data.classes),
          title: cls.title,
          type: cls.type,
          date: cls.date,
          startTime: cls.startTime,
          durationMin: cls.durationMin,
          coach: name,
          capacity: cls.capacity,
          notes: markManualCoach(cls.notes),
        };
        update("classes", (items) => [...items, real]);
        void syncRow("classes", real as unknown as Record<string, unknown>);
      } else {
        const item = { ...cls, coach: name, notes: markManualCoach(cls.notes) };
        update("classes", (items) => items.map((x) => (x.id === classId ? item : x)));
        void syncRow("classes", item as unknown as Record<string, unknown>);
      }
    };
    // Cambiar el entrenador de toda una serie (horario semanal).
    const setRuleCoach = (ruleId: number, coach: string) => {
      const rule = rules.find((r) => r.id === ruleId);
      if (!rule) return;
      const name = coach.trim() || "—";
      const item = { ...rule, coach: name };
      update("classRules", (items) => items.map((x) => (x.id === ruleId ? item : x)));
      void syncRow("classRules", item as unknown as Record<string, unknown>);
      // Sincronizar las clases sueltas que coinciden con la serie para que el cambio
      // se vea ya en el calendario (también repara cambios de antes del arreglo).
      // No se tocan los días cuyo entrenador se cambió manualmente: esos mandan.
      const affected = data.classes.filter((c) => {
        if (c.title !== rule.title || c.startTime !== rule.startTime) return false;
        if (c.date < rule.startDate) return false;
        const weekday = new Date(c.date + "T12:00:00").getDay();
        if (!rule.days.includes(weekday)) return false;
        if ((c.notes || "").includes(MANUAL_COACH_MARK)) return false;
        return c.coach !== name;
      });
      if (affected.length > 0) {
        const ids = new Set(affected.map((c) => c.id));
        update("classes", (items) => items.map((x) => (ids.has(x.id) ? { ...x, coach: name } : x)));
        for (const c of affected) void syncRow("classes", { ...c, coach: name } as unknown as Record<string, unknown>);
      }
    };

    // Guardar un ajuste (clave/valor), p. ej. la plantilla de WhatsApp.
    const saveSetting = (key: string, value: string) => {
      const existing = (data.settings ?? []).find((s) => s.key === key);
      const item: AppSetting = existing ? { ...existing, value } : { id: nextId(data.settings ?? []), key, value };
      update("settings", (items) => (existing ? items.map((x) => (x.id === existing.id ? item : x)) : [...items, item]));
      void syncRow("settings", item as unknown as Record<string, unknown>);
    };
    const deleteClass = (id: number) => {
      // Una sesión virtual es un día de una serie: eliminarla solo cancela ese día.
      const virtual = expandedClasses.find((c) => c.id === id && c.virtual);
      if (virtual && virtual.ruleId != null) {
        skipClassDay(virtual.ruleId, virtual.date);
        return;
      }
      update("classes", (items) => items.filter((x) => x.id !== id));
      update("bookings", (items) => items.filter((x) => x.classId !== id));
      void syncRow("classes", { id } as Record<string, unknown>, true);
    };
    const bookMember = (classId: number, memberId: number) => {
      // Un cliente dado de baja no puede reservar.
      const m = data.members.find((x) => x.id === memberId);
      if (m && m.status !== "activo") return;
      let cls = expandedClasses.find((c) => c.id === classId);
      if (!cls) return;
      // Reservar una sesión virtual la convierte en clase real (se guarda en la base).
      if (cls.virtual) {
        const real: GymClass = {
          id: nextId(data.classes),
          title: cls.title,
          type: cls.type,
          date: cls.date,
          startTime: cls.startTime,
          durationMin: cls.durationMin,
          coach: cls.coach,
          capacity: cls.capacity,
          notes: cls.notes,
        };
        update("classes", (items) => [...items, real]);
        void syncRow("classes", real as unknown as Record<string, unknown>);
        classId = real.id;
        cls = real;
      }
      const booked = data.bookings.filter((b) => b.classId === classId).length;
      if (booked >= cls.capacity) return;
      if (data.bookings.some((b) => b.classId === classId && b.memberId === memberId)) return;
      const b: Booking = { id: nextId(data.bookings), classId, memberId, attended: null };
      update("bookings", (items) => [...items, b]);
      void syncRow("bookings", b as unknown as Record<string, unknown>);
    };
    const cancelBooking = (classId: number, memberId: number) => {
      const b = data.bookings.find((x) => x.classId === classId && x.memberId === memberId);
      update("bookings", (items) => items.filter((x) => !(x.classId === classId && x.memberId === memberId)));
      if (b) void syncRow("bookings", b as unknown as Record<string, unknown>, true);
    };
    const setAttendance = (bookingId: number, attended: boolean | null) => {
      update("bookings", (items) => items.map((x) => (x.id === bookingId ? { ...x, attended } : x)));
      const b = data.bookings.find((x) => x.id === bookingId);
      if (b) void syncRow("bookings", { ...b, attended } as unknown as Record<string, unknown>);
    };
    // Registrar la entrada de un cliente a una clase (check-in con QR):
    // lo inscribe si no lo está y marca su asistencia en el mismo paso,
    // para que la entrada quede guardada en la base. Devuelve false si no
    // se pudo registrar (cliente inactivo o clase llena).
    const checkIn = (classId: number, memberId: number): boolean => {
      const m = data.members.find((x) => x.id === memberId);
      if (!m || m.status !== "activo") return false;
      let cls = expandedClasses.find((c) => c.id === classId);
      if (!cls) return false;
      // Una sesión virtual se convierte en clase real, como al reservar.
      if (cls.virtual) {
        const real: GymClass = {
          id: nextId(data.classes),
          title: cls.title,
          type: cls.type,
          date: cls.date,
          startTime: cls.startTime,
          durationMin: cls.durationMin,
          coach: cls.coach,
          capacity: cls.capacity,
          notes: cls.notes,
        };
        update("classes", (items) => [...items, real]);
        void syncRow("classes", real as unknown as Record<string, unknown>);
        classId = real.id;
        cls = real;
      }
      const existing = data.bookings.find((b) => b.classId === classId && b.memberId === memberId);
      if (existing) {
        if (existing.attended === true) return true;
        update("bookings", (items) => items.map((x) => (x.id === existing.id ? { ...x, attended: true } : x)));
        void syncRow("bookings", { ...existing, attended: true } as unknown as Record<string, unknown>);
        return true;
      }
      const booked = data.bookings.filter((b) => b.classId === classId).length;
      if (booked >= cls.capacity) return false;
      const b: Booking = { id: nextId(data.bookings), classId, memberId, attended: true };
      update("bookings", (items) => [...items, b]);
      void syncRow("bookings", b as unknown as Record<string, unknown>);
      return true;
    };
    const savePayment = (p: Payment) => {
      const item = p.id ? p : { ...p, id: nextId(data.payments) };
      update("payments", (items) => (p.id ? items.map((x) => (x.id === p.id ? item : x)) : [...items, item]));
      void syncRow("payments", item as unknown as Record<string, unknown>);
    };
    const deletePayment = (id: number) => {
      update("payments", (items) => items.filter((x) => x.id !== id));
      void syncRow("payments", { id } as Record<string, unknown>, true);
    };
    const markPaid = (id: number) => {
      const today = new Date().toISOString().slice(0, 10);
      update("payments", (items) => items.map((x) => (x.id === id ? { ...x, paidDate: today } : x)));
      const p = data.payments.find((x) => x.id === id);
      if (p) void syncRow("payments", { ...p, paidDate: today } as unknown as Record<string, unknown>);
    };
    const saveExercise = (e: Exercise) => {
      const item = e.id ? e : { ...e, id: nextId(data.exercises) };
      update("exercises", (items) => (e.id ? items.map((x) => (x.id === e.id ? item : x)) : [...items, item]));
      void syncRow("exercises", item as unknown as Record<string, unknown>);
    };
    const deleteExercise = (id: number) => {
      update("exercises", (items) => items.filter((x) => x.id !== id));
      void syncRow("exercises", { id } as Record<string, unknown>, true);
    };
    const saveRoutine = (r: Routine) => {
      const item = r.id ? r : { ...r, id: nextId(data.routines) };
      update("routines", (items) => (r.id ? items.map((x) => (x.id === r.id ? item : x)) : [...items, item]));
      void syncRow("routines", item as unknown as Record<string, unknown>);
    };
    const deleteRoutine = (id: number) => {
      update("routines", (items) => items.filter((x) => x.id !== id));
      update("assignments", (items) => items.filter((x) => x.routineId !== id));
      void syncRow("routines", { id } as Record<string, unknown>, true);
    };
    const addRoutineDay = (routineId: number, title: string) => {
      update("routines", (items) =>
        items.map((r) => {
          if (r.id !== routineId) return r;
          const dayId = r.days.reduce((m, d) => Math.max(m, d.id), 0) + 1;
          const day: RoutineDay = { id: dayId, routineId, title, exercises: [] };
          const next = { ...r, days: [...r.days, day] };
          void syncRow("routines", next as unknown as Record<string, unknown>);
          return next;
        }),
      );
    };
    const deleteRoutineDay = (routineId: number, dayId: number) => {
      update("routines", (items) =>
        items.map((r) => {
          if (r.id !== routineId) return r;
          const next = { ...r, days: r.days.filter((d) => d.id !== dayId) };
          void syncRow("routines", next as unknown as Record<string, unknown>);
          return next;
        }),
      );
    };
    const addRoutineExercise = (routineId: number, dayId: number, ex: Omit<RoutineExercise, "id" | "routineDayId">) => {
      update("routines", (items) =>
        items.map((r) => {
          if (r.id !== routineId) return r;
          const next = {
            ...r,
            days: r.days.map((d) => {
              if (d.id !== dayId) return d;
              const exId = d.exercises.reduce((m, e) => Math.max(m, e.id), 0) + 1;
              return { ...d, exercises: [...d.exercises, { ...ex, id: exId, routineDayId: dayId }] };
            }),
          };
          void syncRow("routines", next as unknown as Record<string, unknown>);
          return next;
        }),
      );
    };
    const deleteRoutineExercise = (routineId: number, dayId: number, exId: number) => {
      update("routines", (items) =>
        items.map((r) => {
          if (r.id !== routineId) return r;
          const next = {
            ...r,
            days: r.days.map((d) => (d.id === dayId ? { ...d, exercises: d.exercises.filter((e) => e.id !== exId) } : d)),
          };
          void syncRow("routines", next as unknown as Record<string, unknown>);
          return next;
        }),
      );
    };
    const assignRoutine = (memberId: number, routineId: number) => {
      const today = new Date().toISOString().slice(0, 10);
      update("assignments", (items) => [
        ...items.map((a) => (a.memberId === memberId ? { ...a, active: false } : a)),
        { id: nextId(data.assignments), memberId, routineId, startDate: today, active: true },
      ]);
    };
    const removeAssignment = (id: number) => {
      update("assignments", (items) => items.filter((x) => x.id !== id));
      void syncRow("assignments", { id } as Record<string, unknown>, true);
    };
    const saveProgress = (p: ProgressEntry) => {
      const item = p.id ? p : { ...p, id: nextId(data.progress) };
      update("progress", (items) => (p.id ? items.map((x) => (x.id === p.id ? item : x)) : [...items, item]));
      void syncRow("progress", item as unknown as Record<string, unknown>);
    };
    const deleteProgress = (id: number) => {
      update("progress", (items) => items.filter((x) => x.id !== id));
      void syncRow("progress", { id } as Record<string, unknown>, true);
    };

    // --- Módulo de entrenadores / asistencia / nómina (solo capa de datos) ---
    // Todas usan los datos del closure `data`, como las funciones existentes.
    const trainersList = data.trainers ?? [];
    const payHistoryList = data.trainerPayHistory ?? [];
    const trainerAttendanceList = data.trainerAttendance ?? [];
    const classAttendanceList = data.classAttendance ?? [];
    const payrollsList = data.payrolls ?? [];
    const auditLogList = data.auditLog ?? [];

    const logAudit = (action: string, entity: string, entityId: number | null, actor: string, details: string) => {
      const row: AuditLog = {
        id: nextId(auditLogList),
        action,
        entity,
        entityId,
        actor,
        details,
        createdAt: new Date().toISOString(),
      };
      update("auditLog", (items) => [...items, row]);
      void syncRow("auditLog", row as unknown as Record<string, unknown>);
    };

    const addPayHistory = (
      trainerId: number,
      payMode: Trainer["payMode"],
      hourlyRateCents: number | null,
      weeklyFixedCents: number | null,
      effectiveDate: string,
      actor: string
    ) => {
      const row = {
        id: nextId(payHistoryList),
        trainerId,
        payMode,
        hourlyRateCents,
        weeklyFixedCents,
        effectiveDate,
        createdBy: actor,
        createdAt: new Date().toISOString(),
      };
      update("trainerPayHistory", (items) => [...items, row]);
      void syncRow("trainerPayHistory", row as unknown as Record<string, unknown>);
    };

    const saveTrainer = (t: Trainer, actor: string) => {
      const existing = trainersList.find((x) => x.id === t.id);
      const item = t.id ? t : { ...t, id: nextId(trainersList) };
      update("trainers", (items) => (t.id ? items.map((x) => (x.id === t.id ? item : x)) : [...items, item]));
      void syncRow("trainers", item as unknown as Record<string, unknown>);
      const hasRate = item.payMode !== "" || item.hourlyRateCents != null || item.weeklyFixedCents != null;
      if (!existing) {
        // Entrenador nuevo con modalidad/tarifa: su primera fila de historial.
        if (hasRate) addPayHistory(item.id, item.payMode, item.hourlyRateCents, item.weeklyFixedCents, todayISO(), actor);
      } else if (
        existing.payMode !== item.payMode ||
        existing.hourlyRateCents !== item.hourlyRateCents ||
        existing.weeklyFixedCents !== item.weeklyFixedCents
      ) {
        // Cambio de modalidad/tarifa: una fila de historial con vigencia hoy.
        addPayHistory(item.id, item.payMode, item.hourlyRateCents, item.weeklyFixedCents, todayISO(), actor);
      }
    };

    const setTrainerPay = (
      trainerId: number,
      patch: { payMode: Trainer["payMode"]; hourlyRateCents: number | null; weeklyFixedCents: number | null; effectiveDate: string },
      actor: string
    ) => {
      const trainer = trainersList.find((x) => x.id === trainerId);
      if (!trainer) return;
      const item: Trainer = {
        ...trainer,
        payMode: patch.payMode,
        hourlyRateCents: patch.hourlyRateCents,
        weeklyFixedCents: patch.weeklyFixedCents,
      };
      update("trainers", (items) => items.map((x) => (x.id === trainerId ? item : x)));
      void syncRow("trainers", item as unknown as Record<string, unknown>);
      addPayHistory(trainerId, patch.payMode, patch.hourlyRateCents, patch.weeklyFixedCents, patch.effectiveDate, actor);
    };

    const trainerForUser = (user: AppUser | null): Trainer | null => {
      if (!user) return null;
      const byId = trainersList.find((t) => t.userId === user.id);
      if (byId) return byId;
      const norm = (s: string) => s.trim().toLowerCase();
      return trainersList.find((t) => norm(t.name) === norm(user.name)) ?? null;
    };

    // Materializa una sesión virtual como clase real (mismos campos que
    // checkIn/bookMember, sin marcas en notes) y devuelve su id real.
    const ensureRealClass = (classId: number): number => {
      if (classId > 0) return classId;
      const cls = expandedClasses.find((c) => c.id === classId);
      if (!cls || !cls.virtual) return classId;
      const real: GymClass = {
        id: nextId(data.classes),
        title: cls.title,
        type: cls.type,
        date: cls.date,
        startTime: cls.startTime,
        durationMin: cls.durationMin,
        coach: cls.coach,
        capacity: cls.capacity,
        notes: cls.notes,
      };
      update("classes", (items) => [...items, real]);
      void syncRow("classes", real as unknown as Record<string, unknown>);
      return real.id;
    };

    const clockIn = (
      trainerId: number,
      classId: number,
      actor: string,
      opts?: { manual?: boolean }
    ): { ok: boolean; error?: string; record?: TrainerAttendance } => {
      const cls = expandedClasses.find((c) => c.id === classId);
      if (!cls) return { ok: false, error: "sin-clase" };
      const realId = ensureRealClass(classId);
      // (b) Duplicado: la UNIQUE de BD (trainer, clase, fecha, hora) es el respaldo.
      if (
        trainerAttendanceList.some(
          (r) => r.trainerId === trainerId && r.classId === realId && r.date === cls.date && r.hourStart === cls.startTime
        )
      ) {
        return { ok: false, error: "duplicado" };
      }
      // (c) Ventana de entrada: desde 15 min antes del inicio. La hora local del
      // teléfono solo se usa para esta comprobación; la hora registrada es
      // createdAt del servidor (DEFAULT now()).
      const start = classStartDate(cls.date, cls.startTime);
      if (new Date().getTime() < start.getTime() - 15 * 60 * 1000) {
        return { ok: false, error: "futuro" };
      }
      const record: TrainerAttendance = {
        id: nextId(trainerAttendanceList),
        trainerId,
        classId: realId,
        date: cls.date,
        hourStart: cls.startTime,
        hourEnd: addMinutesToHHMM(cls.startTime, cls.durationMin),
        classType: cls.type,
        status: "pendiente",
        taught: null,
        substituteTrainerId: null,
        reason: "",
        clientAttendanceClosed: false,
        createdAt: new Date().toISOString(),
        validatedBy: "",
        validatedAt: null,
        notes: "",
      };
      update("trainerAttendance", (items) => [...items, record]);
      void syncRow("trainerAttendance", record as unknown as Record<string, unknown>);
      if (opts?.manual) {
        logAudit("registro manual", "trainer_attendance", record.id, actor, `${cls.title} ${cls.date} ${cls.startTime}`);
      }
      return { ok: true, record };
    };

    const confirmClass = (
      attendanceId: number,
      taught: "impartida" | "no_impartida" | "cubierta",
      opts: { substituteTrainerId?: number | null; reason?: string; notes?: string },
      actor: string
    ): { ok: boolean; error?: string } => {
      const rec = trainerAttendanceList.find((r) => r.id === attendanceId);
      if (!rec) return { ok: false, error: "sin-registro" };
      // Solo si la clase ya empezó (no se exige que haya terminado).
      if (new Date().getTime() < classStartDate(rec.date, rec.hourStart).getTime()) {
        return { ok: false, error: "aun-no-inicia" };
      }
      if (taught === "cubierta" && (!opts.substituteTrainerId || opts.substituteTrainerId === rec.trainerId)) {
        return { ok: false, error: "sin-sustituto" };
      }
      const item: TrainerAttendance = {
        ...rec,
        taught,
        substituteTrainerId: taught === "cubierta" ? (opts.substituteTrainerId ?? null) : null,
        reason: opts.reason ?? rec.reason,
        notes: opts.notes ?? rec.notes,
      };
      update("trainerAttendance", (items) => items.map((x) => (x.id === attendanceId ? item : x)));
      void syncRow("trainerAttendance", item as unknown as Record<string, unknown>);
      return { ok: true };
    };

    const validateAttendance = (attendanceId: number, approve: boolean, actor: string) => {
      const rec = trainerAttendanceList.find((r) => r.id === attendanceId);
      if (!rec) return;
      const item: TrainerAttendance = {
        ...rec,
        status: approve ? "aprobada" : "rechazada",
        validatedBy: actor,
        validatedAt: new Date().toISOString(),
      };
      update("trainerAttendance", (items) => items.map((x) => (x.id === attendanceId ? item : x)));
      void syncRow("trainerAttendance", item as unknown as Record<string, unknown>);
      logAudit(approve ? "aprobar hora" : "rechazar hora", "trainer_attendance", attendanceId, actor, `${rec.classType} ${rec.date} ${rec.hourStart}`);
    };

    const recordClassAttendance = (
      classId: number,
      trainerId: number,
      entries: { memberId: number | null; guestName: string; attended: boolean; kind: ClassAttendance["kind"] }[],
      actor: string,
      incidents?: string
    ): { ok: boolean; error?: string } => {
      const cls = expandedClasses.find((c) => c.id === classId);
      if (!cls) return { ok: false, error: "sin-clase" };
      const realId = ensureRealClass(classId);
      // Construir el array nuevo en local (el closure `data` no ve los updates
      // anteriores dentro de esta misma llamada).
      const rows = [...classAttendanceList];
      let next = nextId(rows);
      const changed: ClassAttendance[] = [];
      for (const e of entries) {
        if (e.memberId != null) {
          const idx = rows.findIndex((r) => r.classId === realId && r.memberId === e.memberId);
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], attended: e.attended, kind: e.kind };
            changed.push(rows[idx]);
          } else {
            const row: ClassAttendance = {
              id: next++,
              classId: realId,
              memberId: e.memberId,
              guestName: e.guestName || "",
              attended: e.attended,
              kind: e.kind,
              recordedBy: trainerId,
              createdAt: new Date().toISOString(),
            };
            rows.push(row);
            changed.push(row);
          }
        } else {
          // Invitado/prueba (sin memberId): siempre fila nueva.
          const row: ClassAttendance = {
            id: next++,
            classId: realId,
            memberId: null,
            guestName: e.guestName || "",
            attended: e.attended,
            kind: e.kind,
            recordedBy: trainerId,
            createdAt: new Date().toISOString(),
          };
          rows.push(row);
          changed.push(row);
        }
      }
      update("classAttendance", () => rows);
      for (const r of changed) void syncRow("classAttendance", r as unknown as Record<string, unknown>);
      // Marcar el cierre de asistencia en el fichaje del entrenador; si no
      // existe, se crea (si está registrando asistencia es que impartió la clase).
      const existing = trainerAttendanceList.find(
        (r) => r.trainerId === trainerId && r.classId === realId && r.date === cls.date
      );
      if (existing) {
        if (!existing.clientAttendanceClosed) {
          const item = { ...existing, clientAttendanceClosed: true };
          update("trainerAttendance", (items) => items.map((x) => (x.id === existing.id ? item : x)));
          void syncRow("trainerAttendance", item as unknown as Record<string, unknown>);
        }
      } else {
        const rec: TrainerAttendance = {
          id: nextId(trainerAttendanceList),
          trainerId,
          classId: realId,
          date: cls.date,
          hourStart: cls.startTime,
          hourEnd: addMinutesToHHMM(cls.startTime, cls.durationMin),
          classType: cls.type,
          status: "pendiente",
          taught: "impartida",
          substituteTrainerId: null,
          reason: "",
          clientAttendanceClosed: true,
          createdAt: new Date().toISOString(),
          validatedBy: "",
          validatedAt: null,
          notes: incidents ?? "",
        };
        update("trainerAttendance", (items) => [...items, rec]);
        void syncRow("trainerAttendance", rec as unknown as Record<string, unknown>);
      }
      logAudit(
        "cierre asistencia clase",
        "class_attendance",
        realId,
        actor,
        `${cls.title} ${cls.date} ${cls.startTime}: ${entries.length} registro(s)${incidents ? ` · Incidencias: ${incidents}` : ""}`
      );
      return { ok: true };
    };

    const correctClassAttendance = (id: number, patch: Partial<ClassAttendance>, actor: string) => {
      const rec = classAttendanceList.find((r) => r.id === id);
      if (!rec) return;
      const item = { ...rec, ...patch };
      update("classAttendance", (items) => items.map((x) => (x.id === id ? item : x)));
      void syncRow("classAttendance", item as unknown as Record<string, unknown>);
      logAudit("corrección asistencia", "class_attendance", id, actor, `Clase ${rec.classId}`);
    };

    const correctTrainerAttendance = (id: number, patch: Partial<TrainerAttendance>, actor: string): boolean => {
      const rec = trainerAttendanceList.find((r) => r.id === id);
      if (!rec) return false;
      // No se corrige una semana con la nómina cerrada.
      const weekStart = mondayOfWeekISO(rec.date);
      if (payrollsList.some((p) => p.trainerId === rec.trainerId && p.weekStart === weekStart && p.closed)) {
        return false;
      }
      const item = { ...rec, ...patch };
      update("trainerAttendance", (items) => items.map((x) => (x.id === id ? item : x)));
      void syncRow("trainerAttendance", item as unknown as Record<string, unknown>);
      logAudit("corrección asistencia entrenador", "trainer_attendance", id, actor, `${rec.classType} ${rec.date} ${rec.hourStart}`);
      return true;
    };

    const generatePayroll = (weekStart: string, actor: string) => {
      const rows = [...payrollsList];
      let next = nextId(rows);
      let touched = 0;
      for (const trainer of trainersList.filter((t) => t.active)) {
        const calc = computePayrollForWeek(
          {
            trainers: trainersList,
            trainerPayHistory: payHistoryList,
            trainerAttendance: trainerAttendanceList,
            classAttendance: classAttendanceList,
            classes: data.classes,
          },
          weekStart,
          trainer.id
        );
        const idx = rows.findIndex((p) => p.weekStart === weekStart && p.trainerId === trainer.id);
        if (idx >= 0) {
          // Nómina cerrada/pagada: no se recalcula.
          if (rows[idx].closed) continue;
          rows[idx] = {
            ...rows[idx],
            payMode: calc.payMode,
            hourlyRateCents: calc.hourlyRateCents,
            weeklyFixedCents: calc.weeklyFixedCents,
            hoursApproved: calc.hoursApproved,
            classesTaught: calc.classesTaught,
            attendeesTotal: calc.attendeesTotal,
            amountCents: calc.amountCents,
          };
          void syncRow("payrolls", rows[idx] as unknown as Record<string, unknown>);
          touched++;
        } else {
          const row: Payroll = {
            id: next++,
            weekStart,
            trainerId: trainer.id,
            payMode: calc.payMode,
            hourlyRateCents: calc.hourlyRateCents,
            weeklyFixedCents: calc.weeklyFixedCents,
            hoursApproved: calc.hoursApproved,
            classesTaught: calc.classesTaught,
            attendeesTotal: calc.attendeesTotal,
            amountCents: calc.amountCents,
            paidAmountCents: 0,
            paidDate: null,
            status: "pendiente",
            closed: false,
          };
          rows.push(row);
          void syncRow("payrolls", row as unknown as Record<string, unknown>);
          touched++;
        }
      }
      update("payrolls", () => rows);
      logAudit("generar nómina semana", "payrolls", null, actor, `Semana ${weekStart}: ${touched} nómina(s)`);
    };

    const markPayrollPaid = (payrollId: number, actor: string, paidAmountCents?: number) => {
      const rec = payrollsList.find((p) => p.id === payrollId);
      if (!rec) return;
      const item: Payroll = {
        ...rec,
        status: "pagada",
        paidDate: todayISO(),
        paidAmountCents: paidAmountCents ?? rec.amountCents,
        closed: true,
      };
      update("payrolls", (items) => items.map((x) => (x.id === payrollId ? item : x)));
      void syncRow("payrolls", item as unknown as Record<string, unknown>);
      logAudit("pago nómina", "payrolls", payrollId, actor, `Semana ${rec.weekStart}, entrenador ${rec.trainerId}`);
    };

    const deleteTrainer = (id: number, actor: string) => {
      const trainer = trainersList.find((t) => t.id === id);
      if (!trainer || !trainer.active) return;
      const item = { ...trainer, active: false };
      update("trainers", (items) => items.map((x) => (x.id === id ? item : x)));
      void syncRow("trainers", item as unknown as Record<string, unknown>);
      logAudit("baja entrenador", "trainers", id, actor, trainer.name);
    };

    return {
      data: { ...data, classes: expandedClasses, classRules: rules, classRuleSkips: ruleSkips },
      loading,
      mode,
      syncStatus: { mode, loadErrors, usingSeed },
      currentUser,
      login,
      logout,
      setupAdmin,
      createUser,
      updateUser,
      deleteUser,
      saveMember,
      deleteMember,
      saveClass,
      deleteClass,
      saveClassRule,
      deleteClassRule,
      skipClassDay,
      restoreClassDay,
      setClassCoach,
      setRuleCoach,
      saveSetting,
      bookMember,
      cancelBooking,
      setAttendance,
      checkIn,
      savePayment,
      deletePayment,
      markPaid,
      saveExercise,
      deleteExercise,
      saveRoutine,
      deleteRoutine,
      addRoutineDay,
      deleteRoutineDay,
      addRoutineExercise,
      deleteRoutineExercise,
      assignRoutine,
      removeAssignment,
      saveProgress,
      deleteProgress,
      logAudit,
      saveTrainer,
      setTrainerPay,
      trainerForUser,
      ensureRealClass,
      clockIn,
      confirmClass,
      validateAttendance,
      recordClassAttendance,
      correctClassAttendance,
      correctTrainerAttendance,
      generatePayroll,
      markPayrollPaid,
      deleteTrainer,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, loading, currentUser]);

  return <GymContext.Provider value={value}>{children}</GymContext.Provider>;
}
