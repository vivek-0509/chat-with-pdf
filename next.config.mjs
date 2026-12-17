/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [
    "pdf-parse",
    "@langchain/community",
  ],
};

export default nextConfig;
