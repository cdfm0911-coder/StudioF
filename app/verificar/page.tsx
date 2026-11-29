"use client";

import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/Login";
import { getSetting, useGym } from "@/lib/store";
import { formatMXN, formatDateEs, formatMonthEs, todayISO, whatsappUrlForNumber } from "@/lib/utils";

// Verificación por QR: el entrenador escanea el código del cliente con la cámara
// de su teléfono y esta página muestra si pagó la mensualidad del mes en curso.
// Los entrenadores solo ven el estado (pagada/pendiente), sin importes;
// el administrador además ve el importe y puede marcar el pago como pagado.
export default function VerificarPage() {
  const { data, loading, currentUser, markPaid, checkIn } = useGym();
  const [memberId, setMemberId] = useState<number | null>(null);
  const [checkedIn, setCheckedIn] = useState<{ title: string; startTime: string } | null>(null);
  const [checkInError, setCheckInError] = useState("");
  const isAdmin = currentUser?.role === "administrador";

  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("m");
    setMemberId(m ? Number(m) : null);
  }, []);

  const member = memberId ? data.members.find((x) => x.id === memberId) ?? null : null;
  const currentMonth = todayISO().slice(0, 7);
  const monthlyPayment = member
    ? data.payments.find((p) => p.memberId === member.id && p.dueDate.slice(0, 7) === currentMonth)
    : null;
  const monthlyPaid = monthlyPayment ? Boolean(monthlyPayment.paidDate) : false;
  const today = todayISO();
  const todaysClasses = data.classes
    .filter((c) => c.date === today)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const isCheckedIn = (c: (typeof data.classes)[number]) =>
    member
      ? data.bookings.some((b) => {
          if (b.memberId !== member.id || b.attended !== true) return false;
          const bc = data.classes.find((x) => x.id === b.classId);
          return bc ? bc.date === c.date && bc.startTime === c.startTime && bc.title === c.title : false;
        })
      : false;
  const gymNumber = getSetting(data.settings, "whatsapp_number", "");
  const notifyUrl =
    checkedIn && member
      ? whatsappUrlForNumber(gymNumber, `Entrada registrada: ${member.name} entró a ${checkedIn.title} a las ${checkedIn.startTime}.`)
      : null;

  return (
    <RequireAuth roles={["administrador", "entrenador"]}>
      <main className="mx-auto max-w-md px-3 py-10 sm:px-4 text-center">
        <h1 className="text-2xl font-bold">Verificar mensualidad</h1>
        <p className="mt-1 text-sm text-zinc-400">Escanea el código QR del cliente para verificar su pago.</p>

        {loading ? (
          <p className="mt-8 text-zinc-400">Cargando…</p>
        ) : !member ? (
          <div className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900 p-6">
            <p className="text-lg font-semibold">Código no válido</p>
            <p className="mt-2 text-sm text-zinc-400">
              Este código no corresponde a ningún cliente. Pídele al cliente que abra su código QR en su portal.
            </p>
          </div>
        ) : (
          <>
          <div className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900 p-6">
            <p className="text-xl font-bold">{member.name}</p>
            <p className="mt-1 text-sm text-zinc-400">
              Plan {member.plan} · {member.goal} · {member.status === "activo" ? "Activo" : "Dado de baja"}
            </p>
            {member.status !== "activo" && (
              <p className="mt-3 rounded-lg bg-amber-950/60 px-3 py-2 text-sm text-amber-300">
                Este cliente está dado de baja.
              </p>
            )}
            <p className="mt-4 text-sm text-zinc-400">
              Mensualidad de <span className="font-medium capitalize text-zinc-300">{formatMonthEs(currentMonth)}</span>
            </p>
            <p
              className={`mx-auto mt-3 inline-block rounded-full px-5 py-2 text-lg font-bold ${
                monthlyPaid ? "bg-green-900/50 text-green-300" : "bg-amber-900/50 text-amber-300"
              }`}
            >
              {monthlyPaid ? "✓ Pagada" : "Pendiente"}
            </p>
            {monthlyPaid && monthlyPayment?.paidDate && (
              <p className="mt-2 text-sm text-zinc-400">Pagado el {formatDateEs(monthlyPayment.paidDate)}</p>
            )}
            {!monthlyPaid && monthlyPayment && (
              <p className="mt-2 text-sm text-zinc-400">Vence el {formatDateEs(monthlyPayment.dueDate)}</p>
            )}
            {!monthlyPaid && !monthlyPayment && (
              <p className="mt-2 text-sm text-zinc-400">No hay un pago registrado para este mes.</p>
            )}
            {isAdmin && monthlyPayment && (
              <div className="mt-5 border-t border-zinc-800 pt-4">
                <p className="text-sm text-zinc-400">
                  Importe: <strong>{formatMXN(monthlyPayment.amountCents)}</strong>
                </p>
                {!monthlyPaid && (
                  <button
                    onClick={() => markPaid(monthlyPayment.id)}
                    className="mt-3 w-full rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-200 sm:w-auto"
                  >
                    Marcar pagado
                  </button>
                )}
              </div>
            )}
          </div>

          {member.status === "activo" && (
            <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-left">
              <h2 className="text-center text-lg font-semibold">Registrar entrada</h2>
              <p className="mt-1 text-center text-sm text-zinc-400">Clases de hoy · {formatDateEs(today)}</p>
              {todaysClasses.length === 0 ? (
                <p className="mt-3 text-center text-sm text-zinc-400">No hay clases hoy.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {todaysClasses.map((c) => {
                    const done = isCheckedIn(c);
                    const count = data.bookings.filter((b) => b.classId === c.id).length;
                    return (
                      <li key={c.id} className="flex flex-col sm:flex-row sm:flex-wrap items-center gap-2 rounded-lg bg-zinc-800 p-3">
                        <span className="font-medium">
                          {c.startTime} · {c.title}
                        </span>
                        <span className="text-sm text-zinc-400">
                          {c.coach} · {count}/{c.capacity}
                        </span>
                        {done ? (
                          <span className="ml-auto rounded-full bg-green-900/50 px-3 py-1 text-xs font-semibold text-green-300">
                            ✓ Entrada registrada
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              const ok = checkIn(c.id, member.id);
                              if (ok) {
                                setCheckedIn({ title: c.title, startTime: c.startTime });
                                setCheckInError("");
                              } else {
                                setCheckInError("No se pudo registrar la entrada (clase llena).");
                              }
                            }}
                            className="ml-auto w-full rounded-lg bg-zinc-100 px-3 py-1.5 text-sm font-medium text-zinc-900 hover:bg-zinc-200 sm:w-auto"
                          >
                            Registrar entrada
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {checkInError && <p className="mt-3 text-center text-sm text-red-400">{checkInError}</p>}
              {checkedIn && (
                <div className="mt-4 rounded-lg bg-green-950/60 p-3 text-center">
                  <p className="text-sm font-medium text-green-300">
                    ✓ Entrada registrada: {member.name} → {checkedIn.title} {checkedIn.startTime}
                  </p>
                  {notifyUrl ? (
                    <a
                      href={notifyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block rounded-lg bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
                    >
                      Avisar a Carlos por WhatsApp
                    </a>
                  ) : (
                    <p className="mt-2 text-xs text-zinc-400">
                      Configura el número del gimnasio en Ajustes para avisar por WhatsApp.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          </>
        )}
      </main>
    </RequireAuth>
  );
}
