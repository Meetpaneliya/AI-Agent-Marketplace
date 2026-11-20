import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { verifyAuthHeader } from "@/lib/server-auth";
import { createRazorpayOrder, getRazorpayKeyId } from "@/lib/razorpay";

export async function POST(req: Request) {
  try {
    const authUser = verifyAuthHeader(req.headers.get("authorization"));
    const body = await req.json();
    const { listingId, licenseType = "personal", buyerEmail, buyerName } = body;

    if (!listingId) {
      return NextResponse.json(
        { success: false, error: { message: "Listing ID is required" } },
        { status: 400 }
      );
    }

    // Fetch listing details from database
    const { rows: listingRows } = await pool.query(
      `SELECT l.id, l.title, l.slug, l.price_amount, l.price_currency, l.seller_id, l.status,
              u.name as "sellerName", u.email as "sellerEmail"
       FROM "listings" l
       LEFT JOIN "users" u ON l.seller_id = u.id
       WHERE l.id::text = $1 OR l.slug = $1
       LIMIT 1`,
      [listingId]
    );

    if (listingRows.length === 0) {
      return NextResponse.json(
        { success: false, error: { message: "Agent listing not found" } },
        { status: 404 }
      );
    }

    const listing = listingRows[0];
    const basePriceUsd = Number(listing.price_amount) || 49;
    
    // License multiplier (Personal: 1x, Commercial / Extended: 2.5x)
    const multiplier = licenseType === "commercial" ? 2.5 : 1.0;
    const finalPriceUsd = Math.round(basePriceUsd * multiplier * 100) / 100;
    
    // Convert to INR for Razorpay standard transactions (1 USD = ~85 INR)
    const inrRate = 85;
    const amountInInr = Math.round(finalPriceUsd * inrRate);
    const amountInPaise = amountInInr * 100;

    // Platform 80/20 financial split calculation
    const platformCommissionInr = Math.round(amountInInr * 0.20 * 100) / 100;
    const sellerEarningsInr = Math.round((amountInInr - platformCommissionInr) * 100) / 100;

    const platformCommissionUsd = Math.round(finalPriceUsd * 0.20 * 100) / 100;
    const sellerEarningsUsd = Math.round((finalPriceUsd - platformCommissionUsd) * 100) / 100;

    const receipt = `rcpt_${Date.now()}_${listing.id.substring(0, 6)}`;

    // Create Razorpay order
    const order = await createRazorpayOrder({
      amountInPaise,
      currency: "INR",
      receipt,
      notes: {
        listingId: listing.id,
        listingTitle: listing.title,
        licenseType,
        sellerId: listing.seller_id,
        buyerId: authUser?.userId || "guest",
        platformCommissionPercent: "20%",
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        orderId: order.id,
        keyId: getRazorpayKeyId(),
        amount: order.amount, // in paise
        currency: order.currency,
        displayInr: amountInInr,
        displayUsd: finalPriceUsd,
        licenseType,
        listing: {
          id: listing.id,
          title: listing.title,
          slug: listing.slug,
          sellerName: listing.sellerName || "Creator",
        },
        buyer: {
          id: authUser?.userId || null,
          email: authUser?.email || buyerEmail || "",
          name: buyerName || "Agent Buyer",
        },
        financialSplit: {
          commissionRate: 0.20,
          platformCommissionUsd,
          sellerEarningsUsd,
          platformCommissionInr,
          sellerEarningsInr,
        },
        isSimulated: Boolean(order.isSimulated),
      },
    });
  } catch (error: any) {
    console.error("Error creating Razorpay order:", error);
    return NextResponse.json(
      { success: false, error: { message: error.message || "Failed to initiate payment" } },
      { status: 500 }
    );
  }
}
