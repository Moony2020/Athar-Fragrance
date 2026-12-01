import { ZodError } from "zod";
import { z } from "zod";
import { getAdminProduct, ProductManagementError, transitionAdminProduct, updateAdminProduct } from "@/server/admin/admin-product-management";

const transitionSchema = z.object({ action: z.enum(["activate", "archive"]) }).strict();

export async function GET(_request: Request, { params }: { params: Promise<{ productId: string }> }) {
  const headers = { "Cache-Control": "no-store" };
  try { return Response.json({ product: await getAdminProduct((await params).productId) }, { headers }); }
  catch (error) { return Response.json({ error: "Product operation unavailable" }, { status: error instanceof ProductManagementError ? error.status : error instanceof ZodError ? 400 : 503, headers }); }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ productId: string }> }) {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin || !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return Response.json({ error: "Invalid request" }, { status: 403, headers });
    const { productId } = await params;
    const body: unknown = await request.json();
    const transition = transitionSchema.safeParse(body);
    const product = transition.success
      ? await transitionAdminProduct(productId, transition.data.action === "activate" ? "activated" : "archived")
      : await updateAdminProduct(productId, body);
    return Response.json({ product }, { headers });
  } catch (error) {
    const status = error instanceof ProductManagementError ? error.status : error instanceof ZodError || error instanceof SyntaxError ? 400 : 503;
    return Response.json({ error: status === 503 ? "Product operation unavailable" : "Invalid or unauthorized request" }, { status, headers });
  }
}
