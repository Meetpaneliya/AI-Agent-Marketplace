import { NextResponse } from "next/server";
import crypto from "crypto";
import pool from "@/lib/db";
import { verifyAuthHeader } from "@/lib/server-auth";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const listingId = searchParams.get("listingId");
    const auth = verifyAuthHeader(req.headers.get("authorization"));

    if (!listingId) {
      return NextResponse.json(
        { success: false, error: { message: "listingId query parameter is required" } },
        { status: 400 }
      );
    }

    // 1. Fetch published reviews for this listing
    const { rows: reviewRows } = await pool.query(
      `SELECT r.id, r.rating, r.title, r.body, r.is_verified_purchase as "isVerifiedPurchase",
              r.created_at as "createdAt", r.updated_at as "updatedAt",
              r.buyer_id as "buyerId", r.purchase_id as "purchaseId",
              u.name as "buyerName", u.email as "buyerEmail"
       FROM "reviews" r
       LEFT JOIN "users" u ON r.buyer_id = u.id
       WHERE (r.listing_id::text = $1 OR r.listing_id IN (SELECT id FROM "listings" WHERE slug = $1))
         AND r.status = 'published'
       ORDER BY r.created_at DESC`,
      [listingId]
    );

    // 2. Check if current user has purchased and/or reviewed
    let userReview = null;
    let hasPurchased = false;
    let eligiblePurchaseId = null;

    const queryPurchaseIds = searchParams.get("purchaseIds")?.trim();
    const purchaseIdList: string[] = queryPurchaseIds
      ? queryPurchaseIds.split(",").map((s) => s.trim()).filter((s) => s.length > 10)
      : [];

    if (auth?.userId) {
      // Find purchase by buyerId
      const { rows: purchaseRows } = await pool.query(
        `SELECT id FROM "purchases" 
         WHERE buyer_id = $1 
           AND (listing_id::text = $2 OR listing_id IN (SELECT id FROM "listings" WHERE slug = $2))
           AND status = 'completed'
         ORDER BY created_at DESC LIMIT 1`,
        [auth.userId, listingId]
      );

      if (purchaseRows.length > 0) {
        hasPurchased = true;
        eligiblePurchaseId = purchaseRows[0].id;
      }

      // Check existing review
      const found = reviewRows.find((rev) => rev.buyerId === auth.userId);
      if (found) {
        userReview = found;
      }
    }

    // Also check cached purchase IDs if not already identified
    if (!hasPurchased && purchaseIdList.length > 0) {
      const { rows: pRows } = await pool.query(
        `SELECT id, buyer_id FROM "purchases"
         WHERE id = ANY($1::uuid[])
           AND (listing_id::text = $2 OR listing_id IN (SELECT id FROM "listings" WHERE slug = $2))
           AND status = 'completed'
         ORDER BY created_at DESC LIMIT 1`,
        [purchaseIdList, listingId]
      );

      if (pRows.length > 0) {
        hasPurchased = true;
        eligiblePurchaseId = pRows[0].id;
        const found = reviewRows.find((rev) => rev.purchaseId === pRows[0].id || rev.buyerId === pRows[0].buyer_id);
        if (found) {
          userReview = found;
        }
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        reviews: reviewRows.map((r) => ({
          id: r.id,
          rating: r.rating,
          title: r.title,
          body: r.body,
          isVerifiedPurchase: r.isVerifiedPurchase,
          createdAt: r.createdAt,
          buyerName: r.buyerName ? `${r.buyerName.split(" ")[0]} ${r.buyerName.split(" ")[1]?.charAt(0) ? r.buyerName.split(" ")[1].charAt(0) + "." : ""}`.trim() : "Verified Buyer",
        })),
        totalReviews: reviewRows.length,
        hasPurchased,
        eligiblePurchaseId,
        userReview: userReview
          ? {
              id: userReview.id,
              rating: userReview.rating,
              title: userReview.title,
              body: userReview.body,
              createdAt: userReview.createdAt,
            }
          : null,
      },
    });
  } catch (err: any) {
    console.error("GET /api/v1/reviews error:", err);
    return NextResponse.json(
      { success: false, error: { message: err.message || "Failed to load reviews" } },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = verifyAuthHeader(req.headers.get("authorization"));
    const body = await req.json();
    const { listingId, rating, title = "", reviewBody = "", body: altBody = "", purchaseId } = body;
    const content = reviewBody || altBody;

    let buyerId = auth?.userId;
    let finalPurchaseId = purchaseId;

    if (!buyerId && purchaseId) {
      const { rows: pRows } = await pool.query(
        `SELECT buyer_id FROM "purchases" WHERE id = $1 AND status = 'completed' LIMIT 1`,
        [purchaseId]
      );
      if (pRows.length > 0) {
        buyerId = pRows[0].buyer_id;
      }
    }

    if (!buyerId) {
      return NextResponse.json(
        { success: false, error: { message: "Authentication or verified purchase required to submit a review." } },
        { status: 401 }
      );
    }

    const numRating = Number(rating);
    if (!numRating || numRating < 1 || numRating > 5) {
      return NextResponse.json(
        { success: false, error: { message: "Please provide a valid rating between 1 and 5 stars." } },
        { status: 400 }
      );
    }

    if (!listingId) {
      return NextResponse.json(
        { success: false, error: { message: "listingId is required." } },
        { status: 400 }
      );
    }

    // Resolve actual listing UUID
    const { rows: listingRows } = await pool.query(
      `SELECT id, title, seller_id FROM "listings" WHERE id::text = $1 OR slug = $1 LIMIT 1`,
      [listingId]
    );

    if (listingRows.length === 0) {
      return NextResponse.json(
        { success: false, error: { message: "Agent listing not found." } },
        { status: 404 }
      );
    }

    const resolvedListingId = listingRows[0].id;

    // Verify buyer purchase
    if (!finalPurchaseId) {
      const { rows: pRows } = await pool.query(
        `SELECT id FROM "purchases" 
         WHERE buyer_id = $1 AND listing_id = $2 AND status = 'completed'
         ORDER BY created_at DESC LIMIT 1`,
        [buyerId, resolvedListingId]
      );
      if (pRows.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: {
              message: "Only verified buyers who have purchased this agent can leave a review.",
            },
          },
          { status: 403 }
        );
      }
      finalPurchaseId = pRows[0].id;
    }

    // Check if an existing review exists for this buyer & listing
    const { rows: existingReviews } = await pool.query(
      `SELECT id FROM "reviews" WHERE (buyer_id = $1 OR purchase_id = $2) AND listing_id = $3 LIMIT 1`,
      [buyerId, finalPurchaseId, resolvedListingId]
    );

    let reviewId: string;
    if (existingReviews.length > 0) {
      // Update existing review
      reviewId = existingReviews[0].id;
      await pool.query(
        `UPDATE "reviews" 
         SET rating = $1, title = $2, body = $3, updated_at = NOW()
         WHERE id = $4`,
        [numRating, title.trim(), content.trim(), reviewId]
      );
    } else {
      // Create new review
      reviewId = crypto.randomUUID();
      await pool.query(
        `INSERT INTO "reviews" 
         (id, purchase_id, buyer_id, listing_id, rating, title, body, is_verified_purchase, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true, 'published', NOW(), NOW())`,
        [reviewId, finalPurchaseId, buyerId, resolvedListingId, numRating, title.trim(), content.trim()]
      );
    }

    // Recalculate average rating & total reviews for the listing
    const { rows: statsRows } = await pool.query(
      `SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0) as "avgRating",
              COUNT(*)::integer as "totalReviews"
       FROM "reviews"
       WHERE listing_id = $1 AND status = 'published'`,
      [resolvedListingId]
    );

    const newAvgRating = Number(statsRows[0]?.avgRating) || numRating;
    const newTotalReviews = Number(statsRows[0]?.totalReviews) || 1;

    await pool.query(
      `UPDATE "listings" 
       SET avg_rating = $1, total_reviews = $2, updated_at = NOW()
       WHERE id = $3`,
      [newAvgRating, newTotalReviews, resolvedListingId]
    );

    return NextResponse.json({
      success: true,
      data: {
        review: {
          id: reviewId,
          rating: numRating,
          title,
          body: content,
          updatedAt: new Date().toISOString(),
        },
        newAvgRating,
        newTotalReviews,
      },
    });
  } catch (err: any) {
    console.error("POST /api/v1/reviews error:", err);
    return NextResponse.json(
      { success: false, error: { message: err.message || "Failed to submit review" } },
      { status: 500 }
    );
  }
}
