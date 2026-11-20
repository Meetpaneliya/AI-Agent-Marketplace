import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { verifyAuthHeader } from "@/lib/server-auth";

export async function GET(req: Request) {
  try {
    const authUser = verifyAuthHeader(req.headers.get("authorization"));
    const { searchParams } = new URL(req.url);
    const queryEmail = searchParams.get("email")?.trim().toLowerCase();
    const queryPurchaseIds = searchParams.get("purchaseIds")?.trim();

    let buyerIds: string[] = [];

    if (authUser?.userId) {
      buyerIds.push(authUser.userId);
    }

    if (queryEmail) {
      const { rows: uRows } = await pool.query(
        `SELECT id FROM "users" WHERE LOWER(email) = LOWER($1) LIMIT 5`,
        [queryEmail]
      );
      uRows.forEach((r) => {
        if (!buyerIds.includes(r.id)) buyerIds.push(r.id);
      });
    }

    // Parse purchase IDs from query (e.g. guest or local device cached purchases)
    const purchaseIdList: string[] = queryPurchaseIds
      ? queryPurchaseIds.split(",").map((s) => s.trim()).filter((s) => s.length > 10)
      : [];

    const isAdmin = authUser?.role === "ADMIN";

    let querySql = `
      SELECT p.id, p.amount, p.currency, p.license_type, p.payment_gateway,
             p.gateway_payment_id, p.status, p.download_count, p.created_at,
             l.id as "listingId", l.title as "listingTitle", l.slug as "listingSlug",
             l.price_amount as "listingPrice", l.image_url as "listingImageUrl", c.name as "category",
             u.name as "sellerName",
             rev.id as "reviewId", rev.rating as "reviewRating", rev.title as "reviewTitle",
             rev.body as "reviewBody", rev.created_at as "reviewedAt"
      FROM "purchases" p
      LEFT JOIN "listings" l ON p.listing_id = l.id
      LEFT JOIN "categories" c ON l.category_id = c.id
      LEFT JOIN "users" u ON p.seller_id = u.id
      LEFT JOIN "reviews" rev ON (p.id = rev.purchase_id OR (p.buyer_id = rev.buyer_id AND p.listing_id = rev.listing_id))
    `;

    const queryParams: any[] = [];
    const whereConditions: string[] = [];

    if (buyerIds.length > 0) {
      queryParams.push(buyerIds);
      whereConditions.push(`p.buyer_id = ANY($${queryParams.length}::uuid[])`);
    }

    if (purchaseIdList.length > 0) {
      queryParams.push(purchaseIdList);
      whereConditions.push(`p.id = ANY($${queryParams.length}::uuid[])`);
    }

    if (whereConditions.length > 0) {
      querySql += ` WHERE (${whereConditions.join(" OR ")})`;
    } else if (isAdmin) {
      // Admin without specific user filter sees all store purchases
    } else {
      // If no auth and no purchase IDs found, return empty
      return NextResponse.json({
        success: true,
        data: { purchases: [] },
      });
    }

    querySql += ` ORDER BY p.created_at DESC`;

    const { rows } = await pool.query(querySql, queryParams);

    const purchases = rows.map((r) => ({
      id: r.id,
      amount: Number(r.amount),
      currency: r.currency,
      licenseType: r.license_type,
      paymentGateway: r.payment_gateway,
      paymentId: r.gateway_payment_id,
      status: r.status,
      downloadCount: r.download_count,
      purchasedAt: r.created_at,
      downloadUrl: `/api/v1/downloads/${r.id}`,
      listing: {
        id: r.listingId,
        title: r.listingTitle,
        slug: r.listingSlug,
        category: r.category || "General",
        sellerName: r.sellerName || "Creator",
        imageUrl: r.listingImageUrl || null,
      },
      review: r.reviewId
        ? {
            id: r.reviewId,
            rating: Number(r.reviewRating),
            title: r.reviewTitle,
            body: r.reviewBody,
            reviewedAt: r.reviewedAt,
          }
        : null,
    }));

    return NextResponse.json({
      success: true,
      data: { purchases },
    });
  } catch (error: any) {
    console.error("Error fetching purchases:", error);
    return NextResponse.json(
      { success: false, error: { message: error.message || "Failed to load purchases" } },
      { status: 500 }
    );
  }
}
