"use client";

import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/Login";
import { useGym } from "@/lib/store";
import { Member, ProgressEntry } from "@/lib/types";
import { formatMXN, formatDateEs, todayISO } from "@/lib/utils";

const GOAL_OPTIONS = ["Hyrox", "Fuerza", "Cardiovascular", "Spinning", "General"];
const MEMBERSHIP_OPTIONS: { value: Member["membershipType"]; label: string }[] = [
  { value: "", label: "Tipo de membresía…" },
  { value: "HYROX", label: "HYROX" },
  { value: "Spinning", label: "Spinning" },
  { value: "HYROX + Spinning", label: "HYROX + Spinning" },
];

export default function ClientesPage() {
  const { data, saveMember, deleteMember, saveProgress, deleteProgress, currentUser } = useGym();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [goal, setGoal] = useState("Hyrox");
  const [membership, setMembership] = useState<Member["membershipType"]>("");
  const [weight, setWeight] = useState("");
  const [note, setNote] = useState("");
  // Datos de cobro del formulario de alta (administrador y entrenador).
  const [fee, setFee] = useState("");
  const [payDay, setPayDay] = useState("");
  const [modality, setModality] = useState("");

  const isAdmin = currentUser?.role === "administrador";
  const [onlyPending, setOnlyPending] = useState(false);
  const hasPending = (id: number) => data.payments.some((p) => p.memberId === id && !p.paidDate);
  const selected = data.members.find((m) => m.id === selectedId) || null;
  const activeRoutine = selected
    ? data.assignments.find((a) => a.memberId === selected.id && a.active)
    : null;
  const routine = activeRoutine ? data.routines.find((r) => r.id === activeRoutine.routineId) : null;
  const progress = selected ? data.progress.filter((p) => p.memberId === selected.id).sort((a, b) => a.date.localeCompare(b.date)) : [];
  const payments = selected ? data.payments.filter((p) => p.memberId === selected.id) : [];
  // Mensualidad del mes en curso (solo estado, sin importes): lo que ven los entrenadores.
  const currentMonth = todayISO().slice(0, 7);
  const monthlyPayment = payments.find((p) => p.dueDate.slice(0, 7) === currentMonth);
  const monthlyPaid = monthlyPayment ? Boolean(monthlyPayment.paidDate) : false;
  // Borradores de "Editar datos" de la ficha seleccionada
  // (administrador y entrenador: nombre, teléfono, objetivo, tipo de
  // membresía, cuota mensual, día de pago y tipo de pago / modalidad).
  const [nameDraft, setNameDraft] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [goalDraft, setGoalDraft] = useState("Hyrox");
  const [membershipDraft, setMembershipDraft] = useState<Member["membershipType"]>("");
  const [feeDraft, setFeeDraft] = useState("");
  const [dayDraft, setDayDraft] = useState("");
  const [modalityDraft, setModalityDraft] = useState("");
  const [editSaved, setEditSaved] = useState(false);
  useEffect(() => {
    setNameDraft(selected?.name ?? "");
    setPhoneDraft(selected?.phone ?? "");
    setGoalDraft(selected?.goal ?? "Hyrox");
    setMembershipDraft(selected?.membershipType ?? "");
    setFeeDraft(selected?.monthlyFeeCents ? String(selected.monthlyFeeCents / 100) : "");
    setDayDraft(selected?.paymentDay ? String(selected.paymentDay) : "");
    setModalityDraft(selected?.modality ?? "");
    setEditSaved(false);
  }, [selected?.id]);
  useEffect(() => {
    setEditSaved(false);
  }, [nameDraft, phoneDraft, goalDraft, membershipDraft, feeDraft, dayDraft, modalityDraft]);

  return (
    <RequireAuth roles={["administrador", "entrenador"]}>
      <main className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
        <h1 className="text-2xl font-bold">Clientes</h1>
        <p className="mt-1 text-sm text-zinc-400">{isAdmin ? "Ficha completa, rutina actual, pagos y evolución de peso." : "Ficha completa, rutina actual, mensualidad y evolución de peso."}</p>

        <form
          className="mt-5 flex flex-col sm:flex-row sm:flex-wrap gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            saveMember({ id: 0, name: name.trim(), phone: phone.trim(), email: "", plan: "Mensual", goal, startDate: todayISO(), status: "activo", notes: "", monthlyFeeCents: fee ? Math.round(Number(fee) * 100) : undefined, paymentDay: payDay ? Number(payDay) : null, modality: modality.trim(), membershipType: membership } as Member);
            setName(""); setPhone(""); setFee(""); setPayDay(""); setModality(""); setMembership("");
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del cliente" className="flex-1 rounded-lg border border-zinc-700 px-3 py-2" required />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Teléfono (WhatsApp)" className="rounded-lg border border-zinc-700 px-3 py-2" />
          <select value={goal} onChange={(e) => setGoal(e.target.value)} className="rounded-lg border border-zinc-700 px-3 py-2">
            {GOAL_OPTIONS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <select value={membership} onChange={(e) => setMembership(e.target.value as Member["membershipType"])} className="rounded-lg border border-zinc-700 px-3 py-2">
            {MEMBERSHIP_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <input value={fee} onChange={(e) => setFee(e.target.value)} type="number" min="0" placeholder="Cuota mensual ($)" className="w-36 rounded-lg border border-zinc-700 px-3 py-2" />
          <input value={payDay} onChange={(e) => setPayDay(e.target.value)} type="number" min="1" max="31" placeholder="Día de pago" className="w-28 rounded-lg border border-zinc-700 px-3 py-2" />
          <input value={modality} onChange={(e) => setModality(e.target.value)} placeholder="Tipo de pago / Modalidad" className="w-44 rounded-lg border border-zinc-700 px-3 py-2" />
          <button className="rounded-lg bg-zinc-100 px-4 py-2 text-sm text-zinc-900">Añadir cliente</button>
        </form>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-2">
            {isAdmin && (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-sm">
                <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
                Solo pendientes por cobrar
              </label>
            )}
            {[...data.members]
              .filter((m) => !onlyPending || hasPending(m.id))
              .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === "activo" ? -1 : 1))
              .map((m) => (
                <button key={m.id} onClick={() => setSelectedId(m.id)} className={`w-full rounded-xl border p-3 text-left ${selectedId === m.id ? "border-zinc-100 bg-zinc-900" : "border-zinc-800 bg-zinc-900"} ${m.status !== "activo" ? "opacity-60" : ""}`}>
                  <span className="font-medium">{m.name}</span>
                  {m.membershipType && (
                    <span className="ml-2 rounded-full bg-blue-900/50 px-2 py-0.5 text-xs font-semibold text-blue-300">{m.membershipType}</span>
                  )}
                  {m.status !== "activo" && (
                    <span className="ml-2 rounded-full bg-zinc-700 px-2 py-0.5 text-xs font-semibold text-zinc-400">Dado de baja</span>
                  )}
                  <span className="block text-xs text-zinc-400">{m.plan} · {m.goal} · {m.status}{isAdmin && m.monthlyFeeCents ? ` · ${formatMXN(m.monthlyFeeCents)}` : ""}</span>
                </button>
              ))}
          </div>
          <div className="md:col-span-2">
            {!selected ? (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-400">Selecciona un cliente para ver su ficha.</p>
            ) : (
              <div className="space-y-4">
                <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <div className="flex items-start gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">
                        {selected.name}
                        {selected.membershipType && (
                          <span className="ml-2 rounded-full bg-blue-900/50 px-2 py-0.5 align-middle text-xs font-semibold text-blue-300">{selected.membershipType}</span>
                        )}
                        {selected.status !== "activo" && (
                          <span className="ml-2 rounded-full bg-zinc-700 px-2 py-0.5 align-middle text-xs font-semibold text-zinc-400">Dado de baja</span>
                        )}
                      </h2>
                      <p className="text-sm text-zinc-400">Tel. {selected.phone || "—"} · Plan {selected.plan} · Objetivo {selected.goal}{selected.membershipType ? ` · Membresía ${selected.membershipType}` : ""}</p>
                      <p className="text-sm text-zinc-400">Desde {formatDateEs(selected.startDate)} · {selected.status}</p>
                    </div>
                    {isAdmin && (
                      <div className="ml-auto flex flex-col items-end gap-1">
                        <button
                          onClick={() => saveMember({ ...selected, status: selected.status === "activo" ? "inactivo" : "activo" })}
                          className="text-sm text-amber-400 hover:underline"
                        >
                          {selected.status === "activo" ? "Dar de baja" : "Reactivar"}
                        </button>
                        <button onClick={() => { deleteMember(selected.id); setSelectedId(null); }} className="text-sm text-red-400 hover:underline">Eliminar cliente</button>
                      </div>
                    )}
                  </div>
                  <p className="mt-2 text-sm"><strong>Rutina actual:</strong> {routine ? routine.name : "Sin rutina asignada"}</p>
                  {routine && (
                    <ul className="mt-1 text-sm text-zinc-300">
                      {routine.days.map((d) => (
                        <li key={d.id}>{d.title} — {d.exercises.map((e) => e.exerciseName).join(", ") || "sin ejercicios"}</li>
                      ))}
                    </ul>
                  )}
                  {isAdmin ? (
                    <>
                      <p className="mt-2 text-sm"><strong>Pagos:</strong></p>
                      <ul className="text-sm text-zinc-300">
                        {payments.map((p) => (
                          <li key={p.id}>{p.concept} · {formatMXN(p.amountCents)} · vence {formatDateEs(p.dueDate)} · {p.paidDate ? `pagado ${formatDateEs(p.paidDate)}` : "pendiente"}</li>
                        ))}
                        {payments.length === 0 && <li className="text-zinc-400">Sin pagos.</li>}
                      </ul>
                    </>
                  ) : (
                    <p className="mt-2 text-sm">
                      <strong>Mensualidad:</strong>{" "}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${monthlyPaid ? "bg-green-900/50 text-green-400" : "bg-amber-900/50 text-amber-300"}`}>
                        {monthlyPaid ? "Pagada" : "Pendiente"}
                      </span>
                    </p>
                  )}
                </section>

                <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <h3 className="font-semibold">Editar datos</h3>
                  <p className="mt-1 text-xs text-zinc-400">Administrador y entrenador pueden editar estos datos. La lista de pagos con importes sigue siendo solo del administrador; aquí la cuota solo se ve dentro de este formulario.</p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="text-sm text-zinc-300">
                      Nombre
                      <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2" required />
                    </label>
                    <label className="text-sm text-zinc-300">
                      Teléfono
                      <input value={phoneDraft} onChange={(e) => setPhoneDraft(e.target.value)} className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2" />
                    </label>
                    <label className="text-sm text-zinc-300">
                      Objetivo
                      <select value={goalDraft} onChange={(e) => setGoalDraft(e.target.value)} className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2">
                        {GOAL_OPTIONS.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm text-zinc-300">
                      Tipo de membresía
                      <select value={membershipDraft} onChange={(e) => setMembershipDraft(e.target.value as Member["membershipType"])} className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2">
                        {MEMBERSHIP_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm text-zinc-300">
                      Cuota mensual ($)
                      <input value={feeDraft} onChange={(e) => setFeeDraft(e.target.value)} type="number" min="0" placeholder="550" className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2" />
                    </label>
                    <label className="text-sm text-zinc-300">
                      Día de pago
                      <input value={dayDraft} onChange={(e) => setDayDraft(e.target.value)} type="number" min="1" max="31" placeholder="4" className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2" />
                    </label>
                    <label className="text-sm text-zinc-300 sm:col-span-2">
                      Tipo de pago / Modalidad
                      <input value={modalityDraft} onChange={(e) => setModalityDraft(e.target.value)} placeholder="1 persona" className="mt-1 block w-full rounded-lg border border-zinc-700 px-3 py-2" />
                    </label>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <button
                      onClick={() => {
                        saveMember({ ...selected, name: nameDraft.trim() || selected.name, phone: phoneDraft.trim(), goal: goalDraft, membershipType: membershipDraft, monthlyFeeCents: feeDraft ? Math.round(Number(feeDraft) * 100) : undefined, paymentDay: dayDraft ? Number(dayDraft) : null, modality: modalityDraft.trim() });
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
                  <h3 className="font-semibold">Evolución de peso / progreso</h3>
                  <form
                    className="mt-3 flex flex-col sm:flex-row sm:flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveProgress({ id: 0, memberId: selected.id, date: todayISO(), weight, bodyFat: "", note } as ProgressEntry);
                      setWeight(""); setNote("");
                    }}
                  >
                    <input value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Peso (kg)" className="w-28 rounded-lg border border-zinc-700 px-3 py-2" />
                    <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota" className="flex-1 rounded-lg border border-zinc-700 px-3 py-2" />
                    <button className="rounded-lg bg-zinc-100 px-4 py-2 text-sm text-zinc-900">Registrar</button>
                  </form>
                  <ul className="mt-3 space-y-1 text-sm">
                    {progress.map((p) => (
                      <li key={p.id} className="flex flex-col gap-2 sm:flex-row">
                        <span>{formatDateEs(p.date)}</span>
                        <span>{p.weight ? `${p.weight} kg` : ""}</span>
                        <span className="text-zinc-400">{p.note}</span>
                        <button onClick={() => deleteProgress(p.id)} className="ml-auto text-xs text-red-400 hover:underline">Eliminar</button>
                      </li>
                    ))}
                    {progress.length === 0 && <li className="text-zinc-400">Sin registros de progreso todavía.</li>}
                  </ul>
                </section>
              </div>
            )}
          </div>
        </div>
      </main>
    </RequireAuth>
  );
}
