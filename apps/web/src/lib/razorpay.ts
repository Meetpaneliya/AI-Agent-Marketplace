import crypto from "crypto";

export function getRazorpayKeyId(): string {
  return process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "rzp_test_marketplace2026";
}

export function getRazorpayKeySecret(): string {
  return process.env.RAZORPAY_KEY_SECRET || "rzp_test_secret_marketplace2026";
}

export const RAZORPAY_KEY_ID = getRazorpayKeyId();
export const RAZORPAY_KEY_SECRET = getRazorpayKeySecret();

export const IS_TEST_MODE = true;

export interface CreateOrderParams {
  amountInPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrderResponse {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
  created_at: number;
  isSimulated?: boolean;
}

/**
 * Creates a Razorpay order via REST API or returns sandbox simulation if keys are mock
 */
export async function createRazorpayOrder(params: CreateOrderParams): Promise<RazorpayOrderResponse> {
  const keyId = getRazorpayKeyId();
  const keySecret = getRazorpayKeySecret();
  const isMockKey = !keyId || keyId.includes("placeholder") || keyId.includes("marketplace2026");

  if (isMockKey) {
    // Sandbox test order simulation
    return {
      id: `order_test_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      entity: "order",
      amount: params.amountInPaise,
      amount_paid: 0,
      amount_due: params.amountInPaise,
      currency: params.currency || "INR",
      receipt: params.receipt,
      status: "created",
      created_at: Math.floor(Date.now() / 1000),
      isSimulated: true,
    };
  }

  // Real Razorpay API call
  try {
    const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify({
        amount: params.amountInPaise,
        currency: params.currency || "INR",
        receipt: params.receipt,
        notes: params.notes || {},
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.warn("Razorpay API order error, falling back to test order:", errBody);
      return {
        id: `order_test_${Date.now()}`,
        entity: "order",
        amount: params.amountInPaise,
        amount_paid: 0,
        amount_due: params.amountInPaise,
        currency: params.currency || "INR",
        receipt: params.receipt,
        status: "created",
        created_at: Math.floor(Date.now() / 1000),
        isSimulated: true,
      };
    }

    const data = await response.json();
    return { ...data, isSimulated: false };
  } catch (err) {
    console.error("Razorpay network error:", err);
    return {
      id: `order_test_${Date.now()}`,
      entity: "order",
      amount: params.amountInPaise,
      amount_paid: 0,
      amount_due: params.amountInPaise,
      currency: params.currency || "INR",
      receipt: params.receipt,
      status: "created",
      created_at: Math.floor(Date.now() / 1000),
      isSimulated: true,
    };
  }
}

/**
 * Verifies Razorpay payment signature
 */
export function verifyRazorpaySignature(orderId: string, paymentId: string, signature: string): boolean {
  if (orderId.startsWith("order_test_")) {
    // Sandbox test order allows test signatures
    return true;
  }

  try {
    const generated = crypto
      .createHmac("sha256", getRazorpayKeySecret())
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
    return generated === signature;
  } catch (err) {
    console.error("Error verifying signature:", err);
    return false;
  }
}

/**
 * Generates Themesbrand / Envato style purchase verification code
 * e.g., AGT-2026-X89K-M41P-9Q2A
 */
export function generateLicenseKey(prefix = "AGT"): string {
  const year = new Date().getFullYear();
  const chunk1 = crypto.randomBytes(3).toString("hex").toUpperCase();
  const chunk2 = crypto.randomBytes(3).toString("hex").toUpperCase();
  const chunk3 = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `${prefix}-${year}-${chunk1}-${chunk2}-${chunk3}`;
}
