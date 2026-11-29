// Nómina de entrenadores — funciones puras, sin React.
// Dinero en centavos MXN. Fechas YYYY-MM-DD, horas HH:MM.
// Reglas de pago:
// - Por hora ("hourly"): horas APROBADAS impartidas × tarifa por hora vigente esa semana.
// - Fijo semanal ("weekly"): el importe fijo acordado, NUNCA multiplicado por horas.
// - Sin modalidad (""): 0.
// Solo cuentan las filas de trainerAttendance con status "aprobada" y taught
// "impartida". Una clase "cubierta" la cobra el sustituto con SU propio registro
// (su propio fichaje), no el titular; "no_impartida" y sin confirmar no cobran.

import { formatDateEs } from "./utils";
import {
  ClassAttendance,
  GymClass,
  Trainer,
  TrainerAttendance,
  TrainerPayHistory,
  TrainerPayMode,
} from "./types";

function toISODateLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseISO(iso: string): Date {
  return new Date(iso + "T12:00:00");
}

/** Lunes de la semana (YYYY-MM-DD) a la que pertenece esa fecha. */
export function mondayOfWeekISO(iso: string): string {
  const d = parseISO(iso);
  const diff = (d.getDay() + 6) % 7; // días desde el lunes (0=lunes)
  d.setDate(d.getDate() - diff);
  return toISODateLocal(d);
}

/** Fecha YYYY-MM-DD desplazada n días. */
export function addDaysISO(iso: string, n: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISODateLocal(d);
}

/** Las 7 fechas de la semana (lunes a domingo) a partir de su lunes. */
export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));
}

/** "Semana del 30 nov al 6 dic 2026" (weekStart debe ser un lunes). */
export function weekLabel(weekStart: string): string {
  const start = formatDateEs(weekStart).replace(/ \d{4}$/, ""); // "30 nov"
  const end = formatDateEs(addDaysISO(weekStart, 6)); // "6 dic 2026"
  return `Semana del ${start} al ${end}`;
}

/** Horas que vale una asistencia según la duración de la clase. */
export function hoursForAttendance(classDurationMin: number): number {
  return classDurationMin / 60;
}

export interface TrainerRate {
  payMode: TrainerPayMode;
  hourlyRateCents: number | null;
  weeklyFixedCents: number | null;
}

/**
 * Tarifa vigente en una semana: el registro de trainerPayHistory con
 * effectiveDate <= weekStart más reciente. Si no hay historial, los valores
 * actuales del entrenador.
 */
export function rateForWeek(
  trainer: Trainer,
  history: TrainerPayHistory[],
  weekStart: string
): TrainerRate {
  const vigente = history
    .filter((h) => h.trainerId === trainer.id && h.effectiveDate <= weekStart)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  if (!vigente) {
    return {
      payMode: trainer.payMode,
      hourlyRateCents: trainer.hourlyRateCents,
      weeklyFixedCents: trainer.weeklyFixedCents,
    };
  }
  return {
    payMode: vigente.payMode,
    hourlyRateCents: vigente.hourlyRateCents,
    weeklyFixedCents: vigente.weeklyFixedCents,
  };
}

export interface PayrollComputation {
  payMode: TrainerPayMode;
  hourlyRateCents: number | null;
  weeklyFixedCents: number | null;
  hoursApproved: number;
  classesTaught: number;
  attendeesTotal: number;
  amountCents: number;
}

export interface PayrollInput {
  trainers: Trainer[];
  trainerPayHistory: TrainerPayHistory[];
  trainerAttendance: TrainerAttendance[];
  classAttendance: ClassAttendance[];
  /** Clases para conocer su duración; si una clase no existe, 1 hora por fila. */
  classes?: GymClass[];
}

/**
 * Calcula la nómina de un entrenador para una semana (weekStart = lunes).
 * Solo filas trainerAttendance con status "aprobada", date dentro de la semana
 * y taught "impartida" (las cubiertas las cobra el sustituto con su registro).
 * attendeesTotal = filas classAttendance con attended=true en esas clases.
 */
export function computePayrollForWeek(
  data: PayrollInput,
  weekStart: string,
  trainerId: number
): PayrollComputation {
  const trainer = data.trainers.find((t) => t.id === trainerId);
  const weekEnd = addDaysISO(weekStart, 6);
  const rate = trainer
    ? rateForWeek(trainer, data.trainerPayHistory, weekStart)
    : { payMode: "" as TrainerPayMode, hourlyRateCents: null, weeklyFixedCents: null };

  // Solo aprobadas, en semana, impartidas por este entrenador.
  const approved = data.trainerAttendance.filter(
    (r) =>
      r.trainerId === trainerId &&
      r.status === "aprobada" &&
      r.taught === "impartida" &&
      r.date >= weekStart &&
      r.date <= weekEnd
  );

  let hoursApproved = 0;
  for (const r of approved) {
    const cls = data.classes?.find((c) => c.id === r.classId);
    hoursApproved += hoursForAttendance(cls ? cls.durationMin : 60);
  }
  const classesTaught = approved.length;

  const classIds = new Set(approved.map((r) => r.classId));
  const attendeesTotal = data.classAttendance.filter(
    (c) => c.attended && classIds.has(c.classId)
  ).length;

  let amountCents = 0;
  if (rate.payMode === "hourly") {
    amountCents = Math.round(hoursApproved * (rate.hourlyRateCents ?? 0));
  } else if (rate.payMode === "weekly") {
    amountCents = rate.weeklyFixedCents ?? 0;
  }

  return {
    payMode: rate.payMode,
    hourlyRateCents: rate.hourlyRateCents,
    weeklyFixedCents: rate.weeklyFixedCents,
    hoursApproved,
    classesTaught,
    attendeesTotal,
    amountCents,
  };
}
