import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Server actions keep Next's default body limit (1 MB). The spreadsheet upload has its own route,
  // /api/admin/import-preview, which checks the login and size before reading the upload.
};

export default nextConfig;
