"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGym } from "@/lib/store";
import { Logo } from "./Logo";

const NAV_ADMIN = [
  { href: "/", label: "Hoy" },
  { href: "/clases", label: "Clases" },
  { href: "/entrenadores", label: "Entrenadores" },
  { href: "/nomina", label: "Nómina" },
  { href: "/fichar", label: "Fichar" },
  { href: "/asistencia-clientes", label: "Asistencia" },
  { href: "/pagos", label: "Pagos" },
  { href: "/rutinas", label: "Rutinas" },
  { href: "/ejercicios", label: "Ejercicios" },
  { href: "/clientes", label: "Clientes" },
  { href: "/accesos", label: "Accesos" },
  { href: "/ajustes", label: "Ajustes" },
];

const NAV_TRAINER = [
  { href: "/", label: "Hoy" },
  { href: "/mi-panel", label: "Mi panel" },
  { href: "/fichar", label: "Fichar" },
  { href: "/asistencia-clientes", label: "Asistencia" },
  { href: "/clases", label: "Clases" },
  { href: "/rutinas", label: "Rutinas" },
  { href: "/ejercicios", label: "Ejercicios" },
  { href: "/clientes", label: "Clientes" },
];

const NAV_CLIENT = [{ href: "/portal", label: "Mi portal" }];

export function Header() {
  const { currentUser, logout, mode, syncStatus } = useGym();
  const pathname = usePathname();
  const nav =
    currentUser?.role === "administrador" ? NAV_ADMIN : currentUser?.role === "entrenador" ? NAV_TRAINER : NAV_CLIENT;
  const connected =
    mode === "supabase" &&
    !syncStatus.usingSeed &&
    !syncStatus.loadErrors.some((t) => t !== "settings");
  // La tabla settings puede faltar (migración pendiente) sin que eso signifique
  // que el dispositivo no ve la base compartida: clientes, clases y pagos sí se comparten.

  return (
    <header className="sticky top-0 z-10 border-b border-zinc-800 bg-black/95 backdrop-blur">
      <div className="mx-auto max-w-6xl px-3 py-2 sm:px-4 sm:py-3">
        <div className="flex items-center gap-2 sm:gap-3">
          <Link href={currentUser?.role === "cliente" ? "/portal" : "/"} className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Logo size="sm" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-base font-bold text-zinc-100">Gestión del Gym</span>
              <span className="block truncate text-xs text-zinc-400">Studio Functional Fitness</span>
            </span>
          </Link>
          {currentUser && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <span className="hidden text-xs text-zinc-400 md:block">
                {currentUser.name} · {currentUser.role}
              </span>
              <span className={connected ? "text-xs font-medium text-green-400" : "text-xs font-medium text-amber-400"}>
                {connected ? "● Base compartida" : "● Datos locales"}
              </span>
              <button
                onClick={logout}
                className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800"
              >
                Salir
              </button>
            </div>
          )}
        </div>
        {currentUser && (
          <nav className="mt-2 flex gap-1 overflow-x-auto whitespace-nowrap pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center rounded-lg px-3 py-2.5 text-sm font-medium ${
                  pathname === item.href ? "bg-zinc-100 text-zinc-900" : "text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}
