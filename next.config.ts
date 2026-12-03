import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // large enough for the spreadsheet upload on the Admin page (the current file is ~13 MB)
    serverActions: { bodySizeLimit: "50mb" },
  },
};

export default nextConfig;
