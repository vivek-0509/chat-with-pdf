/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [
    "pdf-parse",
    "@langchain/community",
    "@langchain/qdrant",
    "@qdrant/js-client-rest",
  ],
};

export default nextConfig;
