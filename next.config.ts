import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
