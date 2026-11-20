import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { verifyAuthHeader } from "@/lib/server-auth";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = verifyAuthHeader(req.headers.get("authorization"));
    if (!auth) {
      return NextResponse.json(
        { success: false, error: { message: "Authentication required" } },
        { status: 401 }
      );
    }

    const { id } = await params;
    const body = await req.json();

    const { rows } = await pool.query(
      `SELECT id, seller_id, status FROM "listings" WHERE id = $1 LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: { message: "Listing not found" } },
        { status: 404 }
      );
    }

    const existing = rows[0];
    if (existing.seller_id !== auth.userId && auth.role !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: { message: "Unauthorized to update this listing" } },
        { status: 403 }
      );
    }

    // Determine status: if it was PUBLISHED, modifying it moves it to pending_review for safety
    const newStatus =
      existing.status === "published" || existing.status === "PUBLISHED"
        ? "pending_review"
        : (body.status ? body.status.toLowerCase() : existing.status);

    const isSub = body.pricingModel === "subscription";

    await pool.query(
      `UPDATE "listings" 
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           usage_description = COALESCE($3, usage_description),
           setup_guide = COALESCE($4, setup_guide),
           price_amount = COALESCE($5, price_amount),
           subscription_price = $6,
           status = $7,
           image_url = COALESCE($8, image_url),
           video_url = COALESCE($9, video_url),
           updated_at = NOW()
       WHERE id = $10`,
      [
        body.title?.trim() || null,
        body.description?.trim() || null,
        body.tagline?.trim() || null,
        body.setupGuide?.trim() || null,
        body.price !== undefined ? body.price : null,
        isSub ? body.price : null,
        newStatus,
        body.imageUrl !== undefined ? body.imageUrl?.trim() || null : null,
        body.videoUrl !== undefined ? body.videoUrl?.trim() || null : null,
        id,
      ]
    );

    return NextResponse.json({
      success: true,
      data: {
        listing: {
          id,
          ...body,
          status: newStatus,
          updatedAt: new Date().toISOString(),
        },
      },
    });
  } catch (err: any) {
    console.error("PUT /api/v1/agents/[id] error:", err);
    return NextResponse.json(
      { success: false, error: { message: err.message || "Failed to update listing" } },
      { status: 500 }
    );
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { rows } = await pool.query(
      `SELECT l.id, l.title, l.slug, l.description, l.usage_description as tagline,
              l.setup_guide as "setupGuide", l.required_api_keys as "requiredKeys",
              c.name as category, c.slug as "categorySlug",
              l.price_amount as price, l.subscription_price,
              l.total_sales as "totalSales", l.avg_rating as "avgRating",
              l.total_reviews as "totalReviews", l.status, l.featured,
              l.current_version as "currentVersion",
              l.image_url as "imageUrl", l.video_url as "videoUrl",
              u.name as "sellerName", u.email as "sellerEmail",
              u.seller_verified as "sellerVerified"
       FROM "listings" l
       LEFT JOIN "categories" c ON l.category_id = c.id
       LEFT JOIN "users" u ON l.seller_id = u.id
       WHERE (l.id::text = $1 OR l.slug = $1)
       LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: { message: "Agent not found" } }, { status: 404 });
    }

    const r = rows[0];
    const agent = {
      id: r.id,
      title: r.title,
      slug: r.slug,
      tagline: r.tagline || r.description?.slice(0, 140),
      description: r.description,
      category: r.category || "General",
      categorySlug: r.categorySlug || (r.category || "General").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      platform: "n8n",
      platformSlug: "n8n",
      difficulty: "Intermediate",
      setupTimeMinutes: 15,
      price: Number(r.price),
      pricingModel: r.subscription_price ? "subscription" : "one_time",
      rating: Number(r.avgRating) || 5.0,
      reviewsCount: Number(r.totalReviews) || 0,
      salesCount: Number(r.totalSales) || 0,
      featured: Boolean(r.featured),
      trending: false,
      imageUrl: r.imageUrl || null,
      videoUrl: r.videoUrl || null,
      version: r.currentVersion || "v1.0.0",
      updatedAt: "Recently",
      seller: {
        name: r.sellerName || "Creator",
        handle: "@" + (r.sellerName || "creator").toLowerCase().replace(/[^a-z0-9]/g, "_"),
        verified: Boolean(r.sellerVerified ?? true),
        rating: 5.0,
        salesCount: Number(r.totalSales) || 0,
        joinedDate: "2024",
      },
      features: [
        "Autonomous workflow orchestration",
        "Pre-configured webhook integrations",
        "Production-tested template",
      ],
      prerequisites: r.requiredKeys
        ? (Array.isArray(r.requiredKeys) ? r.requiredKeys : String(r.requiredKeys).split(",").map((s: string) => s.trim()).filter(Boolean))
        : ["n8n workspace account"],
      tags: [(r.category || "Sales & CRM").toLowerCase(), "n8n", "automation"],
      demoType: "interactive",
    };

    return NextResponse.json({ success: true, data: { agent } });
  } catch (err: any) {
    console.error("GET /api/v1/agents/[id] error:", err);
    return NextResponse.json({ success: false, error: { message: err.message || "Failed to fetch agent" } }, { status: 500 });
  }
}
