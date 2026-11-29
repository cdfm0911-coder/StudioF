"use client";

import { useMemo, useState } from "react";
import { RequireAuth } from "@/components/Login";
import { useGym } from "@/lib/store";
import { ClassAttendance, Trainer, TrainerAttendance } from "@/lib/types";
import { addDaysISO, computePayrollForWeek, mondayOfWeekISO, weekDates, weekLabel } from "@/lib/payroll";
import { formatDateEs, formatMXN, todayISO } from "@/lib/utils";

const PAY_MODE_LABEL: Record<string, string> = {
  "": "Sin asignar",
  hourly: "Por hora",
  weekly: "Semanal fijo",
};

const STATUS_LABEL: Record<string, string> = {
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
};

const KIND_LABEL: Record<ClassAttendance["kind"], string> = {
  reserva: "Reserva",
  sin_reserva: "Sin reserva",
  invitado: "Invitado",
  prueba: "Prueba",
};

function fmtHours(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function rateText(
  payMode: string,
  hourlyRateCents: number | null,
  weeklyFixedCents: number | null
): string {
  if (payMode === "hourly") return hourlyRateCents != null ? `${formatMXN(hourlyRateCents)} / hora` : "Sin tarifa";
  if (payMode === "weekly")
    return weeklyFixedCents != null ? `${formatMXN(weeklyFixedCents)} / semana` : "Sin tarifa";
  return "Sin asignar";
}

function fmtDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

interface PayrollRow {
  trainer: Trainer;
  payMode: string;
  hourlyRateCents: number | null;
  weeklyFixedCents: number | null;
  assigned: number;
  taught: number;
  hoursRegistered: number;
  hoursApproved: number;
  hoursPending: number;
  attendees: number;
  amountCents: number;
  status: "pagada" | "pendiente" | "sin generar";
  payrollId: number | null;
  closed: boolean;
}

function payrollStatusLabel(r: PayrollRow): string {
  if (r.status === "pagada") return "Pagada";
  if (r.closed) return "Cerrada";
  if (r.status === "sin generar") return "Sin generar";
  return "Pendiente";
}

function PayrollTable({
  rows,
  onMarkPaid,
}: {
  rows: PayrollRow[];
  onMarkPaid: (payrollId: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-zinc-400">
            <th className="py-2 pr-3 font-medium">Entrenador</th>
            <th className="py-2 pr-3 font-medium">Modalidad</th>
            <th className="py-2 pr-3 font-medium">Clases asignadas</th>
            <th className="py-2 pr-3 font-medium">Impartidas</th>
            <th className="py-2 pr-3 font-medium">Horas reg. / aprob. / pend.</th>
            <th className="py-2 pr-3 font-medium">Asistentes</th>
            <th className="py-2 pr-3 font-medium">Tarifa</th>
            <th className="py-2 pr-3 font-medium">Total a pagar</th>
            <th className="py-2 pr-3 font-medium">Estado</th>
            <th className="py-2 font-medium"></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.trainer.id} className="border-b border-zinc-800/60">
              <td className="py-2 pr-3 font-medium">{r.trainer.name}</td>
              <td className="py-2 pr-3">{PAY_MODE_LABEL[r.payMode] ?? "Sin asignar"}</td>
              <td className="py-2 pr-3">{r.assigned}</td>
              <td className="py-2 pr-3">{r.taught}</td>
              <td className="py-2 pr-3">
                {fmtHours(r.hoursRegistered)} / {fmtHours(r.hoursApproved)} / {fmtHours(r.hoursPending)}
              </td>
              <td className="py-2 pr-3">{r.attendees}</td>
              <td className="py-2 pr-3">{rateText(r.payMode, r.hourlyRateCents, r.weeklyFixedCents)}</td>
              <td className="py-2 pr-3">{formatMXN(r.amountCents)}</td>
              <td className="py-2 pr-3">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    r.status === "pagada"
                      ? "bg-green-900/50 text-green-400"
                      : r.status === "sin generar"
                        ? "bg-zinc-700 text-zinc-300"
                        : "bg-amber-900/50 text-amber-300"
                  }`}
                >
                  {payrollStatusLabel(r)}
                </span>
              </td>
              <td className="py-2 text-right">
                {r.payrollId ? (
                  <button
                    onClick={() => onMarkPaid(r.payrollId as number)}
                    disabled={r.closed || r.status === "pagada"}
                    className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs text-zinc-900 disabled:opacity-40"
                  >
                    Marcar pagada
                  </button>
                ) : (
                  <span className="text-xs text-zinc-400">Genera la nómina</span>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={10} className="py-3 text-zinc-400">
                No hay entrenadores activos esta semana.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function taughtLabel(r: TrainerAttendance, trainerById: Map<number, Trainer>): string {
  if (r.taught === null) return "Sin confirmar";
  if (r.taught === "cubierta") {
    const sub = r.substituteTrainerId ? trainerById.get(r.substituteTrainerId)?.name : null;
    return `Cubierta${sub ? ` por ${sub}` : ""}${r.reason ? ` — ${r.reason}` : ""}`;
  }
  if (r.taught === "no_impartida") return `No impartida${r.reason ? ` — ${r.reason}` : ""}`;
  return "Impartida";
}

function TrainerCorrectionRow({
  row,
  classTitle,
  trainerName,
  trainerById,
  onSave,
}: {
  row: TrainerAttendance;
  classTitle: string;
  trainerName: string;
  trainerById: Map<number, Trainer>;
  onSave: (id: number, taught: TrainerAttendance["taught"]) => boolean;
}) {
  const [taught, setTaught] = useState<string>(row.taught ?? "");
  const [msg, setMsg] = useState("");
  const [msgOk, setMsgOk] = useState(true);
  return (
    <li className="flex flex-col gap-2 border-b border-zinc-800/60 py-2 text-sm sm:flex-row sm:items-center">
      <span className="sm:w-40">
        {trainerName} · {formatDateEs(row.date)} {row.hourStart}
      </span>
      <span className="text-zinc-400 sm:flex-1">
        {classTitle} · {row.taught ? taughtLabel(row, trainerById) : "Sin confirmar"} ·{" "}
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            row.status === "aprobada"
              ? "bg-green-900/50 text-green-400"
              : row.status === "rechazada"
                ? "bg-red-900/50 text-red-400"
                : "bg-amber-900/50 text-amber-300"
          }`}
        >
          {STATUS_LABEL[row.status]}
        </span>
      </span>
      <span className="flex items-center gap-2">
        <select
          value={taught}
          onChange={(e) => {
            setTaught(e.target.value);
            setMsg("");
          }}
          className="rounded-lg border border-zinc-700 px-2 py-1.5 text-sm"
          aria-label="Corregir clase impartida"
        >
          <option value="">Sin confirmar</option>
          <option value="impartida">Impartida</option>
          <option value="no_impartida">No impartida</option>
          <option value="cubierta">Cubierta</option>
        </select>
        <button
          onClick={() => {
            const ok = onSave(row.id, taught ? (taught as TrainerAttendance["taught"]) : null);
            setMsgOk(ok);
            setMsg(
              ok
                ? "Corrección guardada."
                : "La nómina de esa semana está cerrada; la corrección quedó registrada en auditoría."
            );
          }}
          className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs text-zinc-900"
        >
          Guardar
        </button>
      </span>
      {msg && <span className={`text-xs ${msgOk ? "text-green-400" : "text-amber-300"}`}>{msg}</span>}
    </li>
  );
}

