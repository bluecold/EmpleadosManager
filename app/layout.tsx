import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sueldos · Gestión de liquidación interna",
  description:
    "Gestión de empleados, asistencia y liquidación interna de sueldos (PyME Argentina).",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR">
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
