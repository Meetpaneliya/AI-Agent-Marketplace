export interface AgentItem {
  id: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  category: string;
  categorySlug: string;
  platform: string;
  platformSlug: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  setupTimeMinutes: number;
  price: number;
  pricingModel: "one_time" | "subscription" | "free";
  rating: number;
  reviewsCount: number;
  salesCount: number;
  featured: boolean;
  trending: boolean;
  version: string;
  updatedAt: string;
  seller: {
    name: string;
    handle: string;
    verified: boolean;
    rating: number;
    salesCount: number;
    joinedDate: string;
  };
  features: string[];
  prerequisites: string[];
  tags: string[];
  demoType: "interactive" | "video" | "webhook";
  imageUrl?: string | null;
  videoUrl?: string | null;
}

// All listings are now created by sellers and approved by admin in the PostgreSQL database.
export const AGENTS_CATALOG: AgentItem[] = [];
