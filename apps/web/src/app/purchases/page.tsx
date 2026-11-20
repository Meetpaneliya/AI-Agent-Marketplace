"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { Navbar, Footer } from "@/components/layout";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Spinner from "@/components/ui/Spinner";
import EmptyState from "@/components/ui/EmptyState";
import Modal from "@/components/ui/Modal";

interface PurchaseItem {
  id: string;
  amount: number;
  currency: string;
  licenseType: string;
  paymentGateway: string;
  paymentId: string;
  status: string;
  downloadCount: number;
  purchasedAt: string;
  downloadUrl: string;
  listing: {
    id: string;
    title: string;
    slug: string;
    category: string;
    sellerName: string;
    imageUrl?: string | null;
  };
  review?: {
    id: string;
    rating: number;
    title?: string;
    body?: string;
    reviewedAt?: string;
  } | null;
}

import { getAuthToken, getCurrentUser } from "@/lib/api";

const STAR_LABELS: Record<number, string> = {
  1: "1 Star - Poor / Needs Work",
  2: "2 Stars - Fair / Some Issues",
  3: "3 Stars - Good / Works as Expected",
  4: "4 Stars - Very Good / Highly Recommended",
  5: "5 Stars - Outstanding / Masterpiece!",
};

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState<PurchaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Review Modal States
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [activePurchase, setActivePurchase] = useState<PurchaseItem | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  const fetchPurchases = () => {
    const token =
      getAuthToken() ||
      (typeof window !== "undefined"
        ? localStorage.getItem("agentstore_token") || localStorage.getItem("token")
        : null);

    const user =
      getCurrentUser() ||
      (typeof window !== "undefined"
        ? JSON.parse(
            localStorage.getItem("agentstore_user") ||
              localStorage.getItem("user") ||
              "null"
          )
        : null);

    const lastEmail =
      typeof window !== "undefined"
        ? localStorage.getItem("agentstore_last_email") ||
          localStorage.getItem("last_buyer_email")
        : null;

    const cachedIdsStr =
      typeof window !== "undefined"
        ? localStorage.getItem("agentstore_purchased_ids")
        : null;
    let cachedIds: string[] = [];
    if (cachedIdsStr) {
      try {
        cachedIds = JSON.parse(cachedIdsStr);
      } catch {}
    }

    const lastSingleId =
      typeof window !== "undefined"
        ? localStorage.getItem("last_purchased_id")
        : null;
    if (lastSingleId && !cachedIds.includes(lastSingleId)) {
      cachedIds.push(lastSingleId);
    }

    const email = user?.email || lastEmail;
    const params = new URLSearchParams();
    if (email) params.set("email", email);
    if (cachedIds.length > 0) params.set("purchaseIds", cachedIds.join(","));

    const queryStr = params.toString() ? `?${params.toString()}` : "";

    fetch(`/api/v1/purchases${queryStr}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data?.purchases)) {
          setPurchases(data.data.purchases);
        }
      })
      .catch((err) => {
        console.error("Failed to load purchases:", err);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchPurchases();
  }, []);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const openReviewModal = (item: PurchaseItem) => {
    setActivePurchase(item);
    setReviewRating(item.review?.rating || 5);
    setHoverRating(0);
    setReviewTitle(item.review?.title || "");
    setReviewBody(item.review?.body || "");
    setReviewError(null);
    setReviewSuccess(null);
    setReviewModalOpen(true);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePurchase) return;

    setIsSubmittingReview(true);
    setReviewError(null);
    setReviewSuccess(null);

    const token =
      getAuthToken() ||
      (typeof window !== "undefined"
        ? localStorage.getItem("agentstore_token") || localStorage.getItem("token")
        : null);

    try {
      const res = await fetch("/api/v1/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          listingId: activePurchase.listing.id,
          purchaseId: activePurchase.id,
          rating: reviewRating,
          title: reviewTitle.trim(),
          reviewBody: reviewBody.trim(),
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error?.message || "Failed to submit review.");
      }

      setReviewSuccess("Thank you! Your verified review has been published.");

      // Optimistically update purchase review state
      setPurchases((prev) =>
        prev.map((p) =>
          p.id === activePurchase.id
            ? {
                ...p,
                review: {
                  id: data.data?.review?.id || "temp-id",
                  rating: reviewRating,
                  title: reviewTitle.trim(),
                  body: reviewBody.trim(),
                  reviewedAt: new Date().toISOString(),
                },
              }
            : p
        )
      );

      setTimeout(() => {
        setReviewModalOpen(false);
        setReviewSuccess(null);
      }, 1400);
    } catch (err: any) {
      setReviewError(err.message || "Failed to submit review.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-void py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1440px] mx-auto">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-6 border-b border-ledger">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight">
                My Downloads & Licenses
              </h1>
              <p className="text-sm text-text-muted mt-1">
                Access your purchased AI agent workflows, deployment guides, and Themesbrand-verified license keys.
              </p>
            </div>
            <Link href="/agents">
              <Button variant="outline" size="sm">
                Explore More Agents →
              </Button>
            </Link>
          </div>

          {/* Content */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 gap-4">
              <Spinner size="lg" />
              <p className="text-sm text-text-muted">Loading your licenses...</p>
            </div>
          ) : purchases.length === 0 ? (
            <Card padding="lg" className="text-center py-20 bg-surface/30 border-ledger">
              <EmptyState
                icon={
                  <svg className="w-16 h-16 text-text-muted mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                }
                title="No Purchased Agents Yet"
                description="Browse our marketplace and buy autonomous workflow templates. All your downloads and license keys will appear here."
                action={
                  <Link href="/agents">
                    <Button variant="primary">Browse Marketplace Catalog</Button>
                  </Link>
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {purchases.map((item) => (
                <Card
                  key={item.id}
                  padding="md"
                  className="bg-surface/60 border-ledger hover:border-circuit/40 transition-all flex flex-col md:flex-row md:items-center justify-between gap-6"
                >
                  <div className="flex items-start gap-4 flex-1">
                    {/* Thumbnail if available */}
                    {item.listing.imageUrl ? (
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-ledger bg-panel shrink-0 mt-1">
                        <img
                          src={item.listing.imageUrl}
                          alt={item.listing.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-circuit/10 border border-circuit/20 text-circuit flex items-center justify-center shrink-0 mt-1 text-2xl font-bold">
                        ⚡
                      </div>
                    )}

                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="category">{item.listing.category}</Badge>
                        <Badge variant="circuit" size="sm">
                          {item.licenseType === "commercial" ? "Commercial License" : "Regular License"}
                        </Badge>
                        <span className="text-xs text-text-muted">
                          Paid via {item.paymentGateway.toUpperCase()} ({item.paymentId})
                        </span>
                        {item.review ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            ★ {item.review.rating}.0 Rated
                          </span>
                        ) : null}
                      </div>

                      <Link href={`/agents/${item.listing.slug}`}>
                        <h3 className="text-base sm:text-lg font-bold text-text-primary hover:text-signal transition-colors truncate">
                          {item.listing.title}
                        </h3>
                      </Link>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-text-muted">
                        <span>Creator: <strong className="text-text-secondary">{item.listing.sellerName}</strong></span>
                        <span>Purchased: <strong className="text-text-secondary">{new Date(item.purchasedAt).toLocaleDateString()}</strong></span>
                        <span>Downloads: <strong className="text-text-secondary">{item.downloadCount}</strong></span>
                        <span>Total Paid: <strong className="text-signal">${item.amount.toFixed(2)}</strong></span>
                      </div>

                      {/* License ID with Copy */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-xs text-text-muted">License Code:</span>
                        <div className="flex items-center gap-2 max-w-full">
                          <code className="text-xs font-mono bg-panel px-2.5 py-1 rounded border border-ledger text-circuit select-all break-all">
                            AGT-RZP-{item.id.substring(0, 8).toUpperCase()}-{item.id.substring(9, 13).toUpperCase()}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                item.id,
                                `AGT-RZP-${item.id.substring(0, 8).toUpperCase()}-${item.id.substring(9, 13).toUpperCase()}`
                              )
                            }
                            className="text-xs text-signal hover:underline cursor-pointer shrink-0 font-medium py-1 px-1.5"
                          >
                            {copiedId === item.id ? "✓ Copied!" : "Copy"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Actions (Download + Rating Button) */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 w-full md:w-auto pt-3 md:pt-0 border-t md:border-t-0 border-ledger/50">
                    <button
                      type="button"
                      onClick={() => openReviewModal(item)}
                      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer min-h-[42px] ${
                        item.review
                          ? "bg-surface border-amber-500/30 text-amber-300 hover:bg-amber-500/10"
                          : "bg-surface border-ledger text-text-primary hover:border-circuit hover:text-circuit"
                      }`}
                    >
                      <span>★</span>
                      <span>{item.review ? `Edit Review (${item.review.rating}★)` : "Rate & Review"}</span>
                    </button>

                    <a
                      href={item.downloadUrl}
                      download
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-signal text-white font-semibold text-xs shadow-md hover:bg-signal/90 transition-all cursor-pointer min-h-[42px]"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      <span>Download Workflow (.json)</span>
                    </a>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Review & Rating Modal */}
      <Modal
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        title={activePurchase?.review ? "Edit Verified Review" : "Write a Verified Review"}
        subtitle={activePurchase?.listing.title || "Rate your experience with this agent workflow"}
        size="md"
      >
        <form onSubmit={handleReviewSubmit} className="space-y-5">
          {/* Verified Buyer Banner */}
          <div className="p-3 rounded-xl bg-signal/10 border border-signal/20 text-xs text-text-secondary flex items-center gap-2.5">
            <span className="text-base text-signal">🛡️</span>
            <div>
              <span className="font-semibold text-text-primary">Verified Purchase Guarantee:</span>
              <span className="ml-1 text-text-muted">Your review will be marked as a verified buyer review on the storefront.</span>
            </div>
          </div>

          {/* Star Rating Selector */}
          <div>
            <label className="block text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
              Your Rating (1 to 5 Stars) *
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const isFilled = (hoverRating || reviewRating) >= star;
                return (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setReviewRating(star)}
                    className="p-1 text-3xl transition-transform hover:scale-125 focus:outline-none cursor-pointer"
                  >
                    <span className={isFilled ? "text-amber-400" : "text-ledger"}>★</span>
                  </button>
                );
              })}
              <span className="ml-2 text-xs font-medium text-amber-400">
                {STAR_LABELS[hoverRating || reviewRating]}
              </span>
            </div>
          </div>

          {/* Review Headline / Title */}
          <div>
            <label className="block text-xs font-semibold text-text-secondary mb-1">
              Headline / Summary <span className="text-text-muted font-normal text-[11px]">(Optional)</span>
            </label>
            <input
              type="text"
              placeholder="e.g., Saves 15 hours every week! Seamless integration."
              value={reviewTitle}
              onChange={(e) => setReviewTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-ledger text-sm text-text-primary focus:outline-none focus:border-circuit transition-colors"
            />
          </div>

          {/* Review Body */}
          <div>
            <label className="block text-xs font-semibold text-text-secondary mb-1">
              Detailed Experience & Feedback *
            </label>
            <textarea
              rows={4}
              required
              placeholder="How well did the agent workflow execute? Was the setup straightforward? What results or automation improvements did you achieve?"
              value={reviewBody}
              onChange={(e) => setReviewBody(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-ledger text-sm text-text-primary focus:outline-none focus:border-circuit transition-colors"
            />
          </div>

          {/* Errors or Success */}
          {reviewError && (
            <div className="p-3 rounded-lg bg-danger/10 border border-danger/30 text-danger text-xs">
              {reviewError}
            </div>
          )}

          {reviewSuccess && (
            <div className="p-3 rounded-lg bg-signal/10 border border-signal/30 text-signal text-xs font-medium flex items-center gap-2">
              <span>✓</span> {reviewSuccess}
            </div>
          )}

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-ledger">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setReviewModalOpen(false)}
              disabled={isSubmittingReview}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={isSubmittingReview}
            >
              {activePurchase?.review ? "Update Review" : "Submit Verified Review"}
            </Button>
          </div>
        </form>
      </Modal>

      <Footer />
    </>
  );
}
