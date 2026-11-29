"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { RequireAuth } from "@/components/Login";
import { useGym } from "@/lib/store";
import { Trainer, TrainerPayMode } from "@/lib/types";
import { formatDateEs, formatMXN, todayISO } from "@/lib/utils";

const PAY_MODE_LABEL: Record<TrainerPayMode, string> = {
  "": "Sin asignar",
  hourly: "Por hora",
  weekly: "Semanal fijo",
};

const FICHAR_URL = "https://studiof-chi.vercel.app/fichar?g=studiof";

/** Tarifa legible: por hora, fijo semanal o sin asignar. */
function rateLabel(t: Trainer): string {
  if (t.payMode === "hourly")
    return t.hourlyRateCents != null ? `${formatMXN(t.hourlyRateCents)} / hora` : "Sin tarifa";
  if (t.payMode === "weekly")
    return t.weeklyFixedCents != null ? `${formatMXN(t.weeklyFixedCents)} / semana` : "Sin tarifa";
  return "Sin asignar";
}

function rateLabelFor(payMode: TrainerPayMode, hourlyCents: number | null, weeklyCents: number | null): string {
  if (payMode === "hourly") return hourlyCents != null ? `${formatMXN(hourlyCents)} / hora` : "Sin tarifa";
  if (payMode === "weekly") return weeklyCents != null ? `${formatMXN(weeklyCents)} / semana` : "Sin tarifa";
  return "Sin asignar";
}

