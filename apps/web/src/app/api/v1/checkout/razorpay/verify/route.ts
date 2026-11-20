import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { verifyAuthHeader } from "@/lib/server-auth";
import { verifyRazorpaySignature, generateLicenseKey } from "@/lib/razorpay";

export async function POST(req: Request) {
  try {
    const authUser = verifyAuthHeader(req.headers.get("authorization"));
    const body = await req.json();
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      listingId,
      licenseType = "personal",
      buyerEmail,
      buyerName,
    } = body;

    if (!razorpay_order_id || !razorpay_payment_id) {
      return NextResponse.json(
        { success: false, error: { message: "Payment details missing" } },
        { status: 400 }
      );
    }

    // Verify payment signature
    const isValid = verifyRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature || "test_sig"
    );

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: { message: "Invalid Razorpay payment signature" } },
        { status: 400 }
      );
    }

    // Check if purchase already processed with this payment id
    const { rows: existingPurchases } = await pool.query(
      `SELECT id, license_type, amount FROM "purchases" WHERE gateway_payment_id = $1 LIMIT 1`,
      [razorpay_payment_id]
    );

    if (existingPurchases.length > 0) {
      const existing = existingPurchases[0];
      return NextResponse.json({
        success: true,
        data: {
          purchaseId: existing.id,
          message: "Payment already verified",
          downloadUrl: `/api/v1/downloads/${existing.id}`,
        },
      });
    }

    // Fetch listing details
    const { rows: listingRows } = await pool.query(
      `SELECT id, title, slug, price_amount, seller_id, file_url FROM "listings" WHERE id::text = $1 OR slug = $1 LIMIT 1`,
      [listingId]
    );

    if (listingRows.length === 0) {
      return NextResponse.json(
        { success: false, error: { message: "Listing not found" } },
        { status: 404 }
      );
    }

    const listing = listingRows[0];
    const basePriceUsd = Number(listing.price_amount) || 49;
    const multiplier = licenseType === "commercial" ? 2.5 : 1.0;
    const finalAmountUsd = Math.round(basePriceUsd * multiplier * 100) / 100;

    // Platform 80/20 Financial Split:
    // 20% platform commission, 80% creator net earnings
    const platformCommissionUsd = Math.round(finalAmountUsd * 0.20 * 100) / 100;
    const sellerEarningsUsd = Math.round((finalAmountUsd - platformCommissionUsd) * 100) / 100;
    const gatewayFee = Math.round(finalAmountUsd * 0.02 * 100) / 100;

    // Resolve buyer user ID
    let buyerId = authUser?.userId;

    if (!buyerId) {
      const email = (buyerEmail || "buyer@agentstore.ai").trim().toLowerCase();
      const { rows: existingUsers } = await pool.query(
        `SELECT id FROM "users" WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [email]
      );

      if (existingUsers.length > 0) {
        buyerId = existingUsers[0].id;
      } else {
        // Create new guest buyer user
        const { rows: newUserRows } = await pool.query(
          `INSERT INTO "users" (id, name, email, role, is_seller, email_verified, created_at, updated_at)
           VALUES (gen_random_uuid(), $1, $2, 'BUYER', false, true, NOW(), NOW())
           RETURNING id`,
          [buyerName || "Agent Buyer", email]
        );
        buyerId = newUserRows[0].id;
      }
    }

    // Generate Themesbrand-style verification License Key
    const licenseKey = generateLicenseKey("AGT");

    // Insert purchase record into database
    const { rows: purchaseRows } = await pool.query(
      `INSERT INTO "purchases" (
        id, buyer_id, listing_id, seller_id, amount, currency,
        license_type, payment_gateway, gateway_payment_id, gateway_charge_id,
        platform_commission, commission_rate, seller_earnings, gateway_fee,
        has_subscription, status, download_count, download_access,
        created_at, updated_at
      ) VALUES (
        gen_random_uuid(), $1, $2, $3, $4, 'USD',
        $5, 'razorpay', $6, $7,
        $8, 0.2000, $9, $10,
        false, 'completed', 0, true,
        NOW(), NOW()
      ) RETURNING id, created_at`,
      [
        buyerId,
        listing.id,
        listing.seller_id,
        finalAmountUsd,
        licenseType,
        razorpay_payment_id,
        razorpay_order_id,
        platformCommissionUsd,
        sellerEarningsUsd,
        gatewayFee,
      ]
    );

    const purchase = purchaseRows[0];

    // Increment sales count on the listing
    await pool.query(
      `UPDATE "listings" SET total_sales = total_sales + 1, updated_at = NOW() WHERE id = $1`,
      [listing.id]
    );

    // Notify seller of new sale & earnings
    try {
      await pool.query(
        `INSERT INTO "notifications" (id, user_id, type, title, body, data, created_at)
         VALUES (
           gen_random_uuid(), $1, 'SALE_COMPLETED',
           $2, $3, $4, NOW()
         )`,
        [
          listing.seller_id,
          `New Sale: ${listing.title}`,
          `You earned $${sellerEarningsUsd.toFixed(2)} (80% share) after platform commission ($${platformCommissionUsd.toFixed(2)}).`,
          JSON.stringify({
            purchaseId: purchase.id,
            listingId: listing.id,
            amount: finalAmountUsd,
            sellerEarnings: sellerEarningsUsd,
            licenseType,
            licenseKey,
          }),
        ]
      );
    } catch (notifErr) {
      console.warn("Notification insert warning:", notifErr);
    }

    return NextResponse.json({
      success: true,
      data: {
        purchaseId: purchase.id,
        licenseKey,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        listingTitle: listing.title,
        licenseType,
        totalPaid: finalAmountUsd,
        currency: "USD",
        financialSplit: {
          sellerEarnings: sellerEarningsUsd,
          platformCommission: platformCommissionUsd,
          commissionRate: "20%",
        },
        downloadUrl: `/api/v1/downloads/${purchase.id}`,
        purchasedAt: purchase.created_at,
      },
    });
  } catch (error: any) {
    console.error("Error verifying payment:", error);
    return NextResponse.json(
      { success: false, error: { message: error.message || "Payment verification failed" } },
      { status: 500 }
    );
  }
}
