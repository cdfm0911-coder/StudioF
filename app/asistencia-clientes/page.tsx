"use client";

import { useMemo, useState } from "react";
import { RequireAuth } from "@/components/Login";
import { useGym } from "@/lib/store";
import { ClassAttendance, GymClass, Trainer } from "@/lib/types";
import { formatDateEs, todayISO } from "@/lib/utils";

const norm = (s: string) => s.trim().toLowerCase();
const LINK_MSG =
  "No tienes un perfil de entrenador vinculado. Pídele a Carlos que te vincule en Entrenadores.";

interface Entry {
  key: string;
  memberId: number | null;
  guestName: string;
  attended: boolean;
  kind: ClassAttendance["kind"];
}

const KIND_LABEL: Record<Entry["kind"], string> = {
  reserva: "Reserva",
  sin_reserva: "Sin reserva",
  invitado: "Invitado",
  prueba: "Prueba",
};

// El entrenador registra la asistencia de los clientes de SUS clases; el
// administrador elige primero el entrenador. Cerrar la clase crea (o
// actualiza) las filas de asistencia y el fichaje del entrenador si no existe.
export default function AsistenciaClientesPage() {
  const { data, loading, currentUser, trainerForUser, ensureRealClass, recordClassAttendance } = useGym();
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

  const [date, setDate] = useState(todayISO());
  const [realClassId, setRealClassId] = useState<number | null>(null);
  const [picked, setPicked] = useState<GymClass | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [addMemberId, setAddMemberId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestKind, setGuestKind] = useState<"invitado" | "prueba">("invitado");
  const [incidents, setIncidents] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");

  const today = todayISO();

  const dayClasses = useMemo(() => {
    if (!trainer) return [];
    return data.classes
      .filter((c) => c.date === date && norm(c.coach) === norm(trainer.name))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [data.classes, date, trainer]);

  // La clase elegida: tras materializar una virtual, data.classes ya trae la
  // real con el id guardado; el snapshot cubre el render intermedio.
  const selectedClass = realClassId != null
    ? data.classes.find((c) => c.id === realClassId) ?? picked
    : null;

  const memberName = (id: number) => data.members.find((m) => m.id === id)?.name ?? "Cliente";

  function resetSelection() {
    setRealClassId(null);
    setPicked(null);
    setEntries([]);
    setShowConfirm(false);
    setSaved(false);
    setSaveError("");
    setIncidents("");
    setAddMemberId("");
    setGuestName("");
  }

  function changeDate(v: string) {
    setDate(v);
    resetSelection();
  }

  function changeTrainer(id: number) {
    setAdminTrainerId(id);
    resetSelection();
  }

  function pickClass(cls: GymClass) {
    // Se trabaja siempre con el id real: las reservas y la asistencia
    // anteriores están guardadas con ese id.
    const realId = ensureRealClass(cls.id);
    setRealClassId(realId);
    setPicked(cls);
    setSaved(false);
    setShowConfirm(false);
    setSaveError("");
    setIncidents("");
    const prev = data.classAttendance.filter((r) => r.classId === realId);
    const next: Entry[] = [];
    for (const b of data.bookings.filter((x) => x.classId === realId)) {
      const row = prev.find((r) => r.memberId === b.memberId);
      next.push({
        key: `m-${b.memberId}`,
        memberId: b.memberId,
        guestName: "",
        attended: row ? row.attended : true,
        kind: row ? row.kind : "reserva",
      });
    }
    // Filas ya guardadas de esta clase: sin reserva e invitados/pruebas.
    for (const row of prev) {
      if (row.memberId != null && !next.some((e) => e.memberId === row.memberId)) {
        next.push({
          key: `m-${row.memberId}`,
          memberId: row.memberId,
          guestName: row.guestName || "",
          attended: row.attended,
          kind: row.kind,
        });
      } else if (row.memberId == null) {
        next.push({
          key: `g-${row.id}`,
          memberId: null,
          guestName: row.guestName,
          attended: row.attended,
          kind: row.kind,
        });
      }
    }
    setEntries(next);
  }

  const listedIds = new Set(
    entries.map((e) => e.memberId).filter((x): x is number => x != null)
  );
  const availableMembers = data.members
    .filter((m) => m.status === "activo" && !listedIds.has(m.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  const presentes = entries.filter((e) => e.attended).length;
  const ausentes = entries.length - presentes;
  const invitados = entries.filter((e) => e.attended && e.kind === "invitado").length;
  const sinReserva = entries.filter((e) => e.attended && e.kind === "sin_reserva").length;
  const pruebas = entries.filter((e) => e.attended && e.kind === "prueba").length;

  function setAttended(key: string, attended: boolean) {
    setEntries((prev) => prev.map((e) => (e.key === key ? { ...e, attended } : e)));
  }

  function removeEntry(key: string) {
    setEntries((prev) => prev.filter((e) => e.key !== key));
  }

  function addSinReserva() {
    const id = Number(addMemberId);
    if (!id) return;
    setEntries((prev) => [
      ...prev,
      { key: `m-${id}`, memberId: id, guestName: "", attended: true, kind: "sin_reserva" },
    ]);
    setAddMemberId("");
  }

  function addGuest() {
    const name = guestName.trim();
    if (!name) return;
    setEntries((prev) => [
      ...prev,
      { key: `g-${Date.now()}`, memberId: null, guestName: name, attended: true, kind: guestKind },
    ]);
    setGuestName("");
  }

  function save() {
    if (!trainer || !currentUser || realClassId == null) return;
    const res = recordClassAttendance(
      realClassId,
      trainer.id,
      entries.map((e) => ({ memberId: e.memberId, guestName: e.guestName, attended: e.attended, kind: e.kind })),
      currentUser.name,
      incidents.trim() || undefined
    );
    if (!res.ok) {
      setSaveError("No se pudo guardar la asistencia.");
      return;
    }
    setSaved(true);
    setShowConfirm(false);
  }

  return (
    <RequireAuth roles={["administrador", "entrenador"]}>
      <main className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
        <h1 className="text-2xl font-bold">Registrar asistencia de clientes</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Marca quién vino a la clase y cierra la asistencia al terminar.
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
            <section className="mt-5 grid grid-cols-1 gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-4 sm:grid-cols-3">
              {isAdmin && (
                <label className="text-sm font-medium text-zinc-300">
                  Entrenador
                  <select
                    value={trainer.id}
                    onChange={(e) => changeTrainer(Number(e.target.value))}
                    className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                  >
                    {activeTrainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="text-sm font-medium text-zinc-300">
                Fecha
                <input
                  type="date"
                  value={date}
                  max={today}
                  onChange={(e) => changeDate(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                />
              </label>
              <label className="text-sm font-medium text-zinc-300">
                Clase
                <select
                  value={realClassId ?? ""}
                  onChange={(e) => {
                    const cls = dayClasses.find((c) => c.id === Number(e.target.value));
                    if (cls) pickClass(cls);
                  }}
                  className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                >
                  <option value="">Elige una clase…</option>
                  {dayClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.startTime} · {c.title} ({c.type})
                    </option>
                  ))}
                </select>
              </label>
            </section>

            {dayClasses.length === 0 && (
              <p className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-400">
                {isAdmin ? "Este entrenador no tiene clases ese día." : "No tienes clases ese día."}
              </p>
            )}

            {selectedClass && !saved && (
              <section className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <h2 className="text-lg font-semibold">
                  {selectedClass.startTime} · {selectedClass.title}
                </h2>
                <p className="text-sm text-zinc-400">
                  {formatDateEs(selectedClass.date)} · {selectedClass.type} · {selectedClass.coach} ·{" "}
                  {data.bookings.filter((b) => b.classId === realClassId).length}/{selectedClass.capacity} reservados
                </p>

                <p className="mt-3 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium">
                  Total de asistentes: {presentes} (presentes {presentes} · ausentes {ausentes} · invitados{" "}
                  {invitados} · sin reserva {sinReserva} · pruebas {pruebas})
                </p>

                {entries.length === 0 ? (
                  <p className="mt-3 text-sm text-zinc-400">Sin reservas en esta clase todavía.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {entries.map((e) => (
                      <li
                        key={e.key}
                        className="flex flex-col gap-2 rounded-lg bg-zinc-800 p-3 sm:flex-row sm:items-center"
                      >
                        <div className="flex-1">
                          <span className="font-medium">
                            {e.memberId != null ? memberName(e.memberId) : e.guestName}
                          </span>{" "}
                          <span className="rounded-full bg-zinc-700 px-2 py-0.5 text-xs font-semibold text-zinc-300">
                            {KIND_LABEL[e.kind]}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setAttended(e.key, true)}
                            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${e.attended ? "bg-green-600 text-white" : "border border-zinc-700 text-zinc-200"}`}
                          >
                            Presente
                          </button>
                          <button
                            onClick={() => setAttended(e.key, false)}
                            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${!e.attended ? "bg-red-600 text-white" : "border border-zinc-700 text-zinc-200"}`}
                          >
                            Ausente
                          </button>
                          {e.kind !== "reserva" && (
                            <button
                              onClick={() => removeEntry(e.key)}
                              className="rounded-lg px-3 py-1.5 text-sm text-red-400 hover:underline"
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 space-y-3 border-t border-zinc-800 pt-4">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      value={addMemberId}
                      onChange={(e) => setAddMemberId(e.target.value)}
                      className="flex-1 rounded-lg border border-zinc-700 px-3 py-2"
                    >
                      <option value="">Añadir sin reserva…</option>
                      {availableMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={addSinReserva}
                      disabled={!addMemberId}
                      className="rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-200 disabled:opacity-50"
                    >
                      Añadir sin reserva
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Nombre del invitado o prueba"
                      className="flex-1 rounded-lg border border-zinc-700 px-3 py-2"
                    />
                    <select
                      value={guestKind}
                      onChange={(e) => setGuestKind(e.target.value as "invitado" | "prueba")}
                      className="rounded-lg border border-zinc-700 px-3 py-2"
                    >
                      <option value="invitado">Invitado</option>
                      <option value="prueba">Prueba</option>
                    </select>
                    <button
                      onClick={addGuest}
                      disabled={!guestName.trim()}
                      className="rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-200 disabled:opacity-50"
                    >
                      Añadir
                    </button>
                  </div>

                  <label className="block text-sm font-medium text-zinc-300">
                    Incidencias (opcional)
                    <textarea
                      value={incidents}
                      onChange={(e) => setIncidents(e.target.value)}
                      placeholder="¿Pasó algo en la clase?"
                      rows={2}
                      className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                    />
                  </label>

                  {saveError && <p className="text-sm text-red-400">{saveError}</p>}

                  {!showConfirm ? (
                    <button
                      onClick={() => setShowConfirm(true)}
                      className="w-full rounded-lg bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-200"
                    >
                      Cerrar clase y guardar asistencia
                    </button>
                  ) : (
                    <div className="rounded-lg border border-zinc-700 bg-zinc-800 p-4">
                      <h3 className="font-semibold">Confirmar cierre</h3>
                      <ul className="mt-2 space-y-1 text-sm text-zinc-300">
                        <li>
                          Clase: {selectedClass.title} · {selectedClass.type} ·{" "}
                          {formatDateEs(selectedClass.date)} {selectedClass.startTime}
                        </li>
                        <li>
                          Total de asistentes: {presentes} (presentes {presentes} · ausentes {ausentes} ·
                          invitados {invitados} · sin reserva {sinReserva} · pruebas {pruebas})
                        </li>
                        {incidents.trim() && <li>Incidencias: {incidents.trim()}</li>}
                      </ul>
                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={save}
                          className="w-full rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-200"
                        >
                          Confirmar cierre
                        </button>
                        <button
                          onClick={() => setShowConfirm(false)}
                          className="rounded-lg border border-zinc-700 px-4 py-2.5 text-sm text-zinc-200"
                        >
                          Volver
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {saved && selectedClass && (
              <section className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <p className="text-lg font-semibold text-green-400">Asistencia guardada ✓</p>
                <ul className="mt-2 space-y-1 text-sm text-zinc-300">
                  <li>
                    Clase: {selectedClass.title} · {selectedClass.type} · {formatDateEs(selectedClass.date)}{" "}
                    {selectedClass.startTime}
                  </li>
                  <li>
                    Total de asistentes: {presentes} (presentes {presentes} · ausentes {ausentes} · invitados{" "}
                    {invitados} · sin reserva {sinReserva} · pruebas {pruebas})
                  </li>
                  {incidents.trim() && <li>Incidencias: {incidents.trim()}</li>}
                </ul>
                <button
                  onClick={resetSelection}
                  className="mt-4 w-full rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-200"
                >
                  Registrar otra clase
                </button>
              </section>
            )}
          </>
        )}
      </main>
    </RequireAuth>
  );
}
