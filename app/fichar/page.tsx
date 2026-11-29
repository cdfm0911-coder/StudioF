"use client";

import { useEffect, useMemo, useState } from "react";
import { RequireAuth } from "@/components/Login";
import { useGym } from "@/lib/store";
import { GymClass, Trainer, TrainerAttendance } from "@/lib/types";
import { isWithinGym } from "@/lib/geo";
import { mondayOfWeekISO, weekDates } from "@/lib/payroll";
import { formatDateEs, todayISO } from "@/lib/utils";

const norm = (s: string) => s.trim().toLowerCase();
const LINK_MSG =
  "No tienes un perfil de entrenador vinculado. Pídele a Carlos que te vincule en Entrenadores.";

type Taught = "impartida" | "no_impartida" | "cubierta";

const REASONS = ["Emergencia", "Enfermedad", "Otro"];

function statusBadge(status: TrainerAttendance["status"]) {
  if (status === "aprobada")
    return (
      <span className="rounded-full bg-green-900/50 px-2 py-0.5 text-xs font-semibold text-green-300">
        Aprobada
      </span>
    );
  if (status === "rechazada")
    return (
      <span className="rounded-full bg-red-900/50 px-2 py-0.5 text-xs font-semibold text-red-300">
        Rechazada
      </span>
    );
  return (
    <span className="rounded-full bg-amber-900/50 px-2 py-0.5 text-xs font-semibold text-amber-300">
      Pendiente
    </span>
  );
}

function taughtLabel(taught: TrainerAttendance["taught"]): string {
  if (taught === "impartida") return "Impartida";
  if (taught === "no_impartida") return "No impartida";
  if (taught === "cubierta") return "Cubierta por otro entrenador";
  return "Sin confirmar";
}

/** Hora de entrada: la pone el servidor en createdAt (en demo, la local). */
function entryTime(rec: TrainerAttendance): string {
  if (rec.createdAt) {
    return new Date(rec.createdAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  }
  return rec.hourStart;
}

/** Busca el fichaje de una clase. El fichaje guarda el classId REAL tras
 *  materializar, así que para una sesión virtual se compara también con la
 *  clase real equivalente (misma fecha, hora y título) y, como último
 *  recurso, por fecha + hora de inicio. */
function findAttendance(
  rows: TrainerAttendance[],
  trainerId: number,
  cls: GymClass,
  allClasses: GymClass[]
): TrainerAttendance | undefined {
  const byId = rows.find((r) => r.trainerId === trainerId && r.classId === cls.id);
  if (byId) return byId;
  const real = allClasses.find(
    (c) => !c.virtual && c.id > 0 && c.date === cls.date && c.startTime === cls.startTime && c.title === cls.title
  );
  if (real) {
    const byReal = rows.find((r) => r.trainerId === trainerId && r.classId === real.id);
    if (byReal) return byReal;
  }
  return rows.find((r) => r.trainerId === trainerId && r.date === cls.date && r.hourStart === cls.startTime);
}

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("sin-gps"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, enableHighAccuracy: true });
  });
}

