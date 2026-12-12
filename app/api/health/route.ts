import { NextResponse } from "next/server";
import { providerStorageHealthy } from "../../../lib/provider-cache";
import { neshanConfigured } from "../../../lib/neshan";
import { aiKeyConfigured, usingUserKey } from "../../../lib/ai-key-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const openRouterConfigured = aiKeyConfigured();
  const budgetStorageConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
  );

  const providerStorage = await providerStorageHealthy();

  return NextResponse.json({
    success: true,
    service: "safarino-backend",
    openRouterConfigured,
    budgetStorageConfigured,
    providerStorageReachable: providerStorage,
    neshanConfigured: neshanConfigured(),
    aiReady: openRouterConfigured && (budgetStorageConfigured || usingUserKey()),
    usingUserKey: usingUserKey(),
    model: process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash-lite",
    dailyBudgetUsd: Number(process.env.AI_DAILY_BUDGET_USD || 0.32),
    totalBudgetUsd: Number(process.env.AI_TOTAL_BUDGET_USD || 8),
    timestamp: new Date().toISOString(),
  });
}
