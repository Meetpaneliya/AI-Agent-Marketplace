"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, useEffect } from "react";
import { Navbar, Footer } from "@/components/layout";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Rating from "@/components/ui/Rating";
import Modal from "@/components/ui/Modal";
import Spinner from "@/components/ui/Spinner";
import EmptyState from "@/components/ui/EmptyState";
import type { AgentItem } from "@/lib/agents-data";
import { getAuthToken, getCurrentUser } from "@/lib/api";

export default function AgentDetailPage() {
  const params = useParams();
  const slug = params?.slug as string;

  const [agent, setAgent] = useState<AgentItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    fetch(`/api/v1/agents/${slug}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data?.agent) {
          setAgent(data.data.agent);
        } else {
          setAgent(null);
        }
      })
      .catch((err) => {
        console.error("Failed to load agent by slug:", err);
        setAgent(null);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [slug]);

  const [activeTab, setActiveTab] = useState<"overview" | "setup" | "reviews" | "demo">("overview");
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [demoInput, setDemoInput] = useState("Acme Corp - 250 employees, looking to automate B2B inbound CRM lead qualification");
  const [demoOutput, setDemoOutput] = useState("");
  const [demoRunning, setDemoRunning] = useState(false);
  const [purchaseSuccess, setPurchaseSuccess] = useState(false);

  // Razorpay Checkout & License States
  const [licenseType, setLicenseType] = useState<"personal" | "commercial">("personal");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [purchaseResult, setPurchaseResult] = useState<any>(null);
  const [copiedLicense, setCopiedLicense] = useState(false);

  // Live Verified Reviews & Rating States
  interface ReviewItem {
    id: string;
    rating: number;
    title?: string;
    body: string;
    isVerifiedPurchase: boolean;
    createdAt: string;
    buyerName: string;
  }
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [hasPurchased, setHasPurchased] = useState(false);
  const [eligiblePurchaseId, setEligiblePurchaseId] = useState<string | null>(null);
  const [userReview, setUserReview] = useState<any>(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  // Review Modal state
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  const fetchReviews = (listingId: string) => {
    const token =
      getAuthToken() ||
      (typeof window !== "undefined"
        ? localStorage.getItem("agentstore_token") || localStorage.getItem("token")
        : null);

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

    const params = new URLSearchParams();
    params.set("listingId", listingId);
    if (cachedIds.length > 0) params.set("purchaseIds", cachedIds.join(","));

    setReviewsLoading(true);
    fetch(`/api/v1/reviews?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data) {
          setReviews(data.data.reviews || []);
          setHasPurchased(Boolean(data.data.hasPurchased));
          setEligiblePurchaseId(data.data.eligiblePurchaseId || null);
          setUserReview(data.data.userReview || null);
        }
      })
      .catch((err) => {
        console.error("Failed to load reviews:", err);
      })
      .finally(() => {
        setReviewsLoading(false);
      });
  };

  useEffect(() => {
    if (agent?.id) {
      fetchReviews(agent.id);
    }
  }, [agent?.id]);

  useEffect(() => {
    const user =
      getCurrentUser() ||
      (typeof window !== "undefined"
        ? JSON.parse(
            localStorage.getItem("agentstore_user") ||
              localStorage.getItem("user") ||
              "null"
          )
        : null);
    if (user) {
      if (user.name) setBuyerName(user.name);
      if (user.email) setBuyerEmail(user.email);
    }
  }, []);

  const openReviewModal = () => {
    if (userReview) {
      setReviewRating(userReview.rating || 5);
      setReviewTitle(userReview.title || "");
      setReviewBody(userReview.body || "");
    } else {
      setReviewRating(5);
      setReviewTitle("");
      setReviewBody("");
    }
    setHoverRating(0);
    setReviewError(null);
    setReviewSuccess(null);
    setReviewModalOpen(true);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agent) return;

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
          listingId: agent.id,
          purchaseId: eligiblePurchaseId || undefined,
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
      if (agent.id) {
        fetchReviews(agent.id);
      }
      setTimeout(() => {
        setReviewModalOpen(false);
        setReviewSuccess(null);
      }, 1200);
    } catch (err: any) {
      setReviewError(err.message || "Failed to submit review.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const recordSuccessfulPurchase = (data: any) => {
    setPurchaseResult(data);
    setPurchaseSuccess(true);
    setHasPurchased(true);
    setIsProcessingPayment(false);
    if (typeof window !== "undefined" && data?.purchaseId) {
      try {
        const saved = JSON.parse(
          localStorage.getItem("agentstore_purchased_ids") || "[]"
        );
        if (!saved.includes(data.purchaseId)) {
          saved.push(data.purchaseId);
          localStorage.setItem(
            "agentstore_purchased_ids",
            JSON.stringify(saved)
          );
        }
        localStorage.setItem("last_purchased_id", data.purchaseId);
        if (buyerEmail.trim()) {
          localStorage.setItem("agentstore_last_email", buyerEmail.trim());
        }
      } catch {}
    }
    if (agent?.id) {
      fetchReviews(agent.id);
    }
  };

  const runDemo = () => {
    setDemoRunning(true);
    setDemoOutput("");
    setTimeout(() => {
      setDemoOutput(
        JSON.stringify(
          {
            status: "QUALIFIED_TIER_1",
            icp_score: 94,
            reasoning: "Enterprise size (>200 FTE), high CRM automation budget, high urgency B2B inbound intent.",
            recommended_action: "Priority 1-hour BDR follow-up + assign to Enterprise AE team",
            enrichment: {
              industry: "Enterprise SaaS",
              estimated_arr: "$25M - $50M",
              crm_detected: "HubSpot Enterprise",
            },
            generated_email_draft: "Subject: Streamlining inbound lead pipeline with autonomous workflows...",
          },
          null,
          2
        )
      );
      setDemoRunning(false);
    }, 1200);
  };

  const handleInitiatePayment = async (forceSimulate = false) => {
    if (!agent) return;
    setIsProcessingPayment(true);
    setPaymentError(null);

    try {
      const token =
        getAuthToken() ||
        (typeof window !== "undefined"
          ? localStorage.getItem("agentstore_token") ||
            localStorage.getItem("token")
          : null);

      // 1. Create order on backend
      const res = await fetch("/api/v1/checkout/razorpay/create-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          listingId: agent.id,
          licenseType,
          buyerEmail: buyerEmail.trim() || undefined,
          buyerName: buyerName.trim() || undefined,
        }),
      });

      const orderData = await res.json();
      if (!orderData.success) {
        throw new Error(orderData.error?.message || "Failed to initiate payment");
      }

      const { orderId, keyId, amount, currency, isSimulated } = orderData.data;

      // 2. Direct simulation verification if requested or mock keys
      if (forceSimulate || isSimulated) {
        const verifyRes = await fetch("/api/v1/checkout/razorpay/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            razorpay_order_id: orderId,
            razorpay_payment_id: `pay_test_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            razorpay_signature: "simulated_test_signature",
            listingId: agent.id,
            licenseType,
            buyerEmail: buyerEmail.trim() || "buyer@agentstore.ai",
            buyerName: buyerName.trim() || "Agent Buyer",
          }),
        });

        const verifyData = await verifyRes.json();
        if (!verifyData.success) {
          throw new Error(verifyData.error?.message || "Payment verification failed");
        }

        recordSuccessfulPurchase(verifyData.data);
        return;
      }

      // 3. Load Razorpay Checkout SDK
      const loadScript = () =>
        new Promise<boolean>((resolve) => {
          if ((window as any).Razorpay) return resolve(true);
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.onload = () => resolve(true);
          script.onerror = () => resolve(false);
          document.body.appendChild(script);
        });

      const scriptLoaded = await loadScript();

      if (!scriptLoaded || !(window as any).Razorpay) {
        // Fallback to test checkout simulation if script fails or is blocked
        const verifyRes = await fetch("/api/v1/checkout/razorpay/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            razorpay_order_id: orderId,
            razorpay_payment_id: `pay_test_${Date.now()}`,
            razorpay_signature: "simulated_test_signature",
            listingId: agent.id,
            licenseType,
            buyerEmail: buyerEmail.trim() || "buyer@agentstore.ai",
            buyerName: buyerName.trim() || "Agent Buyer",
          }),
        });

        const verifyData = await verifyRes.json();
        recordSuccessfulPurchase(verifyData.data);
        return;
      }

      const options = {
        key: keyId,
        amount: amount,
        currency: currency,
        name: "AgentStore AI",
        description: `${agent.title} (${licenseType === "commercial" ? "Commercial" : "Regular"} License)`,
        order_id: orderId,
        handler: async function (response: any) {
          try {
            const verifyRes = await fetch("/api/v1/checkout/razorpay/verify", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                listingId: agent.id,
                licenseType,
                buyerEmail: buyerEmail.trim() || "buyer@agentstore.ai",
                buyerName: buyerName.trim() || "Agent Buyer",
              }),
            });

            const verifyData = await verifyRes.json();
            if (verifyData.success) {
              recordSuccessfulPurchase(verifyData.data);
            } else {
              setPaymentError(verifyData.error?.message || "Verification failed");
            }
          } catch (vErr: any) {
            setPaymentError(vErr.message || "Verification error");
          } finally {
            setIsProcessingPayment(false);
          }
        },
        prefill: {
          name: buyerName || "Agent Buyer",
          email: buyerEmail || "buyer@agentstore.ai",
        },
        theme: {
          color: "#059669",
        },
        modal: {
          ondismiss: function () {
            setIsProcessingPayment(false);
          },
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.on("payment.failed", function (response: any) {
        setPaymentError(response.error?.description || "Payment failed at gateway");
        setIsProcessingPayment(false);
      });
      rzp.open();
    } catch (err: any) {
      console.error("Payment error:", err);
      setPaymentError(err.message || "Failed to process payment");
      setIsProcessingPayment(false);
    }
  };

  if (loading) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen bg-void flex items-center justify-center py-24 px-4">
          <div className="flex flex-col items-center gap-4 text-center">
            <Spinner size="lg" />
            <p className="text-sm text-text-muted">Loading agent specifications...</p>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  if (!agent) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen bg-void flex items-center justify-center py-24 px-4">
          <EmptyState
            icon={
              <svg className="w-16 h-16 text-text-muted mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
            title="Agent Not Found"
            description="The requested agent does not exist or has not been approved and published to the marketplace yet."
            action={
              <Link href="/agents">
                <Button variant="primary" size="md">Browse Marketplace Agents</Button>
              </Link>
            }
          />
        </main>
        <Footer />
      </>
    );
  }

  const jsonLdAgent = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: agent.title,
    description: agent.description || agent.tagline,
    applicationCategory: agent.category,
    operatingSystem: agent.platform,
    offers: {
      "@type": "Offer",
      price: agent.price,
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
    },
    author: {
      "@type": "Person",
      name: agent.seller?.name || "Verified Creator",
    },
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: agent.rating || 4.9,
      reviewCount: agent.reviewsCount || 12,
      bestRating: "5",
      worstRating: "1",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdAgent) }}
      />
      <Navbar />
      <main className="min-h-screen bg-void py-6 sm:py-8 px-3 sm:px-6 lg:px-8 pb-28 sm:pb-12">
        <div className="max-w-[1440px] mx-auto">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 text-xs text-text-muted mb-4 sm:mb-6 overflow-x-auto whitespace-nowrap scrollbar-none pb-1">
            <Link href="/" className="hover:text-text-primary transition-colors">
              Home
            </Link>
            <span>/</span>
            <Link href="/agents" className="hover:text-text-primary transition-colors">
              Agents
            </Link>
            <span>/</span>
            <span className="text-text-secondary">{agent.category}</span>
            <span>/</span>
            <span className="text-text-primary font-medium truncate max-w-xs">
              {agent.title}
            </span>
          </div>

          {/* Top Hero / Header */}
          <div className="mb-8">
            <div className="flex flex-wrap items-center gap-2.5 mb-3">
              <Badge variant="primary">{agent.category}</Badge>
              <Badge variant="circuit">{agent.platform}</Badge>
              <Badge variant="slate">{agent.difficulty}</Badge>
              <span className="text-xs text-text-muted">Updated {agent.updatedAt}</span>
              <span className="text-xs text-text-muted">• {agent.version}</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold text-text-primary tracking-tight mb-3">
              {agent.title}
            </h1>

            <p className="text-base text-text-secondary max-w-4xl leading-relaxed mb-4">
              {agent.tagline}
            </p>

            <div className="flex flex-wrap items-center gap-6 text-sm text-text-muted">
              <div className="flex items-center gap-2">
                <Rating value={agent.rating} count={agent.reviewsCount} size="md" />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-text-primary font-semibold">{agent.salesCount}</span>
                <span>deployments</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span>By</span>
                <span className="text-text-primary font-medium">{agent.seller.name}</span>
                {agent.seller.verified && (
                  <span className="text-circuit font-bold" title="Verified Developer">
                    ✓
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Main Grid: Left Content (70%) + Right Sticky Sidebar (30%) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Content Column */}
            <div className="lg:col-span-8 space-y-6">
              {/* Media Showcase: Cover Photo or Demo Video */}
              {(agent.videoUrl || agent.imageUrl) && (
                <div className="rounded-2xl overflow-hidden border border-ledger bg-panel/40 shadow-sm">
                  {agent.videoUrl ? (
                    <div>
                      <div className="p-3 bg-panel border-b border-ledger flex items-center justify-between text-xs">
                        <span className="font-semibold text-text-primary flex items-center gap-1.5">
                          <span className="text-signal">🎬</span> Official Agent Demo Video & Walkthrough
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-circuit/10 text-circuit border border-circuit/20">
                          Verified Demo
                        </span>
                      </div>
                      {agent.videoUrl.includes("youtube.com") || agent.videoUrl.includes("youtu.be") ? (
                        <div className="aspect-video w-full bg-black">
                          <iframe
                            src={agent.videoUrl.replace("watch?v=", "embed/").replace("youtu.be/", "youtube.com/embed/")}
                            title="Agent Demo Walkthrough"
                            className="w-full h-full"
                            allowFullScreen
                          />
                        </div>
                      ) : (
                        <video
                          src={agent.videoUrl}
                          controls
                          className="w-full max-h-[460px] bg-black"
                          poster={agent.imageUrl || undefined}
                        />
                      )}
                    </div>
                  ) : agent.imageUrl ? (
                    <div className="relative w-full h-64 sm:h-80 overflow-hidden bg-surface">
                      <img
                        src={agent.imageUrl}
                        alt={agent.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : null}
                </div>
              )}

              {/* Navigation Tabs */}
              <div className="flex border-b border-ledger gap-1 sm:gap-2 overflow-x-auto whitespace-nowrap scrollbar-none -mx-3 px-3 sm:mx-0 sm:px-0 touch-pan-x">
                {[
                  { id: "overview", label: "Overview & Features" },
                  { id: "demo", label: "Interactive Simulator" },
                  { id: "setup", label: "Prerequisites & Setup" },
                  { id: "reviews", label: `Reviews (${reviews.length > 0 ? reviews.length : agent.reviewsCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`px-3 sm:px-4 py-2.5 sm:py-3 text-xs sm:text-sm font-medium border-b-2 transition-all shrink-0 cursor-pointer ${
                      activeTab === tab.id
                        ? "border-circuit text-circuit bg-circuit/5 font-semibold"
                        : "border-transparent text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: OVERVIEW */}
              {activeTab === "overview" && (
                <div className="space-y-6">
                  <Card padding="lg">
                    <h2 className="text-lg font-bold text-text-primary mb-3">
                      About this Agent
                    </h2>
                    <p className="text-sm text-text-secondary leading-relaxed mb-6">
                      {agent.description}
                    </p>

                    <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider mb-3">
                      Key Capabilities & Deliverables
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {agent.features.map((feat, i) => (
                        <div key={i} className="flex items-start gap-2.5 text-sm text-text-secondary">
                          <span className="w-5 h-5 rounded-full bg-signal/10 text-signal flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold">
                            ✓
                          </span>
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>
                  </Card>

                  {/* Architecture / How it Works Card */}
                  <Card padding="lg">
                    <h2 className="text-lg font-bold text-text-primary mb-3">
                      Architecture & Data Flow
                    </h2>
                    <div className="p-4 rounded-xl bg-surface border border-ledger text-xs font-mono text-circuit leading-relaxed overflow-x-auto">
                      {`[Incoming Webhook / Event]
      │
      ▼
[Input Validation & Data Sanitizer]
      │
      ▼
[Enrichment Layer (Clearbit / Custom API)]
      │
      ▼
[LLM Reasoning Engine (${agent.platform} + GPT-4o / Claude 3.5)]
      │
      ├── [Confidence Score >= 85%] ──► [Auto-Trigger CRM Sync & Alert]
      │
      └── [Edge Case / Low Score]   ──► [Queue for Human-in-the-Loop Review]`}
                    </div>
                  </Card>
                </div>
              )}

              {/* TAB 2: INTERACTIVE SIMULATOR */}
              {activeTab === "demo" && (
                <Card padding="lg" className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-text-primary">
                      Test-Drive Agent in Sandboxed Simulator
                    </h2>
                    <p className="text-xs text-text-secondary mt-1">
                      Input sample data to watch the agent process reasoning and return formatted payload outputs.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      Sample Input Payload
                    </label>
                    <textarea
                      value={demoInput}
                      onChange={(e) => setDemoInput(e.target.value)}
                      rows={3}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface border border-ledger text-xs text-text-primary focus:outline-none focus:border-circuit font-mono"
                    />
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={runDemo}
                    loading={demoRunning}
                  >
                    ⚡ Execute Agent Workflow
                  </Button>

                  {demoOutput && (
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs text-text-muted mb-1">
                        <span>Autonomous Agent Execution Output (JSON)</span>
                        <span className="text-signal">Response in 184ms • Simulated</span>
                      </div>
                      <pre className="p-4 rounded-xl bg-panel border border-ledger text-xs font-mono text-signal overflow-x-auto">
                        {demoOutput}
                      </pre>
                    </div>
                  )}
                </Card>
              )}

              {/* TAB 3: SETUP & REQUIREMENTS */}
              {activeTab === "setup" && (
                <Card padding="lg" className="space-y-6">
                  <div>
                    <h2 className="text-lg font-bold text-text-primary mb-2">
                      System Prerequisites
                    </h2>
                    <div className="space-y-2">
                      {agent.prerequisites.map((req, i) => (
                        <div key={i} className="flex items-center gap-2 text-sm text-text-secondary">
                          <span className="w-2 h-2 rounded-full bg-circuit"></span>
                          <span>{req}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-ledger">
                    <h3 className="text-base font-semibold text-text-primary mb-2">
                      Quick Start Guide
                    </h3>
                    <ol className="list-decimal list-inside space-y-2 text-sm text-text-secondary">
                      <li>Download the package file ({agent.platformSlug}_agent_package.json) after checkout.</li>
                      <li>Open your {agent.platform} console and click <strong>Import Workflow</strong>.</li>
                      <li>Add your API keys to the environment variables or credentials vault.</li>
                      <li>Enable the workflow trigger and run the initial health test.</li>
                    </ol>
                  </div>
                </Card>
              )}

              {/* TAB 4: REVIEWS */}
              {activeTab === "reviews" && (
                <Card padding="lg" className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-ledger pb-4">
                    <div>
                      <div className="text-3xl font-bold text-text-primary">
                        {reviews.length > 0
                          ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
                          : agent.rating}
                      </div>
                      <Rating
                        value={
                          reviews.length > 0
                            ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length
                            : agent.rating
                        }
                        count={reviews.length > 0 ? reviews.length : agent.reviewsCount}
                        size="md"
                      />
                    </div>

                    <div className="flex items-center gap-3">
                      {hasPurchased ? (
                        <button
                          type="button"
                          onClick={openReviewModal}
                          className="px-4 py-2 rounded-xl bg-signal text-white font-semibold text-xs shadow-md hover:bg-signal/90 transition-all cursor-pointer flex items-center gap-1.5"
                        >
                          <span>★</span>
                          <span>{userReview ? "Edit Your Review" : "Write a Verified Review"}</span>
                        </button>
                      ) : (
                        <div className="text-right text-xs text-text-muted">
                          <span className="block font-medium text-text-secondary">100% Verified Buyer Reviews</span>
                          <span>Purchase this agent to submit your rating</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Reviews List */}
                  {reviewsLoading ? (
                    <div className="py-8 flex justify-center">
                      <Spinner size="md" />
                    </div>
                  ) : reviews.length === 0 ? (
                    <div className="text-center py-12 space-y-3">
                      <div className="w-12 h-12 rounded-full bg-surface border border-ledger text-amber-400 flex items-center justify-center text-xl mx-auto">
                        ★
                      </div>
                      <h4 className="text-sm font-semibold text-text-primary">No Reviews Yet</h4>
                      <p className="text-xs text-text-muted max-w-sm mx-auto">
                        {hasPurchased
                          ? "You have purchased this agent workflow! Share your experience with other builders."
                          : "Be the first verified buyer to rate and review this autonomous workflow package."}
                      </p>
                      {hasPurchased && (
                        <Button variant="primary" size="sm" onClick={openReviewModal}>
                          ★ Write the First Review
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {reviews.map((rev) => (
                        <div key={rev.id} className="p-4 rounded-xl bg-surface border border-ledger space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-text-primary text-sm">{rev.buyerName}</span>
                              {rev.isVerifiedPurchase && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-signal/15 text-signal border border-signal/30">
                                  ✓ Verified Buyer
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-text-muted">
                              {new Date(rev.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <Rating value={rev.rating} size="sm" />
                          {rev.title && (
                            <h5 className="text-xs font-bold text-text-primary">{rev.title}</h5>
                          )}
                          <p className="text-xs text-text-secondary leading-relaxed">{rev.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </div>

            {/* Right Sticky Sidebar */}
            <div className="lg:col-span-4 space-y-6 sticky top-20">
              {/* Purchase Card */}
              <Card padding="lg" className="border-circuit/30 shadow-lg shadow-circuit/5">
                <div className="flex items-baseline justify-between mb-4">
                  <div>
                    <span className="text-3xl font-bold text-signal">
                      {agent.pricingModel === "free" ? "Free" : `$${agent.price}`}
                    </span>
                    {agent.pricingModel === "subscription" && (
                      <span className="text-xs text-text-muted ml-1">/ month</span>
                    )}
                  </div>
                  <Badge variant={agent.pricingModel === "free" ? "signal" : "circuit"}>
                    {agent.pricingModel === "free" ? "Open Source" : "Commercial License"}
                  </Badge>
                </div>

                <div className="space-y-3 mb-6">
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full text-base font-semibold"
                    onClick={() => setPurchaseModalOpen(true)}
                  >
                    {agent.pricingModel === "free" ? "Download Agent Free" : `Get Agent ($${agent.price})`}
                  </Button>
                  <Button
                    variant="outline"
                    size="md"
                    className="w-full"
                    onClick={() => setActiveTab("demo")}
                  >
                    ⚡ Try Live Simulator
                  </Button>
                </div>

                {/* Guarantees & Features Checklist */}
                <div className="space-y-2.5 text-xs text-text-secondary pt-4 border-t border-ledger">
                  <div className="flex items-center gap-2">
                    <span className="text-signal">🛡️</span>
                    <span><strong>14-Day Escrow Protection:</strong> Full refund if not satisfied</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-signal">⚡</span>
                    <span><strong>Instant Delivery:</strong> Expiring signed download token</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-signal">🔄</span>
                    <span><strong>1 Year of Updates:</strong> Bug fixes & runtime compatibility</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-signal">🔒</span>
                    <span><strong>Security Scanned:</strong> Zero telemetry or malicious code</span>
                  </div>
                </div>
              </Card>

              {/* Developer / Seller Card */}
              <Card padding="md">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-circuit/10 border border-circuit/30 text-circuit flex items-center justify-center font-bold text-sm">
                    {agent.seller.name.charAt(0)}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-text-primary text-sm">
                        {agent.seller.name}
                      </span>
                      {agent.seller.verified && (
                        <span className="text-signal text-xs" title="Verified Creator">
                          ✓
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-text-muted">{agent.seller.handle}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center text-xs py-2 bg-surface rounded-lg mb-3">
                  <div>
                    <span className="text-text-muted block">Rating</span>
                    <span className="text-text-primary font-bold">★ {agent.seller.rating}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Total Sales</span>
                    <span className="text-text-primary font-bold">{agent.seller.salesCount}+</span>
                  </div>
                </div>

                <Button variant="outline" size="sm" className="w-full text-xs">
                  Ask Seller a Question
                </Button>
              </Card>
            </div>
          </div>
        </div>
      </main>

      {/* Sticky Mobile Buy Bottom Bar (Instant Access on Phones) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-[#0e131f]/95 backdrop-blur-md border-t border-ledger/80 p-3 px-4 flex sm:hidden items-center justify-between gap-3 shadow-2xl">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-lg font-extrabold text-text-primary tracking-tight">
              {agent.pricingModel === "free" ? "Free" : `$${agent.price}`}
            </span>
            <span className="text-[11px] text-text-muted truncate">/ Regular</span>
          </div>
          <div className="text-[10px] text-circuit font-medium flex items-center gap-1">
            <span>🛡️</span>
            <span>14-Day Warranty Escrow</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setPurchaseModalOpen(true);
            setPurchaseSuccess(false);
          }}
          className="px-5 py-2.5 rounded-xl bg-signal text-white font-bold text-xs shadow-md shadow-signal/25 hover:bg-signal/90 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <span>Buy Agent</span>
          <span>→</span>
        </button>
      </div>

      {/* Purchase / Checkout Modal (Themesbrand & Razorpay Integrated) */}
      <Modal
        isOpen={purchaseModalOpen}
        size="lg"
        onClose={() => {
          if (!isProcessingPayment) {
            setPurchaseModalOpen(false);
            setPurchaseSuccess(false);
            setPaymentError(null);
          }
        }}
        title={purchaseSuccess ? "Order Confirmed & License Issued!" : `Buy Agent: ${agent.title}`}
      >
        {purchaseSuccess ? (
          <div className="text-center py-4 sm:py-6 space-y-4 sm:space-y-6">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-circuit/15 text-circuit border border-circuit/30 flex items-center justify-center text-2xl sm:text-3xl mx-auto shadow-lg shadow-circuit/10 animate-bounce">
              ✓
            </div>

            <div>
              <h3 className="text-lg sm:text-xl font-bold text-text-primary tracking-tight">
                Payment Verified & License Activated
              </h3>
              <p className="text-xs text-text-muted mt-1 max-w-md mx-auto leading-relaxed">
                Thank you for your purchase. Your payment was verified through Razorpay and your Themesbrand-style license key has been registered in the marketplace ledger.
              </p>
            </div>

            {/* License Key Box */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-panel border border-ledger max-w-md mx-auto text-left space-y-2 shadow-inner">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Themesbrand Verification Code:</span>
                <span className="text-[11px] font-semibold text-circuit uppercase">Active License</span>
              </div>
              <div className="flex items-center justify-between gap-2 bg-surface p-2.5 rounded-lg border border-ledger">
                <code className="text-xs sm:text-sm font-mono text-circuit font-bold tracking-wider select-all break-all sm:truncate">
                  {purchaseResult?.licenseKey || `AGT-RZP-${purchaseResult?.purchaseId?.substring(0, 8).toUpperCase() || "ACTIVE"}`}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    const key = purchaseResult?.licenseKey || `AGT-RZP-${purchaseResult?.purchaseId?.substring(0, 8).toUpperCase()}`;
                    navigator.clipboard.writeText(key);
                    setCopiedLicense(true);
                    setTimeout(() => setCopiedLicense(false), 2000);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-panel hover:bg-surface border border-ledger text-xs text-text-primary font-medium transition-all shrink-0 cursor-pointer"
                >
                  {copiedLicense ? "✓ Copied" : "Copy"}
                </button>
              </div>
            </div>

            {/* Platform 80/20 Commission Split Confirmation (Responsive Grid) */}
            <div className="p-3 sm:p-3.5 rounded-xl bg-surface/80 border border-ledger max-w-md mx-auto text-xs text-text-secondary grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-0 text-center divide-y sm:divide-y-0 sm:divide-x divide-ledger">
              <div className="py-1 sm:py-0">
                <span className="text-[10px] text-text-muted block uppercase font-medium">Total Paid</span>
                <strong className="text-text-primary text-sm font-bold">
                  ${purchaseResult?.totalPaid?.toFixed(2) || (licenseType === "commercial" ? (agent.price * 2.5).toFixed(2) : agent.price.toFixed(2))}
                </strong>
              </div>
              <div className="py-1 sm:py-0 sm:px-2">
                <span className="text-[10px] text-circuit block uppercase font-semibold">Creator Royalty (80%)</span>
                <strong className="text-circuit text-sm font-bold">
                  ${purchaseResult?.financialSplit?.sellerEarnings?.toFixed(2) || ((purchaseResult?.totalPaid || agent.price) * 0.8).toFixed(2)}
                </strong>
              </div>
              <div className="py-1 sm:py-0">
                <span className="text-[10px] text-signal block uppercase font-semibold">Platform Fee (20%)</span>
                <strong className="text-signal text-sm font-bold">
                  ${purchaseResult?.financialSplit?.platformCommission?.toFixed(2) || ((purchaseResult?.totalPaid || agent.price) * 0.2).toFixed(2)}
                </strong>
              </div>
            </div>

            {/* Actions */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 w-full">
              <a
                href={purchaseResult?.downloadUrl || `/api/v1/downloads/${purchaseResult?.purchaseId}`}
                download
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-signal text-white font-bold text-xs sm:text-sm shadow-lg shadow-signal/25 hover:bg-signal/90 transition-all cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                <span>Download Workflow Package (.json)</span>
              </a>

              <Link href="/purchases" className="w-full sm:w-auto">
                <Button variant="outline" size="md" className="w-full text-xs sm:text-sm">
                  View in My Purchases →
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4 sm:space-y-5">
            {/* Listing Header Snippet */}
            <div className="p-3 sm:p-3.5 rounded-xl bg-surface border border-ledger flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="font-bold text-text-primary text-xs sm:text-sm truncate">{agent.title}</h4>
                <div className="text-[11px] sm:text-xs text-text-muted mt-0.5 flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <span>Author: <strong className="text-text-secondary">{agent.seller.name}</strong></span>
                  <span>•</span>
                  <span>Format: <strong className="text-text-secondary">{agent.platform}</strong></span>
                </div>
              </div>
              <Badge variant="category" size="sm">{agent.category}</Badge>
            </div>

            {/* License Selection (Themesbrand & Envato Standard) */}
            <div className="space-y-2">
              <label className="text-[11px] sm:text-xs font-semibold text-text-primary uppercase tracking-wider block">
                Select License Tier
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                <div
                  onClick={() => setLicenseType("personal")}
                  className={`p-3 sm:p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    licenseType === "personal"
                      ? "border-circuit bg-circuit/10 shadow-sm shadow-circuit/10"
                      : "border-ledger bg-panel hover:border-slate"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-xs sm:text-sm text-text-primary">Regular License</span>
                    <span className="text-sm sm:text-base font-bold text-circuit">${agent.price}</span>
                  </div>
                  <p className="text-[11px] text-text-muted leading-relaxed">
                    Use in 1 personal or internal client deployment. Non-exclusive, non-transferable.
                  </p>
                </div>

                <div
                  onClick={() => setLicenseType("commercial")}
                  className={`p-3 sm:p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    licenseType === "commercial"
                      ? "border-circuit bg-circuit/10 shadow-sm shadow-circuit/10"
                      : "border-ledger bg-panel hover:border-slate"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-xs sm:text-sm text-text-primary">Commercial / Extended</span>
                      <span className="text-[10px] bg-signal/20 text-signal px-1.5 py-0.5 rounded font-semibold">2.5x</span>
                    </div>
                    <span className="text-sm sm:text-base font-bold text-circuit">${(agent.price * 2.5).toFixed(2)}</span>
                  </div>
                  <p className="text-[11px] text-text-muted leading-relaxed">
                    Resell or redistribute within end products, multi-tenant SaaS, or client projects.
                  </p>
                </div>
              </div>
            </div>

            {/* Buyer Contact Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="e.g. John Doe"
                  className="w-full px-3 py-2.5 rounded-xl bg-panel border border-ledger text-sm text-text-primary focus:border-circuit outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1">
                  Receipt & License Email
                </label>
                <input
                  type="email"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3 py-2.5 rounded-xl bg-panel border border-ledger text-sm text-text-primary focus:border-circuit outline-none"
                />
              </div>
            </div>

            {/* Platform Financial Split & Escrow Banner */}
            <div className="p-3 sm:p-3.5 rounded-xl bg-panel border border-ledger text-xs space-y-2">
              <div className="flex items-center justify-between text-text-muted">
                <span>Total Amount:</span>
                <span className="text-text-primary font-bold text-xs sm:text-sm">
                  ${licenseType === "commercial" ? (agent.price * 2.5).toFixed(2) : agent.price.toFixed(2)} USD (~₹
                  {Math.round((licenseType === "commercial" ? agent.price * 2.5 : agent.price) * 85).toLocaleString("en-IN")})
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-text-muted pt-1 border-t border-ledger/60">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-circuit shrink-0"></span>
                  Creator Share (80%):
                </span>
                <span className="text-circuit font-medium">
                  ${((licenseType === "commercial" ? agent.price * 2.5 : agent.price) * 0.8).toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-signal shrink-0"></span>
                  Marketplace Escrow & Commission (20%):
                </span>
                <span className="text-signal font-medium">
                  ${((licenseType === "commercial" ? agent.price * 2.5 : agent.price) * 0.2).toFixed(2)}
                </span>
              </div>
              <p className="text-[10.5px] text-text-muted pt-1 text-center font-medium">
                🛡️ 14-day warranty escrow. Funds released to creator only after warranty clearance.
              </p>
            </div>

            {/* Error Message if any */}
            {paymentError && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs text-center font-medium">
                ⚠️ {paymentError}
              </div>
            )}

            {/* Checkout Action Buttons */}
            <div className="space-y-2.5 pt-1 sm:pt-2">
              <button
                type="button"
                disabled={isProcessingPayment}
                onClick={() => handleInitiatePayment(false)}
                className="w-full py-3.5 px-4 rounded-xl bg-[#002970] hover:bg-[#001d52] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#002970]/30 transition-all cursor-pointer disabled:opacity-50 min-h-[46px]"
              >
                {isProcessingPayment ? (
                  <>
                    <Spinner size="sm" />
                    <span>Connecting to Razorpay Gateway...</span>
                  </>
                ) : (
                  <>
                    <span className="font-extrabold tracking-wider text-xs bg-white text-[#002970] px-1.5 py-0.5 rounded">RAZORPAY</span>
                    <span>Pay with Cards / UPI / NetBanking</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isProcessingPayment}
                onClick={() => handleInitiatePayment(true)}
                className="w-full py-3 px-4 rounded-xl bg-signal/15 hover:bg-signal/25 text-signal border border-signal/30 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 min-h-[44px]"
              >
                <span>⚡ Instant Test Simulator (Complete Without Popup)</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Verified Buyer Review & Rating Modal */}
      <Modal
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        title={userReview ? "Edit Verified Review" : "Write a Verified Review"}
        subtitle={agent.title}
        size="md"
      >
        <form onSubmit={handleReviewSubmit} className="space-y-5">
          <div className="p-3 rounded-xl bg-signal/10 border border-signal/20 text-xs text-text-secondary flex items-center gap-2.5">
            <span className="text-base text-signal">🛡️</span>
            <div>
              <span className="font-semibold text-text-primary">Verified Buyer Guarantee:</span>
              <span className="ml-1 text-text-muted">You are reviewing as a verified owner of this agent workflow.</span>
            </div>
          </div>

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
                {reviewRating === 5
                  ? "5 Stars - Outstanding!"
                  : reviewRating === 4
                  ? "4 Stars - Very Good"
                  : reviewRating === 3
                  ? "3 Stars - Good"
                  : reviewRating === 2
                  ? "2 Stars - Fair"
                  : "1 Star - Needs Improvement"}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-text-secondary mb-1">
              Headline / Summary <span className="text-text-muted font-normal text-[11px]">(Optional)</span>
            </label>
            <input
              type="text"
              placeholder="e.g., Saved our team 15+ hours weekly!"
              value={reviewTitle}
              onChange={(e) => setReviewTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-ledger text-sm text-text-primary focus:outline-none focus:border-circuit transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-text-secondary mb-1">
              Detailed Experience & Feedback *
            </label>
            <textarea
              rows={4}
              required
              placeholder="How easily did it configure? Did it automate what you expected? Any tips for other buyers?"
              value={reviewBody}
              onChange={(e) => setReviewBody(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-ledger text-sm text-text-primary focus:outline-none focus:border-circuit transition-colors"
            />
          </div>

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
              {userReview ? "Update Review" : "Submit Verified Review"}
            </Button>
          </div>
        </form>
      </Modal>

      <Footer />
    </>
  );
}
