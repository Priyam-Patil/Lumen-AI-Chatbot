import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.LUMEN_VERIFICATION_BUILD ? { distDir: ".next-verification" } : {}),
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/attachments": ["./node_modules/pdfjs-dist/standard_fonts/**/*"],
  },
};

export default nextConfig;