export default function NominaPage() {
  const {
    data,
    currentUser,
    generatePayroll,
    markPayrollPaid,
    validateAttendance,
    correctClassAttendance,
    correctTrainerAttendance,
    logAudit,
  } = useGym();
  const actor = currentUser?.name ?? "Administrador";

  const [weekStart, setWeekStart] = useState(() => mondayOfWeekISO(todayISO()));
  const [filterTrainer, setFilterTrainer] = useState(0);
  const [filterType, setFilterType] = useState("Todos");

  const today = todayISO();
  const weekEnd = addDaysISO(weekStart, 6);
  const dates = weekDates(weekStart);
  const inWeek = (d: string) => d >= weekStart && d <= weekEnd;

  const classById = useMemo(() => new Map(data.classes.map((c) => [c.id, c])), [data.classes]);
  const trainerById = useMemo(() => new Map(data.trainers.map((t) => [t.id, t])), [data.trainers]);
  const memberById = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members]);
  const classTypes = useMemo(
    () => [...new Set(data.classes.map((c) => c.type))].sort(),
    [data.classes]
  );

  const hoursOf = (rows: TrainerAttendance[]): number =>
    rows.reduce((s, r) => s + (classById.get(r.classId)?.durationMin ?? 60) / 60, 0);

  // ---------- Sección 1: Hoy ----------
  const attToday = data.trainerAttendance.filter((r) => r.date === today);
  const presentToday = new Set(attToday.map((r) => r.trainerId)).size;
  const classesToday = data.classes.filter((c) => c.date === today);
  const trainersWithClassToday = data.trainers.filter(
    (t) => t.active && classesToday.some((c) => sameName(c.coach, t.name))
  );
  const absentToday = trainersWithClassToday.filter((t) => !attToday.some((r) => r.trainerId === t.id)).length;
  const pendingConfirmToday = attToday.filter((r) => r.taught === null).length;

  // ---------- Sección 2: Asistencia de clientes ----------
  const classDateOf = (r: ClassAttendance): string | null => classById.get(r.classId)?.date ?? null;
  const weekClassAttendance = data.classAttendance.filter((r) => {
    const d = classDateOf(r);
    return d !== null && inWeek(d);
  });
  const attendedToday = data.classAttendance.filter(
    (r) => r.attended && classDateOf(r) === today
  ).length;
  const attendedWeek = weekClassAttendance.filter((r) => r.attended).length;
  const distinctWeekClasses = new Set(weekClassAttendance.map((r) => r.classId)).size;
  const avgPerClass = distinctWeekClasses > 0 ? attendedWeek / distinctWeekClasses : 0;
  const noShowsWeek = weekClassAttendance.filter((r) => r.kind === "reserva" && !r.attended);
  const weekHours = [...new Set(data.classes.filter((c) => inWeek(c.date)).map((c) => c.startTime))].sort();
  const occupancyByHour = weekHours.map((hour) => {
    const hourClasses = data.classes.filter((c) => inWeek(c.date) && c.startTime === hour);
    const hourIds = new Set(hourClasses.map((c) => c.id));
    const attended = weekClassAttendance.filter((r) => r.attended && hourIds.has(r.classId)).length;
    const capacity = hourClasses.reduce((s, c) => s + c.capacity, 0);
    return { hour, attended, capacity };
  });

  // ---------- Sección 3: Nómina semanal ----------
  const payrollsWeek = data.payrolls.filter((p) => p.weekStart === weekStart);
  const totalWeek = payrollsWeek.reduce((s, p) => s + p.amountCents, 0);
  const pendingPayrolls = payrollsWeek.filter((p) => p.status === "pendiente").length;
  const paidPayrolls = payrollsWeek.filter((p) => p.status === "pagada").length;
  const attWeek = data.trainerAttendance.filter((r) => inWeek(r.date));
  const hoursPendingApproval = hoursOf(attWeek.filter((r) => r.status === "pendiente"));

  const payrollRows = useMemo(() => {
    const rows: PayrollRow[] = [];
    const trainers = data.trainers.filter(
      (t) => t.active || data.payrolls.some((p) => p.trainerId === t.id && p.weekStart === weekStart)
    );
    for (const trainer of trainers) {
      const att = data.trainerAttendance.filter((r) => r.trainerId === trainer.id && inWeek(r.date));
      const assigned = data.classes.filter(
        (c) => inWeek(c.date) && sameName(c.coach, trainer.name)
      ).length;
      const taught = att.filter((r) => r.taught === "impartida").length;
      const hoursRegistered = hoursOf(att);
      const hoursApproved = hoursOf(att.filter((r) => r.status === "aprobada"));
      const hoursPending = hoursOf(att.filter((r) => r.status === "pendiente"));
      const existing = data.payrolls.find((p) => p.trainerId === trainer.id && p.weekStart === weekStart);
      if (existing) {
        rows.push({
          trainer,
          payMode: existing.payMode,
          hourlyRateCents: existing.hourlyRateCents,
          weeklyFixedCents: existing.weeklyFixedCents,
          assigned,
          taught,
          hoursRegistered,
          hoursApproved,
          hoursPending,
          attendees: existing.attendeesTotal,
          amountCents: existing.amountCents,
          status: existing.status,
          payrollId: existing.id,
          closed: existing.closed,
        });
      } else {
        const calc = computePayrollForWeek(
          {
            trainers: data.trainers,
            trainerPayHistory: data.trainerPayHistory,
            trainerAttendance: data.trainerAttendance,
            classAttendance: data.classAttendance,
            classes: data.classes,
          },
          weekStart,
          trainer.id
        );
        rows.push({
          trainer,
          payMode: calc.payMode,
          hourlyRateCents: calc.hourlyRateCents,
          weeklyFixedCents: calc.weeklyFixedCents,
          assigned,
          taught,
          hoursRegistered,
          hoursApproved,
          hoursPending,
          attendees: calc.attendeesTotal,
          amountCents: calc.amountCents,
          status: "sin generar",
          payrollId: null,
          closed: false,
        });
      }
    }
    return rows.sort((a, b) => a.trainer.name.localeCompare(b.trainer.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, weekStart]);

  const filteredPayrollRows =
    filterTrainer === 0 ? payrollRows : payrollRows.filter((r) => r.trainer.id === filterTrainer);

  // ---------- Sección 4: Cola de validación ----------
  const queue = data.trainerAttendance
    .filter(
      (r) =>
        r.status === "pendiente" &&
        inWeek(r.date) &&
        (filterTrainer === 0 || r.trainerId === filterTrainer) &&
        (filterType === "Todos" || r.classType === filterType)
    )
    .sort((a, b) => (a.date + a.hourStart).localeCompare(b.date + b.hourStart));

  // ---------- Sección 6: Estadísticas ----------
  const perClassMap = new Map<number, ClassAttendance[]>();
  for (const r of weekClassAttendance) {
    const list = perClassMap.get(r.classId) ?? [];
    list.push(r);
    perClassMap.set(r.classId, list);
  }
  const perClass = [...perClassMap.entries()]
    .map(([classId, rows]) => {
      const cls = classById.get(classId);
      const attended = rows.filter((r) => r.attended).length;
      return {
        classId,
        date: cls?.date ?? "",
        startTime: cls?.startTime ?? "",
        title: cls?.title ?? `Clase ${classId}`,
        coach: cls?.coach ?? "—",
        capacity: cls?.capacity ?? 0,
        attended,
        occupancy: cls && cls.capacity > 0 ? Math.round((attended / cls.capacity) * 100) : 0,
      };
    })
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const perTrainerAttendees = new Map<number, number>();
  for (const r of weekClassAttendance) {
    if (!r.attended || r.recordedBy == null) continue;
    perTrainerAttendees.set(r.recordedBy, (perTrainerAttendees.get(r.recordedBy) ?? 0) + 1);
  }
  const dailyCounts = dates.map((d) => ({
    date: d,
    count: weekClassAttendance.filter((r) => r.attended && classDateOf(r) === d).length,
  }));
  const noBooking = weekClassAttendance.filter((r) => r.kind === "sin_reserva" && r.attended);
  const guests = weekClassAttendance.filter((r) => (r.kind === "invitado" || r.kind === "prueba") && r.attended);
  const maxClass = perClass.length > 0 ? perClass.reduce((m, c) => (c.attended > m.attended ? c : m)) : null;
  const minClass = perClass.length > 0 ? perClass.reduce((m, c) => (c.attended < m.attended ? c : m)) : null;

  const correctionRows = weekClassAttendance
    .filter(
      (r) =>
        (filterTrainer === 0 || r.recordedBy === filterTrainer) &&
        (filterType === "Todos" || classById.get(r.classId)?.type === filterType)
    )
    .sort((a, b) => {
      const ca = classById.get(a.classId);
      const cb = classById.get(b.classId);
      return ((ca?.date ?? "") + (ca?.startTime ?? "")).localeCompare((cb?.date ?? "") + (cb?.startTime ?? ""));
    });
  const trainerCorrectionRows = attWeek
    .filter(
      (r) =>
        (filterTrainer === 0 || r.trainerId === filterTrainer) &&
        (filterType === "Todos" || r.classType === filterType)
    )
    .sort((a, b) => (a.date + a.hourStart).localeCompare(b.date + b.hourStart));

  const handleCorrectTrainer = (id: number, taught: TrainerAttendance["taught"]): boolean => {
    const ok = correctTrainerAttendance(id, { taught }, actor);
    if (!ok) {
      // La función no aplica la corrección con la nómina cerrada: la
      // tentativa queda registrada en auditoría para que Carlos la vea.
      logAudit(
        "corrección bloqueada por nómina cerrada",
        "trainer_attendance",
        id,
        actor,
        "La nómina de esa semana está cerrada; la corrección no se aplicó"
      );
    }
    return ok;
  };

  const exportCSV = () => {
    const header = [
      "Nombre",
      "Modalidad",
      "Clases asignadas",
      "Clases impartidas",
      "Horas registradas",
      "Horas aprobadas",
      "Horas pendientes",
      "Asistentes atendidos",
      "Tarifa",
      "Total a pagar",
      "Estado",
    ];
    const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
    const lines = filteredPayrollRows.map((r) =>
      [
        r.trainer.name,
        PAY_MODE_LABEL[r.payMode] ?? "Sin asignar",
        r.assigned,
        r.taught,
        fmtHours(r.hoursRegistered),
        fmtHours(r.hoursApproved),
        fmtHours(r.hoursPending),
        r.attendees,
        rateText(r.payMode, r.hourlyRateCents, r.weeklyFixedCents),
        formatMXN(r.amountCents),
        payrollStatusLabel(r),
      ]
        .map(esc)
        .join(",")
    );
    const csv = [header.map(esc).join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nomina-${weekStart}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statCard = (label: string, value: string | number) => (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <p className="text-xs text-zinc-400">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
    </div>
  );

  return (
    <RequireAuth roles={["administrador"]}>
      <main className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
        <h1 className="text-2xl font-bold">Nómina</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Asistencia de entrenadores y clientes, validación de horas y pago semanal.
        </p>

        <div className="mt-5 flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-4 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setWeekStart(addDaysISO(weekStart, -7))}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm"
              aria-label="Semana anterior"
            >
              ‹
            </button>
            <span className="min-w-0 text-sm font-medium">{weekLabel(weekStart)}</span>
            <button
              onClick={() => setWeekStart(addDaysISO(weekStart, 7))}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm"
              aria-label="Semana siguiente"
            >
              ›
            </button>
          </div>
          <select
            value={filterTrainer}
            onChange={(e) => setFilterTrainer(Number(e.target.value))}
            className="rounded-lg border border-zinc-700 px-3 py-2"
            aria-label="Filtrar por entrenador"
          >
            <option value={0}>Todos los entrenadores</option>
            {data.trainers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-lg border border-zinc-700 px-3 py-2"
            aria-label="Filtrar por tipo de clase"
          >
            <option value="Todos">Todos los tipos</option>
            {classTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <button
            onClick={() => setWeekStart(mondayOfWeekISO(today))}
            className="rounded-lg border border-zinc-700 px-3 py-2 text-sm"
          >
            Esta semana
          </button>
        </div>

        <section className="mt-6">
          <h2 className="text-lg font-semibold">Hoy</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {statCard("Entrenadores activos", data.trainers.filter((t) => t.active).length)}
            {statCard("Presentes hoy", presentToday)}
            {statCard("Ausentes hoy", absentToday)}
            {statCard("Pendientes de confirmar", pendingConfirmToday)}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {statCard("Clases programadas hoy", classesToday.length)}
            {statCard("Impartidas hoy", attToday.filter((r) => r.taught === "impartida").length)}
            {statCard("No impartidas hoy", attToday.filter((r) => r.taught === "no_impartida").length)}
            {statCard("Pendientes de validación", attToday.filter((r) => r.status === "pendiente").length)}
            {statCard("Aprobadas hoy", attToday.filter((r) => r.status === "aprobada").length)}
            {statCard("Rechazadas hoy", attToday.filter((r) => r.status === "rechazada").length)}
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-semibold">Asistencia de clientes</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {statCard("Asistentes de hoy", attendedToday)}
            {statCard("Asistentes de la semana", attendedWeek)}
            {statCard("Promedio por clase (semana)", avgPerClass.toFixed(1))}
            {statCard("Reservaron y no asistieron", noShowsWeek.length)}
          </div>
          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="font-semibold">Ocupación por horario (semana)</h3>
            {occupancyByHour.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Sin clases esta semana.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {occupancyByHour.map((o) => (
                  <li key={o.hour} className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                    <span className="font-medium">{o.hour}</span>
                    <span>
                      {o.attended} / {o.capacity} asistentes
                    </span>
                    <span className="text-zinc-400">
                      {o.capacity > 0 ? `${Math.round((o.attended / o.capacity) * 100)}% de ocupación` : "Sin capacidad registrada"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-semibold">Nómina semanal</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {statCard("Total de la semana", formatMXN(totalWeek))}
            {statCard("Nóminas pendientes", pendingPayrolls)}
            {statCard("Nóminas pagadas", paidPayrolls)}
            {statCard("Horas pendientes de aprobación", fmtHours(hoursPendingApproval))}
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => generatePayroll(weekStart, actor)}
              className="w-full rounded-lg bg-zinc-100 px-4 py-2 text-sm text-zinc-900 sm:w-auto"
            >
              Generar nómina de la semana
            </button>
          </div>
          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <PayrollTable rows={filteredPayrollRows} onMarkPaid={(id) => markPayrollPaid(id, actor)} />
            <p className="mt-2 text-xs text-zinc-400">
              Las filas marcadas “Sin generar” son una vista previa calculada con las horas aprobadas; se guardan
              al generar la nómina. Las nóminas cerradas o pagadas ya no se recalculan.
            </p>
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-semibold">Cola de validación</h2>
          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            {queue.length === 0 ? (
              <p className="text-sm text-zinc-400">No hay horas pendientes de validación.</p>
            ) : (
              <ul className="space-y-3">
                {queue.map((r) => {
                  const trainer = trainerById.get(r.trainerId);
                  const cls = classById.get(r.classId);
                  return (
                    <li key={r.id} className="border-b border-zinc-800/60 pb-3 text-sm last:border-0 last:pb-0">
                      <p className="font-medium">
                        {trainer?.name ?? "Entrenador"} · {formatDateEs(r.date)} {r.hourStart}
                        {cls ? ` · ${cls.title}` : ""}
                      </p>
                      <p className="mt-1 text-zinc-400">
                        {taughtLabel(r, trainerById)} · Tipo {r.classType} · Entrada {fmtDateTime(r.createdAt)}
                      </p>
                      {r.notes && <p className="mt-1 text-zinc-400">Notas: {r.notes}</p>}
                      <div className="mt-2 flex gap-2">
                        <button
                          onClick={() => validateAttendance(r.id, true, actor)}
                          className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs text-zinc-900"
                        >
                          Aprobar
                        </button>
                        <button
                          onClick={() => validateAttendance(r.id, false, actor)}
                          className="rounded-lg border border-red-800 px-3 py-1.5 text-xs text-red-400"
                        >
                          Rechazar
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-semibold">Reporte semanal</h2>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              onClick={exportCSV}
              className="w-full rounded-lg bg-zinc-100 px-4 py-2 text-sm text-zinc-900 sm:w-auto"
            >
              Exportar CSV
            </button>
            <button
              onClick={() => window.print()}
              className="w-full rounded-lg border border-zinc-700 px-4 py-2 text-sm sm:w-auto"
            >
              Imprimir reporte
            </button>
          </div>
          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="mb-2 text-sm text-zinc-400">{weekLabel(weekStart)}</p>
            <PayrollTable rows={filteredPayrollRows} onMarkPaid={(id) => markPayrollPaid(id, actor)} />
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-semibold">Estadísticas de asistencia</h2>

          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="font-semibold">Por clase (semana)</h3>
            {perClass.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Sin asistencia registrada esta semana.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400">
                      <th className="py-2 pr-3 font-medium">Fecha</th>
                      <th className="py-2 pr-3 font-medium">Clase</th>
                      <th className="py-2 pr-3 font-medium">Entrenador</th>
                      <th className="py-2 pr-3 font-medium">Capacidad</th>
                      <th className="py-2 pr-3 font-medium">Asistentes</th>
                      <th className="py-2 font-medium">Ocupación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {perClass.map((c) => (
                      <tr key={c.classId} className="border-b border-zinc-800/60">
                        <td className="py-2 pr-3">
                          {formatDateEs(c.date)} {c.startTime}
                        </td>
                        <td className="py-2 pr-3">{c.title}</td>
                        <td className="py-2 pr-3">{c.coach}</td>
                        <td className="py-2 pr-3">{c.capacity}</td>
                        <td className="py-2 pr-3">{c.attended}</td>
                        <td className="py-2">{c.occupancy}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h3 className="font-semibold">Por entrenador (asistentes atendidos, semana)</h3>
              {perTrainerAttendees.size === 0 ? (
                <p className="mt-2 text-sm text-zinc-400">Sin registros esta semana.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {[...perTrainerAttendees.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .map(([trainerId, count]) => (
                      <li key={trainerId}>
                        {trainerById.get(trainerId)?.name ?? "Sin entrenador"}: {count} asistentes
                      </li>
                    ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h3 className="font-semibold">Diaria y semanal</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {dailyCounts.map((d) => (
                  <li key={d.date}>
                    {formatDateEs(d.date)}: {d.count} asistentes
                  </li>
                ))}
                <li className="font-medium">Total de la semana: {attendedWeek} asistentes</li>
                <li>Promedio por clase: {avgPerClass.toFixed(1)} asistentes</li>
                {maxClass && (
                  <li>
                    Mayor asistencia: {maxClass.title} ({formatDateEs(maxClass.date)} {maxClass.startTime}) con{" "}
                    {maxClass.attended}
                  </li>
                )}
                {minClass && (
                  <li>
                    Menor asistencia: {minClass.title} ({formatDateEs(minClass.date)} {minClass.startTime}) con{" "}
                    {minClass.attended}
                  </li>
                )}
              </ul>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h3 className="font-semibold">Reservaron y no asistieron</h3>
              {noShowsWeek.length === 0 ? (
                <p className="mt-2 text-sm text-zinc-400">Nadie faltó con reserva esta semana.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {noShowsWeek.map((r) => (
                    <li key={r.id}>
                      {r.memberId ? memberById.get(r.memberId)?.name ?? `Cliente ${r.memberId}` : "Sin nombre"} ·{" "}
                      {classById.get(r.classId)?.title ?? ""} {formatDateEs(classDateOf(r) ?? "")}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h3 className="font-semibold">Asistieron sin reserva</h3>
              {noBooking.length === 0 ? (
                <p className="mt-2 text-sm text-zinc-400">Nadie asistió sin reserva esta semana.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {noBooking.map((r) => (
                    <li key={r.id}>
                      {r.memberId ? memberById.get(r.memberId)?.name ?? `Cliente ${r.memberId}` : "Sin nombre"} ·{" "}
                      {classById.get(r.classId)?.title ?? ""} {formatDateEs(classDateOf(r) ?? "")}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h3 className="font-semibold">Invitados y pruebas</h3>
              {guests.length === 0 ? (
                <p className="mt-2 text-sm text-zinc-400">Sin invitados ni pruebas esta semana.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {guests.map((r) => (
                    <li key={r.id}>
                      {r.guestName || memberById.get(r.memberId ?? -1)?.name || "Sin nombre"} (
                      {KIND_LABEL[r.kind]}) · {classById.get(r.classId)?.title ?? ""}{" "}
                      {formatDateEs(classDateOf(r) ?? "")}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="font-semibold">Corregir asistencia de clientes (semana)</h3>
            <p className="mt-1 text-xs text-zinc-400">
              “Quitar” marca el registro como ausente; no hay borrado físico y cada corrección queda registrada
              en auditoría.
            </p>
            {correctionRows.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Sin registros de asistencia esta semana.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {correctionRows.map((r) => {
                  const cls = classById.get(r.classId);
                  const who = r.memberId
                    ? memberById.get(r.memberId)?.name ?? `Cliente ${r.memberId}`
                    : r.guestName || "Invitado";
                  return (
                    <li
                      key={r.id}
                      className="flex flex-col gap-2 border-b border-zinc-800/60 pb-2 text-sm last:border-0 sm:flex-row sm:items-center"
                    >
                      <span className="sm:flex-1">
                        {who} · {cls?.title ?? ""} {cls ? formatDateEs(cls.date) : ""} {cls?.startTime ?? ""} ·{" "}
                        {KIND_LABEL[r.kind]} ·{" "}
                        <span className={r.attended ? "text-green-400" : "text-amber-300"}>
                          {r.attended ? "Presente" : "Ausente"}
                        </span>
                      </span>
                      <span className="flex gap-2">
                        <button
                          onClick={() => correctClassAttendance(r.id, { attended: true }, actor)}
                          className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs text-zinc-900"
                        >
                          Presente
                        </button>
                        <button
                          onClick={() => correctClassAttendance(r.id, { attended: false }, actor)}
                          className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs"
                        >
                          Ausente
                        </button>
                        <button
                          onClick={() => correctClassAttendance(r.id, { attended: false }, actor)}
                          className="rounded-lg border border-red-800 px-3 py-1.5 text-xs text-red-400"
                        >
                          Quitar
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="font-semibold">Corregir horas de entrenador (semana)</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Cambia si la clase se impartió, no se impartió o fue cubierta. Si la nómina de esa semana ya está
              cerrada, la corrección no se aplica.
            </p>
            {trainerCorrectionRows.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Sin fichajes de entrenador esta semana.</p>
            ) : (
              <ul className="mt-2">
                {trainerCorrectionRows.map((r) => (
                  <TrainerCorrectionRow
                    key={r.id}
                    row={r}
                    classTitle={classById.get(r.classId)?.title ?? r.classType}
                    trainerName={trainerById.get(r.trainerId)?.name ?? "Entrenador"}
                    trainerById={trainerById}
                    onSave={handleCorrectTrainer}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
    </RequireAuth>
  );
}