export default function EntrenadoresPage() {
  const { data, currentUser, saveTrainer, setTrainerPay, deleteTrainer } = useGym();
  const actor = currentUser?.name ?? "Administrador";

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = data.trainers.find((t) => t.id === selectedId) || null;

  // --- Formulario de alta ---
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [userId, setUserId] = useState("");
  const [payMode, setPayMode] = useState<TrainerPayMode>("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [weeklyFixed, setWeeklyFixed] = useState("");

  // --- Borradores de la ficha seleccionada ---
  const [nameDraft, setNameDraft] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const [startDateDraft, setStartDateDraft] = useState("");
  const [userIdDraft, setUserIdDraft] = useState("");
  const [payModeDraft, setPayModeDraft] = useState<TrainerPayMode>("");
  const [hourlyDraft, setHourlyDraft] = useState("");
  const [weeklyDraft, setWeeklyDraft] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(todayISO());
  const [editSaved, setEditSaved] = useState(false);
  const [paySaved, setPaySaved] = useState(false);
  const [confirmBaja, setConfirmBaja] = useState(false);

  useEffect(() => {
    setNameDraft(selected?.name ?? "");
    setPhoneDraft(selected?.phone ?? "");
    setEmailDraft(selected?.email ?? "");
    setStartDateDraft(selected?.startDate ?? "");
    setUserIdDraft(selected?.userId ? String(selected.userId) : "");
    setPayModeDraft(selected?.payMode ?? "");
    setHourlyDraft(selected?.hourlyRateCents != null ? String(selected.hourlyRateCents / 100) : "");
    setWeeklyDraft(selected?.weeklyFixedCents != null ? String(selected.weeklyFixedCents / 100) : "");
    setEffectiveDate(todayISO());
    setEditSaved(false);
    setPaySaved(false);
    setConfirmBaja(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  useEffect(() => {
    setEditSaved(false);
  }, [nameDraft, phoneDraft, emailDraft, startDateDraft, userIdDraft]);
  useEffect(() => {
    setPaySaved(false);
  }, [payModeDraft, hourlyDraft, weeklyDraft, effectiveDate]);

  // --- QR del gimnasio (el mismo para todos los entrenadores) ---
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(FICHAR_URL, { width: 220, margin: 1 }).then((dataUrl) => {
      if (alive) setQrUrl(dataUrl);
    });
    return () => {
      alive = false;
    };
  }, []);

  const trainerUsers = data.users.filter((u) => u.role === "entrenador");
  const history = selected
    ? [...data.trainerPayHistory]
        .filter((h) => h.trainerId === selected.id)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
    : [];

  const sortedTrainers = [...data.trainers].sort((a, b) =>
    a.active === b.active ? a.name.localeCompare(b.name) : a.active ? -1 : 1
  );

  return (
    <RequireAuth roles={["administrador"]}>
      <main className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
        <h1 className="text-2xl font-bold">Entrenadores</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Alta, datos y tarifas de los entrenadores. Las tarifas se fijan aquí; Carlos las define por entrenador.
          Sin tarifa ni modalidad, el entrenador no genera nómina.
        </p>

        <form
          className="mt-5 flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-4 sm:flex-row sm:flex-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            saveTrainer(
              {
                id: 0,
                userId: userId ? Number(userId) : null,
                name: name.trim(),
                phone: phone.trim(),
                email: email.trim(),
                startDate: startDate || todayISO(),
                active: true,
                payMode,
                hourlyRateCents: payMode === "hourly" && hourlyRate ? Math.round(Number(hourlyRate) * 100) : null,
                weeklyFixedCents: payMode === "weekly" && weeklyFixed ? Math.round(Number(weeklyFixed) * 100) : null,
              },
              actor
            );
            setName("");
            setPhone("");
            setEmail("");
            setStartDate(todayISO());
            setUserId("");
            setPayMode("");
            setHourlyRate("");
            setWeeklyFixed("");
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del entrenador"
            className="flex-1 rounded-lg border border-zinc-700 px-3 py-2"
            required
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Teléfono (WhatsApp)"
            className="rounded-lg border border-zinc-700 px-3 py-2"
          />
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            placeholder="Email"
            className="rounded-lg border border-zinc-700 px-3 py-2"
          />
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            Inicio
            <input
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              type="date"
              className="rounded-lg border border-zinc-700 px-3 py-2"
            />
          </label>
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="rounded-lg border border-zinc-700 px-3 py-2"
          >
            <option value="">Sin cuenta todavía</option>
            {trainerUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} (@{u.username})
              </option>
            ))}
          </select>
          <select
            value={payMode}
            onChange={(e) => setPayMode(e.target.value as TrainerPayMode)}
            className="rounded-lg border border-zinc-700 px-3 py-2"
          >
            <option value="">Sin asignar</option>
            <option value="hourly">Por hora</option>
            <option value="weekly">Semanal fijo</option>
          </select>
          {payMode === "hourly" && (
            <input
              value={hourlyRate}
              onChange={(e) => setHourlyRate(e.target.value)}
              type="number"
              min="0"
              placeholder="Tarifa por hora ($)"
              className="w-40 rounded-lg border border-zinc-700 px-3 py-2"
            />
          )}
          {payMode === "weekly" && (
            <input
              value={weeklyFixed}
              onChange={(e) => setWeeklyFixed(e.target.value)}
              type="number"
              min="0"
              placeholder="Pago semanal fijo ($)"
              className="w-44 rounded-lg border border-zinc-700 px-3 py-2"
            />
          )}
          <button className="w-full rounded-lg bg-zinc-100 px-4 py-2 text-sm text-zinc-900 sm:w-auto">
            Añadir entrenador
          </button>
        </form>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-2">
            {sortedTrainers.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`w-full rounded-xl border p-3 text-left ${
                  selectedId === t.id ? "border-zinc-100 bg-zinc-900" : "border-zinc-800 bg-zinc-900"
                } ${t.active ? "" : "opacity-60"}`}
              >
                <span className="font-medium">{t.name}</span>
                {!t.active && (
                  <span className="ml-2 rounded-full bg-zinc-700 px-2 py-0.5 text-xs font-semibold text-zinc-400">
                    Dado de baja
                  </span>
                )}
                <span className="block text-xs text-zinc-400">
                  {t.phone || "Sin teléfono"} · {t.email || "Sin email"}
                </span>
                <span className="block text-xs text-zinc-400">
                  Desde {t.startDate ? formatDateEs(t.startDate) : "—"} · {t.active ? "Activo" : "Inactivo"}
                </span>
                <span className="block text-xs text-zinc-400">
                  {PAY_MODE_LABEL[t.payMode]} · {rateLabel(t)}
                </span>
              </button>
            ))}
            {sortedTrainers.length === 0 && (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-400">
                Todavía no hay entrenadores registrados.
              </p>
            )}
          </div>

          <div className="md:col-span-2">
            {!selected ? (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-400">
                Selecciona un entrenador para ver su ficha.
              </p>
            ) : (
              <div className="space-y-4">
                <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <div className="flex items-start gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">
                        {selected.name}
                        {!selected.active && (
                          <span className="ml-2 rounded-full bg-zinc-700 px-2 py-0.5 align-middle text-xs font-semibold text-zinc-400">
                            Dado de baja
                          </span>
                        )}
                      </h2>
                      <p className="text-sm text-zinc-400">
                        Tel. {selected.phone || "—"} · {selected.email || "Sin email"}
                      </p>
                      <p className="text-sm text-zinc-400">
                        Desde {selected.startDate ? formatDateEs(selected.startDate) : "—"} ·{" "}
                        {selected.active ? "Activo" : "Inactivo"} · {PAY_MODE_LABEL[selected.payMode]} ·{" "}
                        {rateLabel(selected)}
                      </p>
                    </div>
                    <div className="ml-auto flex shrink-0 flex-col items-end gap-1">
                      {selected.active ? (
                        confirmBaja ? (
                          <>
                            <span className="text-right text-xs text-zinc-400">
                              ¿Dar de baja a {selected.name}? Se conserva su historial.
                            </span>
                            <button
                              onClick={() => {
                                deleteTrainer(selected.id, actor);
                                setConfirmBaja(false);
                              }}
                              className="text-sm text-red-400 hover:underline"
                            >
                              Confirmar baja
                            </button>
                            <button onClick={() => setConfirmBaja(false)} className="text-sm text-zinc-300 hover:underline">
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button onClick={() => setConfirmBaja(true)} className="text-sm text-amber-400 hover:underline">
                            Dar de baja
                          </button>
                        )
                      ) : (
                        <button
                          onClick={() => saveTrainer({ ...selected, active: true }, actor)}
                          className="text-sm text-green-400 hover:underline"
                        >
                          Reactivar
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <h3 className="font-semibold">Editar datos</h3>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="text-sm text-zinc-300">
                      Nombre
                      <input
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                        required
                      />
                    </label>
                    <label className="text-sm text-zinc-300">
                      Teléfono
                      <input
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                      />
                    </label>
                    <label className="text-sm text-zinc-300">
                      Email
                      <input
                        value={emailDraft}
                        onChange={(e) => setEmailDraft(e.target.value)}
                        type="email"
                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                      />
                    </label>
                    <label className="text-sm text-zinc-300">
                      Fecha de inicio
                      <input
                        value={startDateDraft}
                        onChange={(e) => setStartDateDraft(e.target.value)}
                        type="date"
                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                      />
                    </label>
                    <label className="text-sm text-zinc-300 sm:col-span-2">
                      Usuario vinculado
                      <select
                        value={userIdDraft}
                        onChange={(e) => setUserIdDraft(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                      >
                        <option value="">Sin cuenta todavía</option>
                        {trainerUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} (@{u.username})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <button
                      onClick={() => {
                        saveTrainer(
                          {
                            ...selected,
                            name: nameDraft.trim() || selected.name,
                            phone: phoneDraft.trim(),
                            email: emailDraft.trim(),
                            startDate: startDateDraft,
                            userId: userIdDraft ? Number(userIdDraft) : null,
                          },
                          actor
                        );
                        setEditSaved(true);
                      }}
                      className="w-full rounded-lg bg-zinc-100 px-4 py-2 text-sm text-zinc-900 sm:w-auto"
                    >
                      Guardar datos
                    </button>
                    {editSaved && <span className="text-sm text-green-400">Guardado ✓</span>}
                  </div>
                </section>

                <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <h3 className="font-semibold">Tarifa y modalidad</h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    El cambio se aplica desde la fecha indicada y queda registrado en el historial de tarifas.
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="text-sm text-zinc-300">
                      Modalidad
                      <select
                        value={payModeDraft}
                        onChange={(e) => setPayModeDraft(e.target.value as TrainerPayMode)}
                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                      >
                        <option value="">Sin asignar</option>
                        <option value="hourly">Por hora</option>
                        <option value="weekly">Semanal fijo</option>
                      </select>
                    </label>
                    <label className="text-sm text-zinc-300">
                      Fecha de aplicación
                      <input
                        value={effectiveDate}
                        onChange={(e) => setEffectiveDate(e.target.value)}
                        type="date"
                        className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                      />
                    </label>
                    {payModeDraft === "hourly" && (
                      <label className="text-sm text-zinc-300">
                        Tarifa por hora ($)
                        <input
                          value={hourlyDraft}
                          onChange={(e) => setHourlyDraft(e.target.value)}
                          type="number"
                          min="0"
                          className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                        />
                      </label>
                    )}
                    {payModeDraft === "weekly" && (
                      <label className="text-sm text-zinc-300">
                        Pago semanal fijo ($)
                        <input
                          value={weeklyDraft}
                          onChange={(e) => setWeeklyDraft(e.target.value)}
                          type="number"
                          min="0"
                          className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2"
                        />
                      </label>
                    )}
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <button
                      onClick={() => {
                        setTrainerPay(
                          selected.id,
                          {
                            payMode: payModeDraft,
                            hourlyRateCents:
                              payModeDraft === "hourly" && hourlyDraft ? Math.round(Number(hourlyDraft) * 100) : null,
                            weeklyFixedCents:
                              payModeDraft === "weekly" && weeklyDraft ? Math.round(Number(weeklyDraft) * 100) : null,
                            effectiveDate: effectiveDate || todayISO(),
                          },
                          actor
                        );
                        setPaySaved(true);
                      }}
                      className="w-full rounded-lg bg-zinc-100 px-4 py-2 text-sm text-zinc-900 sm:w-auto"
                    >
                      Guardar tarifa
                    </button>
                    {paySaved && <span className="text-sm text-green-400">Guardado ✓</span>}
                  </div>
                </section>

                <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <h3 className="font-semibold">Historial de tarifas</h3>
                  {history.length === 0 ? (
                    <p className="mt-2 text-sm text-zinc-400">Sin cambios de tarifa registrados.</p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-sm">
                      {history.map((h) => (
                        <li key={h.id} className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                          <span>{PAY_MODE_LABEL[h.payMode]}</span>
                          <span>{rateLabelFor(h.payMode, h.hourlyRateCents, h.weeklyFixedCents)}</span>
                          <span className="text-zinc-400">desde {formatDateEs(h.effectiveDate)}</span>
                          <span className="text-zinc-400">· registrado por {h.createdBy || "—"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>

        <section className="mt-6 rounded-xl border border-zinc-800 bg-white p-4 text-zinc-900">
          <h2 className="text-lg font-semibold">QR del gimnasio</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Imprime este código y colócalo en la entrada: los entrenadores lo escanean para fichar.
          </p>
          <div className="mt-4 flex flex-col items-center gap-3 text-center">
            {qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrUrl} alt="Código QR para el fichaje de entrenadores" width={220} height={220} />
            ) : (
              <div className="flex h-[220px] w-[220px] items-center justify-center text-sm text-zinc-500">
                Generando QR…
              </div>
            )}
            <p className="font-semibold">Studio F Functional Fitness — Fichaje de entrenadores</p>
            <p className="text-sm text-zinc-600">{FICHAR_URL}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              {qrUrl && (
                <a
                  href={qrUrl}
                  download="qr-fichaje-studiof.png"
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-center text-sm text-zinc-100"
                >
                  Descargar PNG
                </a>
              )}
              <button
                onClick={() => window.print()}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-900"
              >
                Imprimir
              </button>
            </div>
          </div>
          <p className="mt-4 text-xs text-zinc-600">
            El QR es el mismo para todos; cada entrenador ficha con su propia cuenta. La ubicación se comprueba en
            el teléfono y la hora la valida Carlos al aprobar cada registro.
          </p>
        </section>
      </main>
    </RequireAuth>
  );
}
