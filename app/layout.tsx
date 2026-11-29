import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GymProvider } from "@/lib/store";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: "Gestión del Gym — Studio Functional Fitness",
  description: "Clientes, clases, pagos, rutinas y ejercicios de Studio Functional Fitness.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon-512.png",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Studio F",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-black text-zinc-100">
        <GymProvider>
          <Header />
          {children}
          <footer className="mx-auto max-w-6xl px-3 pb-8 pt-6 text-center text-xs text-zinc-500 sm:px-4">
            Studio Functional Fitness · Gestión del Gym
          </footer>
        </GymProvider>
      </body>
    </html>
  );
}
