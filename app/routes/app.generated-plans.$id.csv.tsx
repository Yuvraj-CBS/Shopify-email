/**
 * References:
 * - Remix resource routes https://remix.run/docs/en/main/route/resource-routes
 */
import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";
  const planId = params.id;

  if (!planId) {
    return json({ error: "Plan ID is required" }, { status: 400 });
  }

  // Get store
  const store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
  if (!store) {
    return json({ error: "Store not found" }, { status: 404 });
  }

  // Fetch the plan and its results
  const plan = await prisma.generationRequest.findFirst({
    where: { 
      id: parseInt(planId),
      storeId: store.id 
    },
  });

  if (!plan) {
    return json({ error: "Plan not found" }, { status: 404 });
  }

  const results = await prisma.generationResult.findMany({
    where: { requestId: plan.id },
    orderBy: { sendDate: 'asc' }
  });

  return json({ plan, results });
}
