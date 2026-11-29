"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RequireAuth } from "@/components/Login";
import { useGym } from "@/lib/store";
import { TrainerAttendance } from "@/lib/types";
import { computePayrollForWeek, mondayOfWeekISO, weekDates } from "@/lib/payroll";
import { formatDateEs, formatMXN, todayISO } from "@/lib/utils";

const norm = (s: string) => s.trim().toLowerCase();
const LINK_MSG =
  "No tienes un perfil de entrenador vinculado. Pídele a Carlos que te vincule en Entrenadores.";

// BarcodeDetector no está en los tipos DOM de TypeScript: se accede por cast.
type BarcodeDetectorCtor = new (opts?: { formats: string[] }) => {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};

function weekdayName(iso: string): string {
  const s = new Date(iso + "T12:00:00").toLocaleDateString("es-MX", { weekday: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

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
  if (taught === "cubierta") return "Cubierta";
  return "Sin confirmar";
}

// Panel propio del entrenador: solo sus clases, sus horas y su nómina.
export default function MiPanelPage() {
  const { data, loading, currentUser, trainerForUser } = useGym();
  const trainer = trainerForUser(currentUser);

  // Escáner QR del gimnasio (BarcodeDetector + cámara trasera).
  const [scanSupported, setScanSupported] = useState<boolean | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<InstanceType<BarcodeDetectorCtor> | null>(null);

  useEffect(() => {
    setScanSupported(typeof window !== "undefined" && "BarcodeDetector" in window);
  }, []);

  function stopScan() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }

  // Al salir de la página, apagar la cámara.
  useEffect(
    () => () => {
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    },
    []
  );

  async function startScan() {
    setScanError("");
    const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!BD) {
      setScanError("no-soportado");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      detectorRef.current = new BD({ formats: ["qr_code"] });
      setScanning(true);
    } catch {
      setScanError("sin-camara");
    }
  }

  useEffect(() => {
    if (!scanning) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    const timer = window.setInterval(async () => {
      if (video.readyState < 2 || !detectorRef.current) return;
      try {
        const codes = await detectorRef.current.detect(video);
        const hit = codes.find(
          (c) => typeof c.rawValue === "string" && c.rawValue.includes("/fichar")
        );
        if (hit) {
          window.clearInterval(timer);
          stopScan();
          window.location.href = hit.rawValue;
        }
      } catch {
        // Un fotograma sin lectura no es un error: se reintenta.
      }
    }, 500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  const today = todayISO();
  const weekStart = mondayOfWeekISO(today);
  const dates = weekDates(weekStart);
  const weekEnd = dates[6];

  const myClasses = trainer
    ? data.classes.filter((c) => norm(c.coach) === norm(trainer.name))
    : [];
  const todayClasses = myClasses
    .filter((c) => c.date === today)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const weekAttendance = trainer
    ? data.trainerAttendance
        .filter((r) => r.trainerId === trainer.id && r.date >= weekStart && r.date <= weekEnd)
        .sort((a, b) => (a.date + a.hourStart).localeCompare(b.date + b.hourStart))
    : [];
  const approved = weekAttendance.filter((r) => r.status === "aprobada").length;
  const pending = weekAttendance.filter((r) => r.status === "pendiente").length;
  const rejected = weekAttendance.filter((r) => r.status === "rechazada").length;

  const payroll = trainer ? computePayrollForWeek(data, weekStart, trainer.id) : null;
  const payModeLabel =
    payroll?.payMode === "hourly" ? "Por hora" : payroll?.payMode === "weekly" ? "Semanal fijo" : "Sin asignar";
  const rateLabel =
    payroll?.payMode === "hourly"
      ? `${formatMXN(payroll.hourlyRateCents ?? 0)} por hora`
      : payroll?.payMode === "weekly"
        ? `${formatMXN(payroll.weeklyFixedCents ?? 0)} por semana`
        : "—";

  const classTitleFor = (r: TrainerAttendance) =>
    data.classes.find((c) => c.id === r.classId)?.title ?? r.classType;

  const scanFallback = scanSupported === false || scanError !== "";

  return (
    <RequireAuth roles={["entrenador"]}>
      <main className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
        <h1 className="text-2xl font-bold">Mi panel</h1>
        <p className="mt-1 text-sm text-zinc-400">Tus clases, tus horas y tu nómina de esta semana.</p>

        {loading ? (
          <p className="mt-8 text-zinc-400">Cargando…</p>
        ) : !trainer ? (
          <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-sm text-zinc-300">{LINK_MSG}</p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h2 className="text-lg font-semibold">Mis clases de hoy</h2>
              <p className="text-sm text-zinc-400">{formatDateEs(today)}</p>
              {todayClasses.length === 0 ? (
                <p className="mt-2 text-sm text-zinc-400">No tienes clases hoy.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {todayClasses.map((c) => {
                    const booked = data.bookings.filter((b) => b.classId === c.id).length;
                    return (
                      <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-800 p-3 text-sm">
                        <span className="font-medium">
                          {c.startTime} · {c.title}
                        </span>
                        <span className="text-zinc-400">
                          {c.type} · {booked}/{c.capacity} reservados
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h2 className="text-lg font-semibold">Esta semana</h2>
              <p className="text-sm text-zinc-400">
                {formatDateEs(weekStart)} – {formatDateEs(weekEnd)}
              </p>
              <div className="mt-3 space-y-3">
                {dates.map((d) => {
                  const dayClasses = myClasses
                    .filter((c) => c.date === d)
                    .sort((a, b) => a.startTime.localeCompare(b.startTime));
                  return (
                    <div key={d}>
                      <p className="text-sm font-medium">
                        {weekdayName(d)} · {formatDateEs(d)}
                      </p>
                      {dayClasses.length === 0 ? (
                        <p className="text-sm text-zinc-400">Sin clases.</p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {dayClasses.map((c) => {
                            const booked = data.bookings.filter((b) => b.classId === c.id).length;
                            return (
                              <li key={c.id} className="text-sm text-zinc-300">
                                {c.startTime} · {c.title} · {booked}/{c.capacity} reservados
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h2 className="text-lg font-semibold">Escanear QR del gimnasio</h2>
              {scanFallback ? (
                <div className="mt-3">
                  <p className="text-sm text-zinc-300">
                    Tu teléfono no puede escanear desde aquí. Abre la cámara de tu teléfono y apunta al QR
                    impreso del gimnasio, o entra directo:
                  </p>
                  <Link
                    href="/fichar"
                    className="mt-3 block w-full rounded-lg bg-zinc-100 px-4 py-3 text-center text-sm font-medium text-zinc-900 hover:bg-zinc-200"
                  >
                    Ir a Fichar
                  </Link>
                </div>
              ) : scanning ? (
                <div className="mt-3">
                  <video ref={videoRef} playsInline muted className="w-full rounded-lg bg-black" />
                  <p className="mt-2 text-sm text-zinc-400">Apunta al QR del gimnasio…</p>
                  <button
                    onClick={stopScan}
                    className="mt-2 w-full rounded-lg border border-zinc-700 px-4 py-2.5 text-sm text-zinc-200"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  onClick={startScan}
                  className="mt-3 w-full rounded-lg bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-200"
                >
                  Escanear QR del gimnasio
                </button>
              )}
            </section>

            <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h2 className="text-lg font-semibold">Mis horas de esta semana</h2>
              <p className="mt-2 text-sm">
                Trabajadas: <strong>{weekAttendance.length}</strong> · Aprobadas:{" "}
                <strong>{approved}</strong> · Pendientes: <strong>{pending}</strong> · Rechazadas:{" "}
                <strong>{rejected}</strong>
              </p>
              {weekAttendance.length === 0 ? (
                <p className="mt-2 text-sm text-zinc-400">Sin registros esta semana.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {weekAttendance.map((r) => (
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

            <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h2 className="text-lg font-semibold">Mi nómina de esta semana</h2>
              <p className="mt-2 text-sm text-zinc-300">Modalidad: {payModeLabel}</p>
              <p className="text-sm text-zinc-300">Tarifa: {rateLabel}</p>
              {payroll && (
                <>
                  <p className="mt-2 text-sm text-zinc-300">Horas aprobadas: {payroll.hoursApproved}</p>
                  <p className="text-sm text-zinc-300">Clases impartidas (aprobadas): {payroll.classesTaught}</p>
                  <p className="mt-2 text-lg">
                    Importe acumulado: <strong>{formatMXN(payroll.amountCents)}</strong>
                  </p>
                </>
              )}
              <p className="mt-2 text-xs text-zinc-400">Solo cuentan las horas aprobadas por Carlos.</p>
            </section>

            <section className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Link
                href="/fichar"
                className="block w-full rounded-lg bg-zinc-100 px-4 py-3 text-center text-sm font-medium text-zinc-900 hover:bg-zinc-200"
              >
                Fichar
              </Link>
              <Link
                href="/asistencia-clientes"
                className="block w-full rounded-lg bg-zinc-100 px-4 py-3 text-center text-sm font-medium text-zinc-900 hover:bg-zinc-200"
              >
                Registrar asistencia de clientes
              </Link>
            </section>
          </div>
        )}
      </main>
    </RequireAuth>
  );
}
