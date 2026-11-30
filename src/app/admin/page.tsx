import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { resolveCurrentAdminAuthorization } from "@/server/admin/current-authorization";
import { AdminAccountMenu } from "./AdminAccountMenu";
import { getAdminDashboardData } from "@/server/admin/admin-dashboard-read-model";
import styles from "./admin.module.css";

export const instant = false;

export default async function AdminPage() {
  await connection();
  if (process.env.NODE_ENV !== "development") notFound();

  const authorization = await resolveCurrentAdminAuthorization();
  if (authorization.kind === "unauthenticated") redirect("/admin/login");

  if (authorization.kind === "forbidden") {
    return <main className={styles.denied}><p className={styles.eyebrow}>ATHAR ADMIN</p><h1>Access denied</h1><p>You do not have permission to view this area.</p></main>;
  }

  const dashboard = await getAdminDashboardData();
  const adminInitial = Array.from(dashboard.adminDisplayName.trim())[0]?.toLocaleUpperCase("sv-SE") ?? "A";
  const currency = new Intl.NumberFormat("sv-SE", { style: "currency", currency: "SEK", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", day: "numeric", month: "short", year: "numeric" });
  const dateTime = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const periodLabel = `${date.format(dashboard.periodStart)} – ${date.format(dashboard.requestedAt)}`;
  const maxDailySales = Math.max(1, ...dashboard.dailyRevenue.map((day) => day.salesTotalMinor));
  const statusTotal = dashboard.orderStatuses.reduce((total, status) => total + status.count, 0);
  const statusColors = ["#d9ad65", "#cbbba4", "#5b88df", "#6a9f7a", "#e6534f"];
  let statusPercent = 0;
  const statusGradient = statusTotal === 0 ? "#eee8df" : dashboard.orderStatuses.map((status, index) => {
    const start = statusPercent;
    statusPercent += (status.count / statusTotal) * 100;
    return `${statusColors[index % statusColors.length]} ${start}% ${statusPercent}%`;
  }).join(",");

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} aria-label="Admin navigation">
        <a className={styles.brandBlock} href="/admin" aria-label="ATHAR admin dashboard">
          <span className={styles.brand}>ATHAR</span>
          <span className={styles.brandCaption}>HAUTE PARFUMERIE</span>
        </a>
        <nav className={styles.nav}>
          <a className={styles.navLink} href="/admin" aria-current="page">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.8 12 3l9 7.8v9.1a1.1 1.1 0 0 1-1.1 1.1h-5.2v-6.3H9.3V21H4.1A1.1 1.1 0 0 1 3 19.9z" /></svg>
            <span>Dashboard</span>
          </a>
          <span className={styles.navSectionLabel}>STORE</span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20.6 13.4-7.2 7.2a2 2 0 0 1-2.8 0L3.4 13.4a2 2 0 0 1 0-2.8l7.2-7.2a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v7a2 2 0 0 1-.4 1.6Z"/><circle cx="16" cy="8" r="1.2"/></svg><span>Products</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={styles.navSubitem}>All products</span><span className={styles.navSubitem}>Add product</span><span className={styles.navSubitem}>Brands</span><span className={styles.navSubitem}>Collections</span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4zM8 3v4m8-4v4M4 10h16"/></svg><span>Inventory</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4zM8 3v4m8-4v4M4 10h16"/></svg><span>Orders</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg><span>Customers</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20.6 13.4-7.2 7.2a2 2 0 0 1-2.8 0L3.4 13.4a2 2 0 0 1 0-2.8l7.2-7.2a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v7a2 2 0 0 1-.4 1.6Z"/><circle cx="16" cy="8" r="1.2"/></svg><span>Discounts</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg><span>Reviews</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="m4 7 8 6 8-6"/></svg><span>Emails</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V12m5 8V7m5 13V4m5 16v-9"/></svg><span>Statistics</span><span className={styles.comingSoon}>Soon</span></span>
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`} aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M19.14 12.94c.04-.3.06-.62.06-.94s-.02-.64-.07-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.23 7.23 0 0 0-1.63-.95l-.36-2.54A.49.49 0 0 0 13.88 2h-3.76a.49.49 0 0 0-.49.41L9.27 4.95c-.59.23-1.14.55-1.63.95l-2.39-.96a.5.5 0 0 0-.61.22L2.72 8.48a.5.5 0 0 0 .12.64l2.02 1.58c-.04.3-.06.62-.06.94s.02.64.07.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.12.21.36.3.61.22l2.39-.96c.49.4 1.04.72 1.63.95l.36 2.54c.04.24.25.41.49.41h3.76c.24 0 .45-.17.49-.41l.36-2.54c.59-.23 1.14-.55 1.63-.95l2.39.96c.23.09.49-.01.61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.02-1.58ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg><span>Site settings</span><span className={styles.comingSoon}>Soon</span></span>
        </nav>
        <div className={styles.sidebarFoot}><a href="/">← <span>Back to Home Page</span></a></div>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <label className={styles.search}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 4.5 4.5"/></svg><input aria-label="Search dashboard — coming soon" placeholder="Search orders, customers, products… · Coming soon" disabled /></label>
          <div className={styles.account}><button className={styles.topbarIcon} type="button" disabled aria-label="Notifications coming soon" title="Notifications coming soon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4"/></svg></button><button className={styles.topbarIcon} type="button" disabled aria-label="Theme toggle coming soon" title="Theme toggle coming soon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button><AdminAccountMenu initial={adminInitial} /></div>
        </header>

        <main className={styles.content}>
          <div className={styles.periodRow}>
            <div className={styles.period}><span className={styles.calendarIcon} aria-hidden="true">▦</span><span>Last 30 days</span><span className={styles.periodDates}>{periodLabel}</span></div>
          </div>

          <section className={styles.metrics} aria-label={`Store overview for ${periodLabel}`}>
            <article className={styles.metricCard}>
              <span className={styles.metricIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg></span>
              <div><p className={styles.metricLabel}>Total orders</p><p className={styles.metricValue}>{dashboard.orderCount.toLocaleString("sv-SE")}</p><p className={styles.metricHint}>Created in the last 30 days</p></div>
            </article>
            <article className={styles.metricCard}>
              <span className={styles.metricIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><ellipse cx="9" cy="6" rx="6" ry="3"/><path d="M3 6v5c0 1.7 2.7 3 6 3s6-1.3 6-3V6M3 11v5c0 1.7 2.7 3 6 3 1.1 0 2.1-.2 3-.5"/><ellipse cx="17" cy="15" rx="5" ry="2.5"/><path d="M12 15v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4"/></svg></span>
              <div><p className={styles.metricLabel}>Sales total</p><p className={styles.metricValue}>{currency.format(dashboard.salesTotalMinor / 100)}</p><p className={styles.metricHint}>SEK · last 30 days</p></div>
            </article>
            <article className={styles.metricCard}><span className={styles.metricIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0m1-11a3 3 0 1 1 0-6m1 10a5 5 0 0 1 4 5"/></svg></span><div><p className={styles.metricLabel}>New customers</p><p className={styles.metricValue}>{dashboard.newCustomerCount.toLocaleString("sv-SE")}</p><p className={styles.metricHint}>Joined in the last 30 days</p></div></article>
            <article className={styles.metricCard}><span className={styles.metricIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3 21 8v8l-9 5-9-5V8l9-5Z"/><path d="m3 8 9 5 9-5m-9 5v8"/></svg></span><div><p className={styles.metricLabel}>Out of stock</p><p className={styles.metricValue}>{dashboard.outOfStockVariantCount.toLocaleString("sv-SE")}</p><p className={styles.metricHint}>Active variants at zero stock</p></div></article>
            <article className={styles.metricCard}><span className={styles.metricIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 20V12m5 8V7m5 13V4m5 16v-9"/></svg></span><div><p className={styles.metricLabel}>Conversion rate</p><p className={`${styles.metricValue} ${styles.metricUnavailable}`}>Not tracked</p><p className={styles.metricHint}>Store visit analytics are not connected</p></div></article>
            <article className={styles.metricCard}><span className={styles.metricIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14-5L4 8m0-5v5h5m-5 5a8 8 0 0 0 14 5l2-2m0 5v-5h-5"/></svg></span><div><p className={styles.metricLabel}>Returning customers</p><p className={styles.metricValue}>{dashboard.returningCustomerCount.toLocaleString("sv-SE")}</p><p className={styles.metricHint}>Placed 2+ orders in this period</p></div></article>
          </section>

          {dashboard.ordersWithoutSupportedAmount > 0 && <p className={styles.dataNote} role="status">{dashboard.ordersWithoutSupportedAmount.toLocaleString("sv-SE")} orders in this period have no supported SEK amount and are excluded from sales total.</p>}

          <section className={styles.analyticsGrid} aria-label="Revenue and order status">
            <article className={styles.chartPanel}>
              <div className={styles.panelHeading}><div><p className={styles.eyebrow}>LAST 30 DAYS</p><h2>Revenue overview</h2></div><span className={styles.legend}><i />Revenue</span></div>
              {dashboard.dailyRevenue.length === 0 ? <div className={styles.chartEmpty}>No orders in this period.</div> : <div className={styles.barChart} role="img" aria-label="Daily sales totals for the last 30 days">
                {dashboard.dailyRevenue.map((day) => <div className={styles.barColumn} key={day.date} title={`${day.date}: ${currency.format(day.salesTotalMinor / 100)}, ${day.orderCount} orders`}><span className={styles.barValue}>{day.salesTotalMinor ? currency.format(day.salesTotalMinor / 100) : ""}</span><span className={styles.bar} style={{ height: `${Math.max(4, (day.salesTotalMinor / maxDailySales) * 100)}%` }} /><span className={styles.barDate}>{day.date.slice(8)}</span></div>)}
              </div>}
            </article>
            <article className={styles.statusPanel}>
              <div className={styles.panelHeading}><div><p className={styles.eyebrow}>CURRENT MODEL</p><h2>Order status</h2></div></div>
              {statusTotal === 0 ? <div className={styles.chartEmpty}>No orders to summarize.</div> : <>
                <div className={styles.statusSummary}><div className={styles.statusDonut} style={{ background: `conic-gradient(${statusGradient})` }}><div><strong>{statusTotal.toLocaleString("sv-SE")}</strong><span>Orders</span></div></div>
                  <ul className={styles.statusList}>{dashboard.orderStatuses.map((status, index) => <li key={status.label}><span><i style={{ backgroundColor: statusColors[index % statusColors.length] }} />{status.label}</span><strong>{status.count.toLocaleString("sv-SE")}</strong></li>)}</ul>
                </div><p className={styles.panelNote}>Only statuses stored by the current order model are shown.</p>
              </>}
            </article>
          </section>

          <section className={styles.dashboardLower}>
          <section className={styles.ordersPanel} aria-labelledby="recent-orders-title">
            <div className={styles.panelHeading}><div><p className={styles.eyebrow}>YOUR STORE</p><h2 id="recent-orders-title">Recent orders</h2></div><span className={styles.orderCount}>{dashboard.recentOrders.length} latest</span></div>
            {dashboard.recentOrders.length === 0 ? (
              <div className={styles.emptyState}><span className={styles.emptyIcon} aria-hidden="true">◇</span><h3>No orders yet</h3><p>Orders will appear here when they are recorded in your development store.</p></div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.ordersTable}>
                  <thead><tr><th scope="col">Order</th><th scope="col">Date</th><th scope="col">Payment</th><th scope="col">Fulfillment</th><th scope="col" className={styles.amountCell}>Total</th></tr></thead>
                  <tbody>{dashboard.recentOrders.map((order) => <tr key={order.orderId}>
                    <th scope="row" className={styles.orderNumber}>{order.orderId}</th>
                    <td>{dateTime.format(order.createdAt)}</td>
                    <td><span className={`${styles.status} ${order.paymentStatus === "paid" ? styles.statusPaid : styles.statusNeutral}`}>{order.paymentStatus}</span></td>
                    <td><span className={`${styles.status} ${order.fulfillmentStatus === "delivered" ? styles.statusDelivered : styles.statusNeutral}`}>{order.fulfillmentStatus}</span></td>
                    <td className={styles.amountCell}>{order.currency === "SEK" && order.grandTotalMinor !== undefined ? currency.format(order.grandTotalMinor / 100) : <span className={styles.missingAmount}>Not available</span>}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            )}
            <p className={styles.privacyNote}>Customer contact details are intentionally not shown.</p>
          </section>
          <div className={styles.sidePanels}>
            <section className={styles.stockPanel} aria-labelledby="stock-title"><div className={styles.panelHeading}><div><p className={styles.eyebrow}>INVENTORY</p><h2 id="stock-title">Out of stock</h2></div><span className={styles.orderCount}>{dashboard.outOfStockVariantCount} variants</span></div>
              {dashboard.outOfStockVariants.length === 0 ? <div className={styles.smallEmpty}>No active variants are out of stock.</div> : <ul className={styles.stockList}>{dashboard.outOfStockVariants.map((item) => <li key={item.sku}><span className={styles.stockBottle} aria-hidden="true">✧</span><span className={styles.stockName}>{item.productName}<small>SKU: {item.sku}</small></span><span className={styles.outBadge}>Out of stock</span></li>)}</ul>}
              <p className={styles.panelNote}>Low-stock thresholds are not configured yet.</p>
            </section>
            <section className={styles.stockPanel} aria-labelledby="reviews-title"><div className={styles.panelHeading}><div><p className={styles.eyebrow}>CUSTOMER VOICE</p><h2 id="reviews-title">Latest reviews</h2></div></div><div className={styles.smallEmpty}>Review data is not available yet.</div></section>
          </div>
          </section>
        </main>
      </div>
    </div>
  );
}
