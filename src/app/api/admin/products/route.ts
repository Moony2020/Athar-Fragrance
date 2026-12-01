import { ZodError } from "zod";
import { createAdminProduct, listAdminProducts, ProductManagementError } from "@/server/admin/admin-product-management";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try { return Response.json(await listAdminProducts(new URL(request.url).searchParams.get("cursor") ?? undefined), { headers }); }
  catch (error) { return Response.json({ error: "Product operation unavailable" }, { status: error instanceof ProductManagementError ? error.status : error instanceof ZodError ? 400 : 503, headers }); }
}

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin || !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return Response.json({ error: "Invalid request" }, { status: 403, headers });
    const product = await createAdminProduct(await request.json());
    return Response.json({ product }, { status: 201, headers });
  } catch (error) {
    const status = error instanceof ProductManagementError ? error.status : error instanceof ZodError || error instanceof SyntaxError ? 400 : 503;
    return Response.json({ error: status === 503 ? "Product operation unavailable" : "Invalid or unauthorized request" }, { status, headers });
  }
}
