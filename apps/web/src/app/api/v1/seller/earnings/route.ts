import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { verifyAuthHeader } from "@/lib/server-auth";

export async function GET(req: Request) {
  try {
    const auth = verifyAuthHeader(req.headers.get("authorization"));
    if (!auth) {
      return NextResponse.json(
        { success: false, error: { message: "Unauthorized" } },
        { status: 401 }
      );
    }

    // Query seller financial totals from purchases
    const { rows: statsRows } = await pool.query(
      `SELECT 
        COUNT(p.id) as "totalSalesCount",
        COALESCE(SUM(p.amount), 0) as "grossRevenue",
        COALESCE(SUM(p.platform_commission), 0) as "platformCommission",
        COALESCE(SUM(p.seller_earnings), 0) as "netEarnings"
       FROM "purchases" p
       WHERE p.seller_id = $1 AND p.status = 'completed'`,
      [auth.userId]
    );

    const stats = statsRows[0] || {
      totalSalesCount: 0,
      grossRevenue: 0,
      platformCommission: 0,
      netEarnings: 0,
    };

    // Query recent sales breakdown
    const { rows: recentSalesRows } = await pool.query(
      `SELECT p.id, p.amount, p.currency, p.license_type as "licenseType",
              p.platform_commission as "platformCommission",
              p.seller_earnings as "sellerEarnings",
              p.status, p.created_at as "createdAt",
              l.title as "listingTitle", l.slug as "listingSlug",
              u.name as "buyerName", u.email as "buyerEmail"
       FROM "purchases" p
       LEFT JOIN "listings" l ON p.listing_id = l.id
       LEFT JOIN "users" u ON p.buyer_id = u.id
       WHERE p.seller_id = $1
       ORDER BY p.created_at DESC
       LIMIT 20`,
      [auth.userId]
    );

    // Query payouts
    const { rows: payoutRows } = await pool.query(
      `SELECT id, amount, currency, payout_method as "payoutMethod",
              status, processed_at as "processedAt", created_at as "createdAt"
       FROM "payouts"
       WHERE seller_id = $1
       ORDER BY created_at DESC`,
      [auth.userId]
    );

    const gross = Number(stats.grossRevenue);
    const commission = Number(stats.platformCommission);
    const net = Number(stats.netEarnings);

    return NextResponse.json({
      success: true,
      data: {
        metrics: {
          totalSalesCount: Number(stats.totalSalesCount),
          grossRevenue: gross,
          platformCommission: commission,
          netEarnings: net,
          pendingClearance: Math.round(net * 0.4 * 100) / 100, // 14-day warranty escrow estimate
          availablePayout: Math.round(net * 0.6 * 100) / 100,
          currency: "USD",
        },
        recentSales: recentSalesRows.map((r) => ({
          ...r,
          amount: Number(r.amount),
          platformCommission: Number(r.platformCommission),
          sellerEarnings: Number(r.sellerEarnings),
        })),
        payouts: payoutRows.map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
      },
    });
  } catch (error: any) {
    console.error("Seller earnings error:", error);
    return NextResponse.json(
      { success: false, error: { message: error.message || "Failed to load seller earnings" } },
      { status: 500 }
    );
  }
}
