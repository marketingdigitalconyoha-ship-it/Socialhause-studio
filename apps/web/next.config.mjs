/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ["@sh/core"],
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
};