// Destino del QR del gimnasio (…/fichar?g=studiof): el entrenador registra su
// entrada solo dentro del gimnasio (GPS, radio 500 m). El administrador puede
// registrar manualmente a un entrenador, sin geolocalización.
export default function FicharPage() {
  const { data, loading, currentUser, trainerForUser, clockIn, confirmClass } = useGym();
  const isAdmin = currentUser?.role === "administrador";
  const myTrainer = trainerForUser(currentUser);
  const activeTrainers = useMemo(
    () => data.trainers.filter((t) => t.active).sort((a, b) => a.name.localeCompare(b.name)),
    [data.trainers]
  );
  const [adminTrainerId, setAdminTrainerId] = useState<number | null>(null);
  const trainer: Trainer | null = isAdmin
    ? activeTrainers.find((t) => t.id === adminTrainerId) ?? activeTrainers[0] ?? null
    : myTrainer;

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);
  const nowHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const today = todayISO();

  const [busyId, setBusyId] = useState<number | null>(null);
  const [errorByClass, setErrorByClass] = useState<Record<number, string>>({});
  const [okByClass, setOkByClass] = useState<Record<number, string>>({});

  // Confirmación de clase (fichaje con taught null).
  const [confirmFor, setConfirmFor] = useState<number | null>(null);
  const [choice, setChoice] = useState<Taught | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const [notes, setNotes] = useState("");
  const [subId, setSubId] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [confirmOk, setConfirmOk] = useState("");

  // Al cambiar de entrenador (selector del admin), limpiar los mensajes.
  useEffect(() => {
    setErrorByClass({});
    setOkByClass({});
    setConfirmFor(null);
    setChoice(null);
    setConfirmError("");
    setConfirmOk("");
  }, [trainer?.id]);

  const todayClasses = useMemo(() => {
    if (!trainer) return [];
    // Un sustituto también ve la clase que le designaron cubrir (aunque el
    // entrenador de la serie sea otro): si no, no podría ficharla con su cuenta.
    const myCovered = data.trainerAttendance.filter(
      (r) => r.substituteTrainerId === trainer.id && r.date === today && r.taught === "cubierta"
    );
    const isCovered = (c: GymClass) =>
      myCovered.some((r) => r.classId === c.id || (r.date === c.date && r.hourStart === c.startTime));
    return data.classes
      .filter((c) => c.date === today && (norm(c.coach) === norm(trainer.name) || isCovered(c)))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [data.classes, today, trainer, data.trainerAttendance]);

  const classStarted = (cls: GymClass) =>
    today > cls.date || (today === cls.date && nowHHMM >= cls.startTime);

  const weekStart = mondayOfWeekISO(today);
  const weekEnd = weekDates(weekStart)[6];
  const weekRows = useMemo(() => {
    if (!trainer) return [];
    return data.trainerAttendance
      .filter((r) => r.trainerId === trainer.id && r.date >= weekStart && r.date <= weekEnd)
      .sort((a, b) => (a.date + a.hourStart).localeCompare(b.date + b.hourStart));
  }, [data.trainerAttendance, trainer, weekStart, weekEnd]);
  const weekApproved = weekRows.filter((r) => r.status === "aprobada").length;
  const weekPending = weekRows.filter((r) => r.status === "pendiente").length;

  const classTitleFor = (r: TrainerAttendance) =>
    data.classes.find((c) => c.id === r.classId)?.title ?? r.classType;

  function openConfirm(attendanceId: number) {
    setConfirmFor(attendanceId);
    setChoice(null);
    setReason(REASONS[0]);
    setNotes("");
    setSubId("");
    setConfirmError("");
    setConfirmOk("");
  }

  function submitConfirm(rec: TrainerAttendance) {
    if (!choice || !currentUser) return;
    const res = confirmClass(
      rec.id,
      choice,
      {
        substituteTrainerId: choice === "cubierta" ? Number(subId) || null : null,
        reason: choice === "no_impartida" ? reason : undefined,
        notes: notes.trim() || undefined,
      },
      currentUser.name
    );
    if (!res.ok) {
      setConfirmError(
        res.error === "aun-no-inicia"
          ? "La clase aún no empieza."
          : res.error === "sin-sustituto"
            ? "Elige quién cubrió la clase."
            : "No se pudo confirmar la clase."
      );
      return;
    }
    setConfirmOk("Clase confirmada. Queda pendiente de validación por Carlos.");
    setConfirmFor(null);
    setChoice(null);
  }

  function clockInResult(cls: GymClass, res: { ok: boolean; error?: string; record?: TrainerAttendance }) {
    if (!res.ok) {
      setErrorByClass((prev) => ({
        ...prev,
        [cls.id]:
          res.error === "futuro"
            ? "Aún falta más de 15 minutos para esta clase."
            : res.error === "duplicado"
              ? "Ya registraste esta hora."
              : "No se pudo registrar la entrada.",
      }));
      return;
    }
    setOkByClass((prev) => ({
      ...prev,
      [cls.id]: `Entrada registrada${res.record ? ` a las ${entryTime(res.record)}` : ""}.`,
    }));
    setErrorByClass((prev) => ({ ...prev, [cls.id]: "" }));
  }

  // Entrenador: geolocalización obligatoria dentro del gimnasio.
  async function handleClockIn(cls: GymClass) {
    if (!trainer || !currentUser) return;
    setBusyId(cls.id);
    setErrorByClass((prev) => ({ ...prev, [cls.id]: "" }));
    try {
      const pos = await getPosition();
      const { ok, distanceM } = isWithinGym(pos.coords.latitude, pos.coords.longitude);
      if (!ok) {
        setErrorByClass((prev) => ({
          ...prev,
          [cls.id]: `Estás a ${Math.round(distanceM)} m del gimnasio. Acércate para fichar.`,
        }));
        return;
      }
    } catch {
      setErrorByClass((prev) => ({
        ...prev,
        [cls.id]: "Activa la ubicación para fichar: el registro solo vale dentro del gimnasio.",
      }));
      return;
    } finally {
      setBusyId(null);
    }
    clockInResult(cls, clockIn(trainer.id, cls.id, currentUser.name));
  }

  // Administrador: registro manual, sin geolocalización (queda auditado).
  function handleManual(cls: GymClass) {
    if (!trainer || !currentUser) return;
    clockInResult(cls, clockIn(trainer.id, cls.id, currentUser.name, { manual: true }));
  }

  return (
    <RequireAuth roles={["administrador", "entrenador"]}>
      <main className="mx-auto max-w-md px-3 py-6 sm:px-4">
        <h1 className="text-2xl font-bold">Fichar</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Registra tu entrada a cada clase · {formatDateEs(today)}
        </p>

        {loading ? (
          <p className="mt-8 text-zinc-400">Cargando…</p>
        ) : !isAdmin && !myTrainer ? (
          <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-sm text-zinc-300">{LINK_MSG}</p>
          </div>
        ) : isAdmin && activeTrainers.length === 0 ? (
          <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-sm text-zinc-300">No hay entrenadores activos.</p>
          </div>
        ) : !trainer ? (
          <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-sm text-zinc-300">{LINK_MSG}</p>
          </div>
        ) : (
          <>
            {isAdmin && (
              <section className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <label className="text-sm font-medium text-zinc-300">
                  Entrenador
                  <select
                    value={trainer.id}
                    onChange={(e) => setAdminTrainerId(Number(e.target.value))}
                    className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                  >
                    {activeTrainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="mt-2 text-xs text-zinc-400">
                  Registro manual: queda auditado y no pide ubicación.
                </p>
              </section>
            )}

            <section className="mt-5 space-y-3">
              <h2 className="text-lg font-semibold">Clases de hoy · {trainer.name}</h2>
              {todayClasses.length === 0 ? (
                <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-400">
                  No tienes clases hoy.
                </p>
              ) : (
                todayClasses.map((cls) => {
                  const rec = findAttendance(data.trainerAttendance, trainer.id, cls, data.classes);
                  const started = classStarted(cls);
                  return (
                    <article key={cls.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">
                            {cls.startTime} · {cls.title}
                          </p>
                          <p className="text-sm text-zinc-400">
                            {cls.type} · {cls.durationMin} min · {cls.coach}
                          </p>
                        </div>
                        {rec && statusBadge(rec.status)}
                      </div>

                      {rec ? (
                        <div className="mt-3">
                          <p className="text-sm">
                            Entrada registrada <strong>{entryTime(rec)}</strong>
                          </p>
                          <p className="mt-1 text-sm text-zinc-400">
                            Clase: {taughtLabel(rec.taught)}
                            {rec.taught === "cubierta" && rec.substituteTrainerId
                              ? ` · Cubierta por ${data.trainers.find((t) => t.id === rec.substituteTrainerId)?.name ?? "otro entrenador"}`
                              : ""}
                            {rec.reason ? ` · ${rec.reason}` : ""}
                          </p>

                          {rec.taught === null && (
                            <div className="mt-3 border-t border-zinc-800 pt-3">
                              <h3 className="font-semibold">Confirmar clase</h3>
                              {!started ? (
                                <p className="mt-2 text-sm text-zinc-400">
                                  Podrás confirmar al terminar la clase.
                                </p>
                              ) : confirmFor === rec.id ? (
                                <div className="mt-2 space-y-2">
                                  <div className="grid grid-cols-1 gap-2">
                                    <button
                                      onClick={() => setChoice("impartida")}
                                      className={`w-full rounded-lg px-3 py-2.5 text-sm font-medium ${choice === "impartida" ? "bg-zinc-100 text-zinc-900" : "border border-zinc-700 text-zinc-200"}`}
                                    >
                                      Impartí la clase
                                    </button>
                                    <button
                                      onClick={() => setChoice("no_impartida")}
                                      className={`w-full rounded-lg px-3 py-2.5 text-sm font-medium ${choice === "no_impartida" ? "bg-zinc-100 text-zinc-900" : "border border-zinc-700 text-zinc-200"}`}
                                    >
                                      No la impartí
                                    </button>
                                    <button
                                      onClick={() => setChoice("cubierta")}
                                      className={`w-full rounded-lg px-3 py-2.5 text-sm font-medium ${choice === "cubierta" ? "bg-zinc-100 text-zinc-900" : "border border-zinc-700 text-zinc-200"}`}
                                    >
                                      La cubrió otro entrenador
                                    </button>
                                  </div>
                                  {choice === "no_impartida" && (
                                    <>
                                      <label className="block text-sm text-zinc-300">
                                        Motivo
                                        <select
                                          value={reason}
                                          onChange={(e) => setReason(e.target.value)}
                                          className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                                        >
                                          {REASONS.map((r) => (
                                            <option key={r}>{r}</option>
                                          ))}
                                        </select>
                                      </label>
                                      <label className="block text-sm text-zinc-300">
                                        Notas
                                        <input
                                          value={notes}
                                          onChange={(e) => setNotes(e.target.value)}
                                          placeholder="Detalle (opcional)"
                                          className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                                        />
                                      </label>
                                    </>
                                  )}
                                  {choice === "cubierta" && (
                                    <>
                                      <label className="block text-sm text-zinc-300">
                                        ¿Quién la cubrió?
                                        <select
                                          value={subId}
                                          onChange={(e) => setSubId(e.target.value)}
                                          className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                                        >
                                          <option value="">Elige un entrenador…</option>
                                          {data.trainers
                                            .filter((t) => t.active && t.id !== trainer.id)
                                            .map((t) => (
                                              <option key={t.id} value={t.id}>
                                                {t.name}
                                              </option>
                                            ))}
                                        </select>
                                      </label>
                                      <label className="block text-sm text-zinc-300">
                                        Notas
                                        <input
                                          value={notes}
                                          onChange={(e) => setNotes(e.target.value)}
                                          placeholder="Detalle (opcional)"
                                          className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                                        />
                                      </label>
                                    </>
                                  )}
                                  {choice === "impartida" && (
                                    <label className="block text-sm text-zinc-300">
                                      Notas
                                      <input
                                        value={notes}
                                        onChange={(e) => setNotes(e.target.value)}
                                        placeholder="Detalle (opcional)"
                                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                                      />
                                    </label>
                                  )}
                                  {confirmError && <p className="text-sm text-red-400">{confirmError}</p>}
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => submitConfirm(rec)}
                                      disabled={!choice || (choice === "cubierta" && !subId)}
                                      className="w-full rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-200 disabled:opacity-50"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      onClick={() => setConfirmFor(null)}
                                      className="rounded-lg border border-zinc-700 px-4 py-2.5 text-sm text-zinc-200"
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  onClick={() => openConfirm(rec.id)}
                                  className="mt-2 w-full rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-200"
                                >
                                  Confirmar clase
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-3">
                          {isAdmin ? (
                            <button
                              onClick={() => handleManual(cls)}
                              className="w-full rounded-lg bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-200"
                            >
                              Registrar entrada manual
                            </button>
                          ) : (
                            <button
                              onClick={() => handleClockIn(cls)}
                              disabled={busyId === cls.id}
                              className="w-full rounded-lg bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-200 disabled:opacity-50"
                            >
                              {busyId === cls.id ? "Comprobando ubicación…" : "Confirmar entrada"}
                            </button>
                          )}
                        </div>
                      )}

                      {errorByClass[cls.id] && (
                        <p className="mt-2 text-sm text-red-400">{errorByClass[cls.id]}</p>
                      )}
                      {okByClass[cls.id] && <p className="mt-2 text-sm text-green-400">{okByClass[cls.id]}</p>}
                    </article>
                  );
                })
              )}
              {confirmOk && <p className="text-sm text-green-400">{confirmOk}</p>}
            </section>

            <section className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h2 className="text-lg font-semibold">Mis horas de esta semana</h2>
              <p className="mt-1 text-sm text-zinc-400">
                {formatDateEs(weekStart)} – {formatDateEs(weekEnd)}
              </p>
              <p className="mt-2 text-sm">
                Trabajadas: <strong>{weekRows.length}</strong> · Aprobadas:{" "}
                <strong>{weekApproved}</strong> · Pendientes: <strong>{weekPending}</strong>
              </p>
              {weekRows.length === 0 ? (
                <p className="mt-2 text-sm text-zinc-400">Sin registros esta semana.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {weekRows.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-800 p-3 text-sm">
                      <span className="font-medium">
                        {formatDateEs(r.date)} · {r.hourStart}
                      </span>
                      <span className="text-zinc-400">{classTitleFor(r)}</span>
                      <span className="text-zinc-400">{taughtLabel(r.taught)}</span>
                      <span className="ml-auto">{statusBadge(r.status)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </RequireAuth>
  );
}
