export type Role = "administrador" | "entrenador" | "cliente";

export interface Member {
  id: number;
  name: string;
  phone: string;
  email: string;
  plan: string;
  goal: string;
  startDate: string;
  status: "activo" | "inactivo";
  notes: string;
  // Datos de cobro (solo los ve el administrador).
  monthlyFeeCents?: number;
  paymentDay?: number | null;
  modality?: string;
  /** Tipo de membresía: HYROX, Spinning o HYROX + Spinning (vacío = sin asignar). */
  membershipType?: "HYROX" | "Spinning" | "HYROX + Spinning" | "";
}

export interface GymClass {
  id: number;
  title: string;
  type: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationMin: number;
  coach: string;
  capacity: number;
  notes: string;
  /** Sesión generada por un horario semanal (no es una fila real en la tabla). */
  virtual?: boolean;
  /** Regla semanal que genera esta sesión, si es virtual. */
  ruleId?: number | null;
}

/** Horario semanal: una clase en serie que se repite cada semana. */
export interface ClassRule {
  id: number;
  title: string;
  type: string;
  days: number[]; // 0=domingo … 6=sábado
  startDate: string; // YYYY-MM-DD, primer día de la serie
  startTime: string; // HH:MM
  durationMin: number;
  coach: string;
  capacity: number;
  notes: string;
  active: boolean;
}

/** Un día cancelado de una serie (no se genera esa sesión). */
export interface ClassRuleSkip {
  id: number;
  ruleId: number;
  date: string; // YYYY-MM-DD
}

export interface Booking {
  id: number;
  classId: number;
  memberId: number;
  attended: boolean | null;
}

export interface Payment {
  id: number;
  memberId: number;
  concept: string;
  amountCents: number;
  dueDate: string; // YYYY-MM-DD
  paidDate: string | null;
  method: string;
}

export interface Exercise {
  id: number;
  name: string;
  category: string;
  muscleGroup: string;
  equipment: string;
  description: string;
}

export interface RoutineExercise {
  id: number;
  routineDayId: number;
  exerciseId: number | null;
  exerciseName: string;
  sets: number;
  reps: string;
  weight: string;
  rest: string;
  notes: string;
}

export interface RoutineDay {
  id: number;
  routineId: number;
  title: string;
  exercises: RoutineExercise[];
}

export interface Routine {
  id: number;
  name: string;
  goal: string;
  level: string;
  description: string;
  days: RoutineDay[];
}

export interface Assignment {
  id: number;
  memberId: number;
  routineId: number;
  startDate: string;
  active: boolean;
}

export interface ProgressEntry {
  id: number;
  memberId: number;
  date: string;
  weight: string;
  bodyFat: string;
  note: string;
}

export interface AppUser {
  id: number;
  name: string;
  username: string;
  role: Role;
  memberId: number | null;
  /** En modo demo se guarda el PIN en claro en localStorage (solo para pruebas).
   *  En Supabase se guarda pin_hash. Cambia los PIN de ejemplo al desplegar. */
  pin: string;
}

/** Ajuste configurable (clave/valor), p. ej. la plantilla de WhatsApp. */
export interface AppSetting {
  id: number;
  key: string;
  value: string;
}

/** Modalidad de pago de un entrenador: por hora, fijo semanal, o sin asignar. */
export type TrainerPayMode = "hourly" | "weekly" | "";

/** Entrenador del gimnasio (vinculado opcionalmente a un usuario de la app). */
export interface Trainer {
  id: number;
  userId: number | null;
  name: string;
  phone: string;
  email: string;
  startDate: string; // YYYY-MM-DD (vacío = sin registrar)
  active: boolean;
  payMode: TrainerPayMode;
  hourlyRateCents: number | null;
  weeklyFixedCents: number | null;
}

/** Historial de tarifas de un entrenador: cada cambio de modalidad/tarifa
 *  deja una fila con su fecha de vigencia. La nómina usa la vigente esa semana. */
export interface TrainerPayHistory {
  id: number;
  trainerId: number;
  payMode: TrainerPayMode;
  hourlyRateCents: number | null;
  weeklyFixedCents: number | null;
  effectiveDate: string; // YYYY-MM-DD
  createdBy: string;
  createdAt?: string;
}

/** Registro de asistencia de un entrenador a una clase (su "fichaje"). */
export interface TrainerAttendance {
  id: number;
  trainerId: number;
  classId: number;
  date: string; // YYYY-MM-DD
  hourStart: string; // HH:MM
  hourEnd: string; // HH:MM
  classType: string;
  status: "pendiente" | "aprobada" | "rechazada";
  taught: "impartida" | "no_impartida" | "cubierta" | null;
  substituteTrainerId: number | null;
  reason: string;
  clientAttendanceClosed: boolean;
  createdAt?: string;
  validatedBy: string;
  validatedAt: string | null;
  notes: string;
}

/** Asistencia de un cliente (o invitado) a una clase, registrada por el entrenador. */
export interface ClassAttendance {
  id: number;
  classId: number;
  memberId: number | null;
  guestName: string;
  attended: boolean;
  kind: "reserva" | "sin_reserva" | "invitado" | "prueba";
  recordedBy: number | null; // trainerId
  createdAt?: string;
}

/** Nómina semanal de un entrenador. */
export interface Payroll {
  id: number;
  weekStart: string; // lunes YYYY-MM-DD
  trainerId: number;
  payMode: TrainerPayMode;
  hourlyRateCents: number | null;
  weeklyFixedCents: number | null;
  hoursApproved: number;
  classesTaught: number;
  attendeesTotal: number;
  amountCents: number;
  paidAmountCents: number;
  paidDate: string | null;
  status: "pendiente" | "pagada";
  closed: boolean;
}

/** Registro de auditoría: quién hizo qué y cuándo. */
export interface AuditLog {
  id: number;
  action: string;
  entity: string;
  entityId: number | null;
  actor: string;
  details: string;
  createdAt?: string;
}

export interface GymData {
  members: Member[];
  classes: GymClass[];
  bookings: Booking[];
  payments: Payment[];
  exercises: Exercise[];
  routines: Routine[];
  assignments: Assignment[];
  progress: ProgressEntry[];
  users: AppUser[];
  classRules: ClassRule[];
  classRuleSkips: ClassRuleSkip[];
  settings: AppSetting[];
  trainers: Trainer[];
  trainerPayHistory: TrainerPayHistory[];
  trainerAttendance: TrainerAttendance[];
  classAttendance: ClassAttendance[];
  payrolls: Payroll[];
  auditLog: AuditLog[];
}
