import type { MetadataRoute } from "next";
import pool from "@/lib/db";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://agentstore.ai";
  const now = new Date();

  // Core static public pages
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/agents`,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 0.95,
    },
    {
      url: `${baseUrl}/categories`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.85,
    },
  ];

  let agentRoutes: MetadataRoute.Sitemap = [];
  try {
    const { rows } = await pool.query(
      `SELECT slug, updated_at FROM "listings" WHERE status::text IN ('published', 'PUBLISHED')`
    );
    agentRoutes = rows.map((agent) => ({
      url: `${baseUrl}/agents/${agent.slug}`,
      lastModified: agent.updated_at ? new Date(agent.updated_at) : now,
      changeFrequency: "daily",
      priority: 0.8,
    }));
  } catch (err) {
    console.error("Error generating agent sitemap:", err);
  }

  return [...staticRoutes, ...agentRoutes];
}

