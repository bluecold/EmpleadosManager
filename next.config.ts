import { execSync } from "node:child_process";
import type { NextConfig } from "next";

/** Commit publicado: lo informa Vercel; en la PC se lee de git. */
function commitSha() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

function appVersion() {
  const date = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
    hour12: false,
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
  return [date, commitSha().slice(0, 7), process.env.VERCEL ? "" : "local"]
    .filter(Boolean)
    .join(" · ");
}

// Se guarda en el entorno para que todos los procesos del build usen el mismo valor.
const version = (process.env.NEXT_PUBLIC_APP_VERSION ??= appVersion());

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: version },
  // Prisma y @react-pdf corren en runtime Node.js de Vercel, no en Edge.
  serverExternalPackages: ["@prisma/client"],
  experimental: {
    // Permite subir certificados PDF/imágenes de hasta 5 MB vía Server Actions.
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
