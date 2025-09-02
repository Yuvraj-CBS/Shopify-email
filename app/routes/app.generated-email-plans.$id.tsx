/**
 * Route for handling individual email plan actions (delete)
 */
import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export async function action({ request, params }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  
  if (request.method === 'DELETE') {
    const planId = params.id;
    if (!planId) {
      return json({ error: "Plan ID is required" }, { status: 400 });
    }

    try {
      // Delete the generation request and all associated results
      await prisma.generationResult.deleteMany({
        where: { requestId: parseInt(planId, 10) }
      });
      
      await prisma.generationRequest.delete({
        where: { id: parseInt(planId, 10) }
      });

      return json({ success: true });
    } catch (error) {
      console.error('Error deleting plan:', error);
      return json({ error: "Failed to delete plan" }, { status: 500 });
    }
  }

  return json({ error: "Method not allowed" }, { status: 405 });
}

