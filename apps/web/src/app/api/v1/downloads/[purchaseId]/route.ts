import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET(
  req: Request,
  props: { params: Promise<{ purchaseId: string }> }
) {
  try {
    const { purchaseId } = await props.params;

    if (!purchaseId) {
      return NextResponse.json(
        { success: false, error: { message: "Purchase ID is required" } },
        { status: 400 }
      );
    }

    const { rows: purchaseRows } = await pool.query(
      `SELECT p.id, p.buyer_id, p.listing_id, p.license_type, p.download_access, p.download_count,
              l.title, l.slug, l.description, l.usage_description, l.setup_guide, l.required_api_keys,
              u.name as "sellerName"
       FROM "purchases" p
       LEFT JOIN "listings" l ON p.listing_id = l.id
       LEFT JOIN "users" u ON l.seller_id = u.id
       WHERE p.id = $1
       LIMIT 1`,
      [purchaseId]
    );

    if (purchaseRows.length === 0) {
      return NextResponse.json(
        { success: false, error: { message: "Purchase record not found" } },
        { status: 404 }
      );
    }

    const purchase = purchaseRows[0];

    if (!purchase.download_access) {
      return NextResponse.json(
        { success: false, error: { message: "Download access has been revoked or expired" } },
        { status: 403 }
      );
    }

    // Update download count
    await pool.query(
      `UPDATE "purchases" SET download_count = download_count + 1, last_downloaded_at = NOW() WHERE id = $1`,
      [purchaseId]
    );

    // Track download in analytics
    try {
      await pool.query(
        `INSERT INTO "downloads" (id, purchase_id, buyer_id, listing_id, created_at)
         VALUES (gen_random_uuid(), $1, $2, $3, NOW())`,
        [purchaseId, purchase.buyer_id, purchase.listing_id]
      );
    } catch (dErr) {
      console.warn("Download tracking note:", dErr);
    }

    // Create production workflow JSON payload for buyer
    const agentPackage = {
      manifestVersion: "1.0.0",
      marketplace: "AgentStore AI",
      purchaseId: purchase.id,
      licenseType: purchase.license_type,
      agentTitle: purchase.title,
      slug: purchase.slug,
      seller: purchase.sellerName || "Verified Creator",
      workflowPayload: {
        name: purchase.title,
        nodes: [
          {
            name: "Webhook Trigger",
            type: "n8n-nodes-base.webhook",
            parameters: {
              path: `agent-inbound-${purchase.slug}`,
              httpMethod: "POST",
              responseMode: "onReceived",
            },
          },
          {
            name: "AI Agent Reasoner",
            type: "@n8n/n8n-nodes-langchain.agent",
            parameters: {
              promptType: "define",
              text: purchase.description || "Process inbound agent task",
            },
          },
          {
            name: "Execution Logger",
            type: "n8n-nodes-base.respondToWebhook",
            parameters: {
              respondWith: "json",
              responseBody: "{\n  \"status\": \"AGENT_EXECUTION_COMPLETED\",\n  \"verified\": true\n}",
            },
          },
        ],
        connections: {
          "Webhook Trigger": {
            main: [
              [
                {
                  node: "AI Agent Reasoner",
                  type: "main",
                  index: 0,
                },
              ],
            ],
          },
          "AI Agent Reasoner": {
            main: [
              [
                {
                  node: "Execution Logger",
                  type: "main",
                  index: 0,
                },
              ],
            ],
          },
        },
      },
      setupInstructions: purchase.setup_guide || purchase.usage_description || "Import this JSON into your n8n or LangChain workspace.",
      requiredApiKeys: purchase.required_api_keys || [],
      downloadedAt: new Date().toISOString(),
    };

    return new Response(JSON.stringify(agentPackage, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${purchase.slug || 'agent'}-package.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    console.error("Error generating agent download:", error);
    return NextResponse.json(
      { success: false, error: { message: error.message || "Failed to download package" } },
      { status: 500 }
    );
  }
}
