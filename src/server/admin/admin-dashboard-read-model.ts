import "server-only";

import type { OrderDocument } from "@/orders/order-document";
import { resolveCurrentAdminAuthorization } from "@/server/admin/current-authorization";
import { databaseCollections } from "@/server/db/collections";
import { getDatabase } from "@/server/db/mongodb";
import { getServerEnvironment } from "@/server/env";
import { MongoUserRepository } from "@/server/identity/user-repository";

const DASHBOARD_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const RECENT_ORDER_LIMIT = 10;

export type AdminDashboardOrder = {
  orderId: string;
  createdAt: Date;
  paymentStatus: string;
  fulfillmentStatus: string;
  currency: string;
  grandTotalMinor?: number;
};

export type AdminDashboardDay = { date: string; orderCount: number; salesTotalMinor: number };
export type AdminDashboardStatus = { label: string; count: number };
export type AdminDashboardStockItem = { productName: string; sku: string; quantity: number };

export type AdminDashboardData = {
  adminDisplayName: string;
  requestedAt: Date;
  periodStart: Date;
  orderCount: number;
  salesTotalMinor: number;
  ordersWithoutSupportedAmount: number;
  newCustomerCount: number;
  returningCustomerCount: number;
  dailyRevenue: AdminDashboardDay[];
  orderStatuses: AdminDashboardStatus[];
  outOfStockVariantCount: number;
  outOfStockVariants: AdminDashboardStockItem[];
  recentOrders: AdminDashboardOrder[];
};

type DashboardTotals = {
  orderCount?: number;
  salesTotalMinor?: number;
  ordersWithoutSupportedAmount?: number;
};

/** Read model for the local Admin dashboard. It never returns customer data. */
export async function getAdminDashboardData(requestedAt = new Date()): Promise<AdminDashboardData> {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("The Admin dashboard is available in local development only.");
  }

  const authorization = await resolveCurrentAdminAuthorization();
  if (authorization.kind !== "authorized") {
    throw new Error("Admin authorization is required to read dashboard data.");
  }

  const { MONGODB_DB_NAME } = getServerEnvironment();
  if (MONGODB_DB_NAME !== "athar_development") {
    throw new Error("The Admin dashboard may read athar_development only.");
  }

  const database = await getDatabase();
  const admin = await new MongoUserRepository().findByUserId(authorization.userId);
  const orders = database.collection<OrderDocument>(databaseCollections.orders);
  const periodStart = new Date(requestedAt.getTime() - DASHBOARD_WINDOW_MS);
  const periodMatch = { createdAt: { $gte: periodStart, $lte: requestedAt } };
  const supportedAmount = { $and: [{ $eq: ["$currency", "SEK"] }, { $isNumber: "$grandTotalMinor" }, { $gte: ["$grandTotalMinor", 0] }] };

  const totals = await orders.aggregate<DashboardTotals>([
    { $match: periodMatch },
    {
      $group: {
        _id: null,
        orderCount: { $sum: 1 },
        salesTotalMinor: {
          $sum: { $cond: [supportedAmount, "$grandTotalMinor", 0] },
        },
        ordersWithoutSupportedAmount: {
          $sum: { $cond: [supportedAmount, 0, 1] },
        },
      },
    },
    { $project: { _id: 0, orderCount: 1, salesTotalMinor: 1, ordersWithoutSupportedAmount: 1 } },
  ]).next();

  const [newCustomerCount, returningCustomers, dailyRevenue, orderStatuses, stockResult] = await Promise.all([
    database.collection(databaseCollections.users).countDocuments({ role: "customer", createdAt: periodMatch.createdAt }),
    orders.aggregate<{ count: number }>([
      { $match: { ...periodMatch, ownerType: "user" } },
      { $group: { _id: "$ownerId", orders: { $sum: 1 } } },
      { $match: { orders: { $gte: 2 } } },
      { $count: "count" },
    ]).next(),
    orders.aggregate<AdminDashboardDay>([
      { $match: periodMatch },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Europe/Stockholm" } },
          orderCount: { $sum: 1 },
          salesTotalMinor: { $sum: { $cond: [supportedAmount, "$grandTotalMinor", 0] } },
        },
      },
      { $project: { _id: 0, date: "$_id", orderCount: 1, salesTotalMinor: 1 } },
      { $sort: { date: 1 } },
    ]).toArray(),
    orders.aggregate<{ _id: { paymentStatus: string; fulfillmentStatus: string }; count: number }>([
      { $match: periodMatch },
      { $group: { _id: { paymentStatus: "$paymentStatus", fulfillmentStatus: "$fulfillmentStatus" }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]).toArray(),
    database.collection(databaseCollections.products).aggregate<{
      summary: Array<{ count: number }>;
      items: AdminDashboardStockItem[];
    }>([
      { $match: { status: "active" } },
      { $unwind: "$variants" },
      { $match: { "variants.isActive": true, "variants.inventoryQuantity": 0 } },
      {
        $facet: {
          summary: [{ $count: "count" }],
          items: [
            { $sort: { name: 1, "variants.sku": 1 } },
            { $limit: 5 },
            { $project: { _id: 0, productName: "$name", sku: "$variants.sku", quantity: "$variants.inventoryQuantity" } },
          ],
        },
      },
    ]).next(),
  ]);

  const recentOrders = await orders
    .find<AdminDashboardOrder>({}, {
      projection: {
        _id: 0,
        orderId: 1,
        createdAt: 1,
        paymentStatus: 1,
        fulfillmentStatus: 1,
        currency: 1,
        grandTotalMinor: 1,
      },
    })
    .sort({ createdAt: -1 })
    .limit(RECENT_ORDER_LIMIT)
    .toArray();

  return {
    adminDisplayName: admin?.displayName?.trim() || "Admin",
    requestedAt,
    periodStart,
    orderCount: totals?.orderCount ?? 0,
    salesTotalMinor: totals?.salesTotalMinor ?? 0,
    ordersWithoutSupportedAmount: totals?.ordersWithoutSupportedAmount ?? 0,
    newCustomerCount,
    returningCustomerCount: returningCustomers?.count ?? 0,
    dailyRevenue,
    orderStatuses: orderStatuses.map((status) => ({
      label: `${status._id.paymentStatus} · ${status._id.fulfillmentStatus}`,
      count: status.count,
    })),
    outOfStockVariantCount: stockResult?.summary[0]?.count ?? 0,
    outOfStockVariants: stockResult?.items ?? [],
    recentOrders: recentOrders.map((order) => ({
      orderId: String(order.orderId),
      createdAt: order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt),
      paymentStatus: String(order.paymentStatus ?? "unknown"),
      fulfillmentStatus: String(order.fulfillmentStatus ?? "unknown"),
      currency: String(order.currency ?? ""),
      ...(typeof order.grandTotalMinor === "number" ? { grandTotalMinor: order.grandTotalMinor } : {}),
    })),
  };
}
