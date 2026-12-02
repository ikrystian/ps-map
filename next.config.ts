import withBundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";
import os from "node:os";

// Liczba workerów builda ("Collecting page data" / "Generating static pages").
// Domyślnie Next bierze `liczba CPU - 1`, a na serwerze z wieloma rdzeniami to kilkanaście
// procesów, z których każdy ładuje bundle serwera — razem z procesem Turbopacka (~4-5 GB)
// build przekraczał 8 GB i był zabijany przez OOM killera. Generowanie stron zajmuje ~1 s,
// więc więcej niż kilka workerów nic nie przyspiesza, a tylko zjada pamięć.
// Wartość można wymusić zmienną NEXT_BUILD_CPUS.
const getOptimalBuildCPUs = () => {
  const fromEnv = parseInt(process.env.NEXT_BUILD_CPUS ?? "", 10);
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv;
  }
  const totalMemGB = os.totalmem() / (1024 * 1024 * 1024);

  if (totalMemGB < 4) {
    return 1;
  } else if (totalMemGB < 16) {
    return 2;
  }
  return 4;
};

const nextConfig: NextConfig = {
  // Pozwala skierować `next build` do osobnego katalogu (np. .next-build),
  // żeby atomowo podmienić go z `.next` po zakończeniu builda — patrz scripts/deploy.sh.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  allowedDevOrigins: ["ps-dev.com.pl", "team.studio-ai.com.pl", "rejestracja.prostasprawa.pl", "stage.prostasprawa.pl", "prostasprawa.pl", "185.193.112.207", "localhost", "*"],
  env: {
    ENV: process.env.ENV || "local",
    DEPLOY_TIME: process.env.DEPLOY_TIME || "",
    // Wartość wpiekana w bundle przy `next build` — klucz cache migawki
    // linków na /mapa-strony (lib/site-map.ts), więc każdy build ją odświeża.
    BUILD_TIME: new Date().toISOString(),
  },
  images: {
    // 90 — okładka profilu eksperta (pełna szerokość ekranu, 75 daje widoczne artefakty)
    qualities: [75, 90],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "fastly.picsum.photos",
      },
      {
        protocol: "https",
        hostname: "picsum.photos",
      },
      {
        protocol: "https",
        hostname: "cdn.jsdelivr.net",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "http",
        hostname: "localhost",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
      }
    ],
  },
  typescript: {
    // Enable type checking during build to catch errors before production
    ignoreBuildErrors: true,
  },
  // Bez nagłówka X-Powered-By: Next.js — nie zdradzamy stacku
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Przeglądarka ignoruje HSTS przesłany po HTTP, więc lokalny dev na http:// działa bez zmian.
          // Bez includeSubDomains — nie wszystkie subdomeny prostasprawa.pl muszą mieć HTTPS.
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          // SAMEORIGIN, bo własne podglądy PDF (panel eksperta) osadzamy w iframe z tego samego originu
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Pełny URL tylko w obrębie serwisu; na zewnątrz sam origin (osadzenia YouTube go wymagają)
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Obrazki z public/images nie mają hasha w nazwie, więc TTL to 1 dzień:
        // podmiana pliku pod tą samą nazwą dotrze do użytkowników najpóźniej po dobie.
        source: "/images/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/faq",
        destination: "/pomoc",
        permanent: true,
      },
      {
        source: "/jak-to-dziala",
        destination: "/",
        permanent: true,
      },
    ];
  },
  // Paczki ładowane w runtime z node_modules zamiast bundlowane przez Turbopack.
  // googleapis to ~200 MB kodu (setki klientów API) — bundlowanie go windowało pamięć builda.
  // Wszystkie poniższe są importowane wyłącznie po stronie serwera (route handlers / lib).
  serverExternalPackages: [
    "socket.io",
    "@libsql/client",
    "@prisma/adapter-libsql",
    "googleapis",
    "google-auth-library",
    "googleapis-common",
    "@google-cloud/storage",
    "pdf-lib",
    "@pdf-lib/fontkit",
    "nodemailer",
  ],
  experimental: {
    webpackMemoryOptimizations: true,
    cpus: getOptimalBuildCPUs(),
    optimizePackageImports: [
      "lucide-react",
      "@tabler/icons-react",
      "date-fns",
      "goey-toast",
    ],
  },
};

export default withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
})(nextConfig);

