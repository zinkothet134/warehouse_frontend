import { T, useT, useLanguage } from "../i18n/LanguageContext";
import { jwtDecode } from "jwt-decode";
import { Link } from "react-router-dom";
import { exportBusinessReport, fetchFinanceSnapshot, summariseFinances } from "../utils/dashboardReports";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CircleDollarSign,
  Package,
  ShoppingBag,
  Store,
  TrendingUp,
  Wallet,
  HandCoins,
  Landmark,
  Download,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import api from "../libs/api";

const RANGE_OPTIONS = [
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
  { label: "Last 90 days", value: "90d" },
  { label: "This year", value: "year" },
];

const PIE_COLORS = ["#2563eb", "#0f766e", "#f59e0b", "#8b5cf6"];

const EMPTY_ANALYTICS = {
  summary: {
    total_revenue: 0,
    retail_revenue: 0,
    wholesale_revenue: 0,
    total_orders: 0,
    average_order_value: 0,
    total_profit: 0,
    retail_profit: 0,
    wholesale_profit: 0,
    profit_margin: 0,
    revenue_change: null,
  },
  revenue_by_date: [],
  profit_by_date: [],
  sales_mix: [],
  top_products: [],
  order_volume_by_date: [],
};

const formatMoney = (value) =>
  `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(Number(value || 0))} MMK`;

const formatNumber = (value) =>
  new Intl.NumberFormat("en-US").format(Number(value || 0));

function useScreenSize() {
  const [screen, setScreen] = useState(() => ({
    isMobile: typeof window !== "undefined" ? window.innerWidth < 768 : false,
    isSmallMobile:
      typeof window !== "undefined" ? window.innerWidth < 480 : false,
  }));

  useEffect(() => {
    const handleResize = () => {
      setScreen({
        isMobile: window.innerWidth < 768,
        isSmallMobile: window.innerWidth < 480,
      });
    };

    window.addEventListener("resize", handleResize);
    handleResize();

    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return screen;
}

function MetricCard({ label, value, icon, helper, change, tone, isMobile }) {
  const hasChange = change !== null && change !== undefined;
  const isPositive = Number(change) >= 0;

  return (
    <article
      style={{
        ...styles.metricCard,
        ...(isMobile ? styles.metricCardMobile : {}),
      }}
    >
      <div style={styles.metricTopRow}>
        <div style={{ minWidth: 0 }}>
          <p style={styles.metricLabel}>{label}</p>
          <strong
            style={{
              ...styles.metricValue,
              ...(isMobile ? styles.metricValueMobile : {}),
            }}
          >
            {value}
          </strong>
        </div>

        <div
          style={{
            ...styles.metricIcon,
            ...tone,
            ...(isMobile ? styles.metricIconMobile : {}),
          }}
        >
          {icon}
        </div>
      </div>

      {hasChange ? (
        <div style={styles.metricFooter}>
          <span
            style={{
              ...styles.changeBadge,
              ...(isPositive ? styles.changePositive : styles.changeNegative),
            }}
          >
            {isPositive ? (
              <ArrowUpRight size={14} />
            ) : (
              <ArrowDownRight size={14} />
            )}
            {Math.abs(Number(change)).toFixed(1)}%
          </span>

          <span style={styles.metricHelper}><T text={"vs previous period"} /></span>
        </div>
      ) : (
        <span style={styles.metricHelper}>{helper}</span>
      )}
    </article>
  );
}

function EmptyChart({ message }) {
  return (
    <div style={styles.emptyChart}>
      <BarChart3 size={34} />
      <span>{message}</span>
    </div>
  );
}

export default function Dashboard() {
  const t = useT();
  const { language } = useLanguage();
  const tx = (en, my) => language === "my" ? my : en;
  const { isMobile, isSmallMobile } = useScreenSize();
  const [finance, setFinance] = useState(null);
  const [financeLoading, setFinanceLoading] = useState(true);
  const [financeError, setFinanceError] = useState("");
  const [financeRefresh, setFinanceRefresh] = useState(0);
  const [exporting, setExporting] = useState("");
  const [exportNotice, setExportNotice] = useState("");

  const isAdmin = useMemo(() => {
    try {
      const token = localStorage.getItem("access");
      return Boolean(token && jwtDecode(token).role === "ADMIN");
    } catch { return false; }
  }, []);

  useEffect(() => {
    let mounted = true;
    setFinanceLoading(true);
    setFinanceError("");
    fetchFinanceSnapshot().then((data) => {
      if (mounted) setFinance(summariseFinances(data));
    }).catch((e) => {
      console.error("Unable to retrieve full receivables/payables:", e);
      if (mounted) { setFinance(null); setFinanceError(e.message || "Financial data unavailable."); }
    }).finally(() => { if (mounted) setFinanceLoading(false); });
    return () => { mounted = false; };
  }, [financeRefresh]);

  const handleReport = async (kind) => {
    if (!isAdmin || exporting) return;
    setExporting(kind);
    setExportNotice("");
    try {
      const filename = await exportBusinessReport(kind);
      setExportNotice(tx(`Downloaded ${filename}`, `ဒေါင်းလုဒ် ပြီးပါပြီ — ${filename}`));
    } catch (e) {
      console.error("Excel export failed:", e);
      setExportNotice(tx(`Export failed: ${e.message}`, `Excel ထုတ်ယူမှု မအောင်မြင်ပါ — ${e.message}`));
    } finally {
      setExporting("");
    }
  };

  const [range, setRange] = useState("30d");
  const [analytics, setAnalytics] = useState(EMPTY_ANALYTICS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;

    const loadAnalytics = async () => {
      setLoading(true);
      setError("");

      try {
        const response = await api.get(
          `sales/dashboard/analytics/?range=${range}`,
        );

        const data = response.data || {};

        if (!isMounted) return;

        setAnalytics({
          summary: {
            ...EMPTY_ANALYTICS.summary,
            ...(data.summary || {}),
          },
          revenue_by_date: data.revenue_by_date || [],
          profit_by_date: data.profit_by_date || [],
          sales_mix: data.sales_mix || [],
          top_products: data.top_products || [],
          order_volume_by_date: data.order_volume_by_date || [],
        });
      } catch (requestError) {
        console.error("Could not load dashboard analytics:", requestError);

        if (isMounted) {
          setAnalytics(EMPTY_ANALYTICS);
          setError(
            "Analytics are not available yet. Please check the dashboard API endpoint.",
          );
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadAnalytics();

    return () => {
      isMounted = false;
    };
  }, [range]);

  const summary = analytics.summary;

  const revenueTrend = useMemo(
    () =>
      analytics.revenue_by_date.map((item) => ({
        date: item.date || item.label,
        retail: Number(item.retail_revenue ?? item.retail ?? 0),
        wholesale: Number(item.wholesale_revenue ?? item.wholesale ?? 0),
      })),
    [analytics.revenue_by_date],
  );

  const profitTrend = useMemo(
    () =>
      analytics.profit_by_date.map((item) => ({
        date: item.date || item.label,
        retail_profit: Number(item.retail_profit ?? 0),
        wholesale_profit: Number(item.wholesale_profit ?? 0),
      })),
    [analytics.profit_by_date],
  );

  const fallbackSalesMix = useMemo(
    () =>
      [
        {
          name: "Retail",
          value: Number(summary.retail_revenue || 0),
        },
        {
          name: "Wholesale",
          value: Number(summary.wholesale_revenue || 0),
        },
      ].filter((item) => item.value > 0),
    [summary.retail_revenue, summary.wholesale_revenue],
  );

  const salesMix = useMemo(() => {
    const apiMix = analytics.sales_mix
      .map((item) => ({
        name: item.sale_type || item.order_type || item.name || "Other",
        value: Number(item.revenue || item.total_revenue || item.value || 0),
      }))
      .filter((item) => item.value > 0);

    return apiMix.length > 0 ? apiMix : fallbackSalesMix;
  }, [analytics.sales_mix, fallbackSalesMix]);

  const topProducts = useMemo(
    () =>
      analytics.top_products.map((item) => ({
        name: item.product_name || item.name || item.sku || "Unknown product",
        revenue: Number(item.total_revenue || item.revenue || 0),
      })),
    [analytics.top_products],
  );

  const orderVolume = useMemo(
    () =>
      analytics.order_volume_by_date.map((item) => ({
        date: item.date || item.label,
        orders: Number(item.order_count || item.orders || 0),
      })),
    [analytics.order_volume_by_date],
  );

  const chartMargin = isMobile
    ? { top: 8, right: 4, left: -28, bottom: 0 }
    : { top: 8, right: 8, left: -16, bottom: 0 };

  const topProductMargin = isMobile
    ? { top: 0, right: 6, left: 8, bottom: 0 }
    : { top: 0, right: 12, left: 28, bottom: 0 };

  const chartHeight = isSmallMobile ? "230px" : isMobile ? "260px" : "320px";

  return (
    <main
      style={{
        ...styles.page,
        ...(isMobile ? styles.pageMobile : {}),
      }}
    >
      <header
        style={{
          ...styles.header,
          ...(isMobile ? styles.headerMobile : {}),
        }}
      >
        <div style={{ minWidth: 0 }}>
          <p style={styles.eyebrow}><T text={"Business performance"} /></p>

          <h1
            style={{
              ...styles.title,
              ...(isMobile ? styles.titleMobile : {}),
            }}
          >
            <T text={"Sales dashboard"} /></h1>

          <p
            style={{
              ...styles.subtitle,
              ...(isMobile ? styles.subtitleMobile : {}),
            }}
          >
            <T text={"Follow retail and wholesale revenue, gross profit, product\n            performance, and daily sales activity."} /></p>
        </div>

        <label
          style={{
            ...styles.rangeControl,
            ...(isMobile ? styles.rangeControlMobile : {}),
          }}
        >
          <CalendarDays size={17} />

          <select
            value={range}
            onChange={(event) => setRange(event.target.value)}
            style={styles.rangeSelect}
          >
            {RANGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </header>

      {error && <div style={styles.errorBanner}>{error}</div>}

      <section
        style={{
          ...styles.metricsGrid,
          ...(isMobile ? styles.metricsGridMobile : {}),
        }}
      >
        <MetricCard
          label={t("Total sales")}
          value={formatMoney(summary.total_revenue)}
          icon={<CircleDollarSign size={isMobile ? 20 : 22} />}
          change={summary.revenue_change}
          helper="All retail and wholesale revenue"
          tone={styles.blueIcon}
          isMobile={isMobile}
        />

        <MetricCard
          label={t("Retail sales")}
          value={formatMoney(summary.retail_revenue)}
          icon={<Store size={isMobile ? 20 : 22} />}
          helper="Direct customer purchases"
          tone={styles.tealIcon}
          isMobile={isMobile}
        />

        <MetricCard
          label={t("Wholesale sales")}
          value={formatMoney(summary.wholesale_revenue)}
          icon={<ShoppingBag size={isMobile ? 20 : 22} />}
          helper="Bulk and reseller purchases"
          tone={styles.amberIcon}
          isMobile={isMobile}
        />

        <MetricCard
          label={t("Gross profit")}
          value={formatMoney(summary.total_profit)}
          icon={<TrendingUp size={isMobile ? 20 : 22} />}
          helper={`${Number(summary.profit_margin || 0).toFixed(
            1,
          )}% profit margin`}
          tone={styles.profitIcon}
          isMobile={isMobile}
        />

        <MetricCard
          label={t("Average order value")}
          value={formatMoney(summary.average_order_value)}
          icon={<Package size={isMobile ? 20 : 22} />}
          helper={`${formatNumber(summary.total_orders)} completed orders`}
          tone={styles.violetIcon}
          isMobile={isMobile}
        />
      </section>

      <section style={dashExtras.section} aria-label="Exchange activity">
        <h2 style={dashExtras.sectionHeading}>{tx("Exchange activity", "လဲလှယ်မှုစာရင်း")}</h2>
        <p style={dashExtras.sectionSub}>{tx("Selected date range. Original sales and gross profit above exclude exchange differences and costs.", "ရွေးချယ်ထားသော ရက်စွဲအတွင်း။ အထက်ပါ မူလအရောင်းနှင့် အကြမ်းအမြတ်တွင် လဲလှယ်ငွေကွာခြားချက်နှင့် ကုန်ကျစရိတ် မပါဝင်ပါ။")}</p>
        <div style={dashExtras.financialGrid}>
          <div><strong>{tx("Completed exchanges", "ပြီးစီးသော လဲလှယ်မှုများ")}</strong><p>{formatNumber(summary.exchange_count)}</p></div>
          <div><strong>{tx("Additional payments received", "ထပ်မံလက်ခံရရှိငွေ")}</strong><p>{formatMoney(summary.exchange_additional_paid)}</p></div>
          <div><strong>{tx("Replacement stock cost", "လဲပေးသောပစ္စည်း တန်ဖိုး (ဝယ်ရင်းဈေး)")}</strong><p>{formatMoney(summary.exchange_replacement_cost)}</p></div>
        </div>
      </section>

      {isAdmin && summary.reconciliation && <section style={dashExtras.section} aria-label="Financial reconciliation">
        <h2 style={dashExtras.sectionHeading}>{tx("Adjusted financial activity", "ပြင်ဆင်ပြီး ငွေစာရင်း")}</h2>
        <p style={dashExtras.sectionSub}>{tx("Selected period, Myanmar time. Estimated margin excludes supplier recoveries, warehouse losses and overhead. Recorded cash flow is not a bank balance.", "မြန်မာစံတော်ချိန် ရွေးချယ်ရက်အပိုင်းအခြား။ ခန့်မှန်းအမြတ်တွင် ပေးသွင်းသူပြန်ရမှု၊ ဂိုဒေါင်ဆုံးရှုံးမှုနှင့် အထွေထွေစရိတ် မပါပါ။")}</p>
        <div style={dashExtras.financialGrid}>
          <div><strong>{tx("Adjusted sales", "ပြင်ဆင်ပြီး ရောင်းအား")}</strong><p>{formatMoney(summary.reconciliation.net_sales)}</p></div>
          <div><strong>{tx("Estimated margin before supplier recovery", "ပေးသွင်းသူထံမှ ပြန်ရမှု မပါသေးသော ခန့်မှန်းအမြတ်")}</strong><p>{formatMoney(summary.reconciliation.estimated_margin_before_supplier_recovery)}</p></div>
          <div><strong>{tx("Recorded trade cash flow", "ကုန်ရောင်းဝယ်မှု ငွေအဝင်အထွက်")}</strong><p>{formatMoney(summary.reconciliation.recorded_trade_cash_flow)}</p></div>
        </div>
        <Link to="/returns">{tx("Open Returns & Exchanges → Quality analytics for details and CSV", "ပြန်အပ် / လဲလှယ်မှု → အရည်အသွေးသုံးသပ်ချက်တွင် အသေးစိတ်နှင့် CSV ကြည့်ရန်")}</Link>
      </section>}

      {/* Financial balances: all-time snapshots, independent of the sales chart range */}
      <section style={dashExtras.section} aria-label="Customer and supplier outstanding balances">
        <div style={dashExtras.headingRow}>
          <div>
            <h2 style={dashExtras.sectionHeading}>{tx("Outstanding balances", "ရရန် / ပေးရန် ကျန်ငွေများ")}</h2>
            <p style={dashExtras.sectionSub}>{tx("All-time balances · not restricted by the sales date filter", "စုစုပေါင်း လက်ကျန်ငွေများ (အထက်ပါ ရက်စွဲ Filter နှင့် မသက်ဆိုင်ပါ)")}</p>
          </div>
          <button type="button" style={dashExtras.secondaryButton} onClick={() => setFinanceRefresh((n) => n + 1)} disabled={financeLoading}>
            <RefreshCw size={16} /> {tx("Refresh balances", "ကျန်ငွေစာရင်း ပြန်ယူရန်")}
          </button>
        </div>
        {financeError && <div style={styles.errorBanner} role="alert">{tx("Could not load complete outstanding records:", "ကျန်ငွေစာရင်းအပြည့်အစုံ မရနိုင်ပါ —")} {financeError}</div>}
        <div style={dashExtras.financialGrid}>
          <div style={dashExtras.balanceCard}>
            <span style={dashExtras.kpiLabel}><HandCoins size={17} /> {tx("Customers owe us", "ဖောက်သည်များထံမှ ရရန်ကျန်ငွေ")}</span>
            <strong style={dashExtras.kpiValue}>{financeLoading || !finance ? "—" : formatMoney(finance.customerOutstanding)}</strong>
            {finance && !financeLoading && <span style={dashExtras.muted}>{tx("Includes opening receivables:", "စာရင်းဟောင်း ရရန်ငွေ အပါအဝင်:")} {formatMoney(finance.customerOpening)}</span>}
            <span style={dashExtras.muted}>{finance && !financeLoading ? `${finance.overdueCustomerCount} ${tx("overdue orders", "ရက်လွန်အော်ဒါ")}` : tx("Verifying balances...", "ကျန်ငွေများ စစ်ဆေးနေသည်...")}</span>
          </div>
          <div style={dashExtras.balanceCard}>
            <span style={dashExtras.kpiLabel}><Wallet size={17} /> {tx("We owe suppliers", "ပေးသွင်းသူများအား ပေးရန်ကျန်ငွေ")}</span>
            <strong style={dashExtras.kpiValue}>{financeLoading || !finance ? "—" : formatMoney(finance.supplierOutstanding)}</strong>
            {finance && !financeLoading && <span style={dashExtras.muted}>{tx("Includes opening payables:", "စာရင်းဟောင်း ပေးရန်ငွေ အပါအဝင်:")} {formatMoney(finance.supplierOpening)}</span>}
            <span style={dashExtras.muted}>{finance && !financeLoading ? `${finance.overdueSupplierCount} ${tx("overdue purchase orders", "ရက်ကျော်ကုန်မှာစာ")}` : tx("Verifying balances...", "ကျန်ငွေများ စစ်ဆေးနေသည်...")}</span>
          </div>
          <div style={dashExtras.balanceCard}>
            <span style={dashExtras.kpiLabel}><Landmark size={17} /> {tx("Net receivable position", "ရရန်နှင့် ပေးရန် ကွာခြားချက်")}</span>
            <strong style={{...dashExtras.kpiValue, color: finance && finance.netPosition < 0 ? "#b91c1c" : "#0f766e"}}>{financeLoading || !finance ? "—" : formatMoney(finance.netPosition)}</strong>
            <span style={dashExtras.muted}>{tx("Receivables minus payables (not cash in hand)", "ရရန်မှ ပေးရန်နုတ်ထားခြင်း (လက်ထဲရှိငွေ မဟုတ်ပါ)")}</span>
          </div>
        </div>
        {finance && !financeLoading && (
          <>
            <div style={dashExtras.noticeRow}>
              <AlertTriangle size={17} color="#b45309" />
              <span>{tx("Overdue customer balances:", "ရက်ကျော် ဖောက်သည်ရရန်ငွေ:")} <strong>{formatMoney(finance.overdueCustomerAmount)}</strong> · {tx("Overdue supplier balances:", "ရက်ကျော် ပေးသွင်းသူပေးရန်ငွေ:")} <strong>{formatMoney(finance.overdueSupplierAmount)}</strong></span>
            </div>
            {(finance.unverifiedSales > 0 || finance.unverifiedPurchases > 0) && (
              <p style={dashExtras.warning}>{tx("Unverified legacy records excluded from balances:", "မစစ်ဆေးရသေးသော အဟောင်းစာရင်းများကို ကျန်ငွေထဲ မထည့်ထားပါ:")} {finance.unverifiedSales} {tx("sales", "အရောင်း")}, {finance.unverifiedPurchases} {tx("purchases", "ဝယ်ယူမှု")}</p>
            )}
            <div style={dashExtras.dueGrid}>
              <div style={dashExtras.duePanel}>
                <h3 style={dashExtras.smallHeading}>{tx("Largest unpaid customer orders", "ရရန်ကျန်ငွေ အများဆုံး အရောင်းများ")}</h3>
                {finance.dueCustomers.length === 0 ? <p style={dashExtras.muted}>{tx("No verified unpaid sales.", "အတည်ပြုပြီး မချေရသေးသော အရောင်းမရှိပါ။")}</p> : finance.dueCustomers.map((o) => (
                  <div key={o.id} style={dashExtras.dueRow}>
                    <span style={dashExtras.dueName}>{o.customer_name || tx("Walk-in customer", "ဖောက်သည်အမည် မသွင်းထားပါ")}</span>
                    <span style={dashExtras.dueAmount}>{formatMoney(o.balance_due)}</span>
                  </div>
                ))}
                <Link to="/orders" style={dashExtras.pageLink}>{tx("Open order history", "အရောင်းမှတ်တမ်းဖွင့်ရန်")}</Link>
              </div>
              <div style={dashExtras.duePanel}>
                <h3 style={dashExtras.smallHeading}>{tx("Largest unpaid purchase orders", "ပေးရန်ကျန်ငွေ အများဆုံး ကုန်မှာစာများ")}</h3>
                {finance.dueSuppliers.length === 0 ? <p style={dashExtras.muted}>{tx("No verified unpaid purchases.", "အတည်ပြုပြီး မချေရသေးသော ဝယ်ယူမှုမရှိပါ။")}</p> : finance.dueSuppliers.map((o) => (
                  <div key={o.id} style={dashExtras.dueRow}>
                    <span style={dashExtras.dueName}>{o.supplier_name || `PO #${o.id}`}</span>
                    <span style={dashExtras.dueAmount}>{formatMoney(o.balance_due)}</span>
                  </div>
                ))}
                <Link to="/purchasing/purchase-orders" style={dashExtras.pageLink}>{tx("Open purchase orders", "ကုန်မှာစာများ ဖွင့်ရန်")}</Link>
                <Link to="/purchasing/suppliers" style={dashExtras.pageLink}>{tx("Supplier opening balances", "ပေးသွင်းသူ စာရင်းဟောင်း ပေးရန်ငွေ")}</Link>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Exports are generated on demand from every page of tenant-scoped API data. */}
      <section style={dashExtras.section} aria-label="Excel reports">
        <div style={dashExtras.headingRow}>
          <div>
            <h2 style={dashExtras.sectionHeading}>{tx("Excel report downloads", "Excel စာရင်းထုတ်ရန်")}</h2>
            <p style={dashExtras.sectionSub}>{tx("All available records · separate .xlsx workbooks for each report", "ရရှိနိုင်သော စာရင်းအားလုံးကို Excel ဖိုင်အဖြစ် ထုတ်ယူရန်")}</p>
          </div>
          <Download size={21} color="#2563eb" />
        </div>
        {isAdmin ? (
          <div style={dashExtras.exportGrid}>
            {[
              ["orders", "Sales Order History", "အရောင်းမှတ်တမ်း"],
              ["purchases", "Purchase Order History", "ဝယ်ယူမှုမှတ်တမ်း"],
              ["outstanding", "Outstanding Balances", "ရရန် / ပေးရန် ကျန်ငွေ"],
              ["returns", "Supplier Returns", "ပစ္စည်းပြန်အပ်မှုမှတ်တမ်း"],
              ["contacts", "Customer Names & Phones", "ဖောက်သည်အမည်နှင့် ဖုန်းနံပါတ်များ"],
            ].map(([kind, en, my]) => (
              <button type="button" key={kind} style={dashExtras.exportButton} disabled={Boolean(exporting)} onClick={() => handleReport(kind)}>
                {exporting === kind ? <RefreshCw size={17} /> : <Download size={17} />}
                <span>{exporting === kind ? tx("Preparing Excel...", "Excel ဖိုင်ထုတ်နေသည်...") : tx(en, my)}</span>
              </button>
            ))}
          </div>
        ) : <p style={dashExtras.muted}>{tx("Report downloads are shown to business Admin users only.", "Excel အစီရင်ခံစာ ထုတ်ယူရန် လုပ်ငန်း Admin ဖြစ်ရပါမည်။")}</p>}
        {exportNotice && <p style={dashExtras.exportMessage} role="status">{exportNotice}</p>}
        <p style={dashExtras.finePrint}>{tx("Returns report lists requests and dispatches, not supplier refunds or approved credits. Excel files may contain private contact details.", "ပြန်အပ်မှုအစီရင်ခံစာတွင် ပြန်အပ်ရန်တောင်းဆိုမှုနှင့် ပို့ဆောင်မှုသာပါပြီး supplier refund/credit မပါပါ။ Excel ဖိုင်များတွင် ကိုယ်ရေးအချက်အလက်များ ပါဝင်နိုင်သည်။")}</p>
      </section>

      <section
        style={{
          ...styles.primaryGrid,
          ...(isMobile ? styles.singleColumnGrid : {}),
        }}
      >
        <article
          style={{
            ...styles.chartCard,
            ...(isMobile ? styles.chartCardMobile : {}),
          }}
        >
          <div
            style={{
              ...styles.chartHeader,
              ...(isSmallMobile ? styles.chartHeaderMobile : {}),
            }}
          >
            <div>
              <h2 style={styles.chartTitle}><T text={"Revenue trend"} /></h2>
              <p style={styles.chartDescription}>
                <T text={"Daily retail and wholesale revenue over time."} /></p>
            </div>

            {!isSmallMobile && <span style={styles.tag}><T text={"Time series"} /></span>}
          </div>

          <div style={{ ...styles.largeChartArea, height: chartHeight }}>
            {t(loading ? (
              <div style={styles.loadingText}><T text={"Loading revenue trend..."} /></div>
            ) : revenueTrend.length === 0 ? (
              <EmptyChart message="No revenue data for this period." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={revenueTrend} margin={chartMargin}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />

                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={isMobile ? 24 : 12}
                    tick={{
                      fill: "#64748b",
                      fontSize: isMobile ? 10 : 12,
                    }}
                  />

                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={isMobile ? 42 : 56}
                    tick={{
                      fill: "#64748b",
                      fontSize: isMobile ? 10 : 12,
                    }}
                    tickFormatter={(value) =>
                      isMobile ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value) : formatMoney(value)
                    }
                  />

                  <Tooltip
                    formatter={(value) => formatMoney(value)}
                    contentStyle={styles.tooltipStyle}
                  />

                  <Legend
                    verticalAlign="top"
                    align={isMobile ? "center" : "right"}
                    iconType="circle"
                    wrapperStyle={{
                      fontSize: isMobile ? "11px" : "12px",
                    }}
                  />

                  <Line
                    type="monotone"
                    dataKey="retail"
                    name="Retail"
                    stroke="#2563eb"
                    strokeWidth={isMobile ? 2.5 : 3}
                    dot={false}
                    activeDot={{ r: 5 }}
                  />

                  <Line
                    type="monotone"
                    dataKey="wholesale"
                    name="Wholesale"
                    stroke="#0f766e"
                    strokeWidth={isMobile ? 2.5 : 3}
                    dot={false}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ))}
          </div>
        </article>

        <article
          style={{
            ...styles.chartCard,
            ...(isMobile ? styles.chartCardMobile : {}),
          }}
        >
          <div style={styles.chartHeader}>
            <div>
              <h2 style={styles.chartTitle}><T text={"Sales mix"} /></h2>
              <p style={styles.chartDescription}><T text={"Revenue share by sale type."} /></p>
            </div>
          </div>

          <div style={{ ...styles.pieChartArea, height: chartHeight }}>
            {t(loading ? (
              <div style={styles.loadingText}><T text={"Loading sales mix..."} /></div>
            ) : salesMix.length === 0 ? (
              <EmptyChart message="No retail or wholesale mix available." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={salesMix}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={isMobile ? 52 : 62}
                    outerRadius={isMobile ? 76 : 88}
                    paddingAngle={4}
                  >
                    {salesMix.map((item, index) => (
                      <Cell
                        key={`${item.name}-${index}`}
                        fill={PIE_COLORS[index % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>

                  <Tooltip
                    formatter={(value) => formatMoney(value)}
                    contentStyle={styles.tooltipStyle}
                  />

                  <Legend
                    verticalAlign="bottom"
                    iconType="circle"
                    wrapperStyle={{
                      fontSize: isMobile ? "11px" : "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ))}
          </div>
        </article>
      </section>

      <section style={styles.profitGrid}>
        <article
          style={{
            ...styles.chartCard,
            ...(isMobile ? styles.chartCardMobile : {}),
          }}
        >
          <div
            style={{
              ...styles.chartHeader,
              ...(isSmallMobile ? styles.chartHeaderMobile : {}),
            }}
          >
            <div>
              <h2 style={styles.chartTitle}><T text={"Gross profit trend"} /></h2>
              <p style={styles.chartDescription}>
                <T text={"Daily gross profit from retail and wholesale sales."} /></p>
            </div>

            {!isSmallMobile && (
              <span style={styles.profitTag}><T text={"Profit analysis"} /></span>
            )}
          </div>

          <div style={{ ...styles.largeChartArea, height: chartHeight }}>
            {t(loading ? (
              <div style={styles.loadingText}><T text={"Loading profit trend..."} /></div>
            ) : profitTrend.length === 0 ? (
              <EmptyChart message="No profit data available for this period." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={profitTrend} margin={chartMargin}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />

                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={isMobile ? 24 : 12}
                    tick={{
                      fill: "#64748b",
                      fontSize: isMobile ? 10 : 12,
                    }}
                  />

                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={isMobile ? 42 : 56}
                    tick={{
                      fill: "#64748b",
                      fontSize: isMobile ? 10 : 12,
                    }}
                    tickFormatter={(value) =>
                      isMobile ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value) : formatMoney(value)
                    }
                  />

                  <Tooltip
                    formatter={(value) => formatMoney(value)}
                    contentStyle={styles.tooltipStyle}
                  />

                  <Legend
                    verticalAlign="top"
                    align={isMobile ? "center" : "right"}
                    iconType="circle"
                    wrapperStyle={{
                      fontSize: isMobile ? "11px" : "12px",
                    }}
                  />

                  <Line
                    type="monotone"
                    dataKey="retail_profit"
                    name="Retail profit"
                    stroke="#7c3aed"
                    strokeWidth={isMobile ? 2.5 : 3}
                    dot={false}
                    activeDot={{ r: 5 }}
                  />

                  <Line
                    type="monotone"
                    dataKey="wholesale_profit"
                    name="Wholesale profit"
                    stroke="#16a34a"
                    strokeWidth={isMobile ? 2.5 : 3}
                    dot={false}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ))}
          </div>
        </article>
      </section>

      <section
        style={{
          ...styles.secondaryGrid,
          ...(isMobile ? styles.singleColumnGrid : {}),
        }}
      >
        <article
          style={{
            ...styles.chartCard,
            ...(isMobile ? styles.chartCardMobile : {}),
          }}
        >
          <div style={styles.chartHeader}>
            <div>
              <h2 style={styles.chartTitle}><T text={"Top products by revenue"} /></h2>
              <p style={styles.chartDescription}>
                <T text={"Products with the strongest sales value."} /></p>
            </div>
          </div>

          <div
            style={{
              ...styles.mediumChartArea,
              height: isSmallMobile ? "260px" : isMobile ? "280px" : "285px",
            }}
          >
            {t(loading ? (
              <div style={styles.loadingText}><T text={"Loading products..."} /></div>
            ) : topProducts.length === 0 ? (
              <EmptyChart message="No product ranking available." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topProducts.slice(0, isMobile ? 5 : 8)}
                  layout="vertical"
                  margin={topProductMargin}
                >
                  <CartesianGrid horizontal={false} stroke="#e2e8f0" />

                  <XAxis
                    type="number"
                    tickLine={false}
                    axisLine={false}
                    tick={{
                      fill: "#64748b",
                      fontSize: isMobile ? 10 : 12,
                    }}
                    tickFormatter={(value) =>
                      isMobile ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value) : formatMoney(value)
                    }
                  />

                  <YAxis
                    type="category"
                    dataKey="name"
                    width={isMobile ? 78 : 110}
                    tickLine={false}
                    axisLine={false}
                    tick={{
                      fill: "#475569",
                      fontSize: isMobile ? 10 : 12,
                    }}
                  />

                  <Tooltip
                    formatter={(value) => formatMoney(value)}
                    contentStyle={styles.tooltipStyle}
                  />

                  <Bar
                    dataKey="revenue"
                    name="Revenue"
                    fill="#2563eb"
                    radius={[0, 7, 7, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ))}
          </div>
        </article>

        <article
          style={{
            ...styles.chartCard,
            ...(isMobile ? styles.chartCardMobile : {}),
          }}
        >
          <div style={styles.chartHeader}>
            <div>
              <h2 style={styles.chartTitle}><T text={"Order volume"} /></h2>
              <p style={styles.chartDescription}>
                <T text={"Number of completed orders per day."} /></p>
            </div>
          </div>

          <div
            style={{
              ...styles.mediumChartArea,
              height: isSmallMobile ? "250px" : isMobile ? "270px" : "285px",
            }}
          >
            {t(loading ? (
              <div style={styles.loadingText}><T text={"Loading order volume..."} /></div>
            ) : orderVolume.length === 0 ? (
              <EmptyChart message="No order-volume data for this period." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={orderVolume} margin={chartMargin}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />

                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={isMobile ? 24 : 12}
                    tick={{
                      fill: "#64748b",
                      fontSize: isMobile ? 10 : 12,
                    }}
                  />

                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    width={isMobile ? 30 : 40}
                    tick={{
                      fill: "#64748b",
                      fontSize: isMobile ? 10 : 12,
                    }}
                  />

                  <Tooltip
                    formatter={(value) => formatNumber(value)}
                    contentStyle={styles.tooltipStyle}
                  />

                  <Bar
                    dataKey="orders"
                    name="Orders"
                    fill="#0f766e"
                    radius={[7, 7, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ))}
          </div>
        </article>
      </section>

      <section
        style={{
          ...styles.insightCard,
          ...(isMobile ? styles.insightCardMobile : {}),
        }}
      >
        <Package
          size={isMobile ? 20 : 21}
          color="#2563eb"
          style={{ flexShrink: 0 }}
        />

        <div>
          <strong style={styles.insightTitle}>
            <T text={"Why profit analysis matters"} /></strong>

          <p style={styles.insightText}>
            <T text={"Revenue shows how much you sold, while gross profit shows how much\n            money remains after product cost. This helps you compare whether\n            retail or wholesale sales are more profitable."} /></p>
        </div>
      </section>
    </main>
  );
}

const styles = {
  page: {
    width: "100%",
    minHeight: "100%",
    boxSizing: "border-box",
    padding: "32px",
    background: "#f6f8fc",
    color: "#0f172a",
  },

  pageMobile: {
    padding: "16px",
  },

  header: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: "20px",
    flexWrap: "wrap",
    marginBottom: "26px",
  },

  headerMobile: {
    gap: "16px",
    marginBottom: "20px",
  },

  eyebrow: {
    margin: 0,
    color: "#2563eb",
    fontSize: "12px",
    fontWeight: "800",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
  },

  title: {
    margin: "6px 0 0",
    fontSize: "31px",
    letterSpacing: "-0.8px",
  },

  titleMobile: {
    fontSize: "25px",
    letterSpacing: "-0.5px",
  },

  subtitle: {
    margin: "8px 0 0",
    maxWidth: "680px",
    color: "#64748b",
    lineHeight: 1.55,
  },

  subtitleMobile: {
    fontSize: "14px",
  },

  rangeControl: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "11px 13px",
    border: "1px solid #dbe3ef",
    borderRadius: "12px",
    background: "#ffffff",
    color: "#475569",
  },

  rangeControlMobile: {
    width: "100%",
    boxSizing: "border-box",
    justifyContent: "center",
  },

  rangeSelect: {
    border: "none",
    outline: "none",
    background: "transparent",
    color: "#0f172a",
    fontWeight: "700",
    cursor: "pointer",
  },

  errorBanner: {
    marginBottom: "18px",
    padding: "13px 15px",
    border: "1px solid #fecaca",
    borderRadius: "12px",
    background: "#fef2f2",
    color: "#b91c1c",
    fontSize: "14px",
    lineHeight: 1.45,
  },

  metricsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: "16px",
    marginBottom: "18px",
  },

  metricsGridMobile: {
    gridTemplateColumns: "1fr",
    gap: "12px",
  },

  metricCard: {
    minHeight: "142px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: "19px",
    border: "1px solid #e5eaf2",
    borderRadius: "18px",
    background: "#ffffff",
    boxShadow: "0 8px 18px rgba(15, 23, 42, 0.035)",
  },

  metricCardMobile: {
    minHeight: "120px",
    padding: "16px",
  },

  metricTopRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
  },

  metricLabel: {
    margin: 0,
    color: "#64748b",
    fontSize: "13px",
    fontWeight: "700",
  },

  metricValue: {
    display: "block",
    marginTop: "8px",
    fontSize: "25px",
    letterSpacing: "-0.5px",
    overflowWrap: "anywhere",
  },

  metricValueMobile: {
    fontSize: "22px",
  },

  metricIcon: {
    width: "42px",
    height: "42px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    borderRadius: "13px",
  },

  metricIconMobile: {
    width: "38px",
    height: "38px",
  },

  blueIcon: {
    background: "#dbeafe",
    color: "#2563eb",
  },

  tealIcon: {
    background: "#ccfbf1",
    color: "#0f766e",
  },

  amberIcon: {
    background: "#fef3c7",
    color: "#b45309",
  },

  violetIcon: {
    background: "#ede9fe",
    color: "#7c3aed",
  },

  profitIcon: {
    background: "#dcfce7",
    color: "#15803d",
  },

  metricFooter: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px",
    marginTop: "17px",
  },

  changeBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "2px",
    padding: "4px 7px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800",
  },

  changePositive: {
    background: "#dcfce7",
    color: "#15803d",
  },

  changeNegative: {
    background: "#fee2e2",
    color: "#b91c1c",
  },

  metricHelper: {
    color: "#94a3b8",
    fontSize: "12px",
  },

  primaryGrid: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1.8fr) minmax(300px, 0.9fr)",
    gap: "18px",
    marginBottom: "18px",
  },

  profitGrid: {
    display: "grid",
    gridTemplateColumns: "1fr",
    gap: "18px",
    marginBottom: "18px",
  },

  secondaryGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "18px",
  },

  singleColumnGrid: {
    gridTemplateColumns: "1fr",
    gap: "14px",
  },

  chartCard: {
    minWidth: 0,
    padding: "21px",
    border: "1px solid #e5eaf2",
    borderRadius: "18px",
    background: "#ffffff",
    boxShadow: "0 8px 18px rgba(15, 23, 42, 0.035)",
  },

  chartCardMobile: {
    padding: "16px",
    borderRadius: "15px",
  },

  chartHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    marginBottom: "14px",
  },

  chartHeaderMobile: {
    flexDirection: "column",
  },

  chartTitle: {
    margin: 0,
    fontSize: "17px",
  },

  chartDescription: {
    margin: "5px 0 0",
    color: "#64748b",
    fontSize: "13px",
    lineHeight: 1.45,
  },

  tag: {
    alignSelf: "flex-start",
    padding: "5px 8px",
    borderRadius: "999px",
    background: "#eff6ff",
    color: "#2563eb",
    fontSize: "11px",
    fontWeight: "800",
    whiteSpace: "nowrap",
  },

  profitTag: {
    alignSelf: "flex-start",
    padding: "5px 8px",
    borderRadius: "999px",
    background: "#f3e8ff",
    color: "#7c3aed",
    fontSize: "11px",
    fontWeight: "800",
    whiteSpace: "nowrap",
  },

  largeChartArea: {
    height: "320px",
  },

  pieChartArea: {
    height: "320px",
  },

  mediumChartArea: {
    height: "285px",
  },

  loadingText: {
    height: "100%",
    display: "grid",
    placeItems: "center",
    color: "#64748b",
    fontSize: "14px",
    textAlign: "center",
  },

  emptyChart: {
    height: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    color: "#94a3b8",
    fontSize: "13px",
    textAlign: "center",
  },

  tooltipStyle: {
    borderRadius: "10px",
    border: "1px solid #e2e8f0",
    boxShadow: "0 8px 18px rgba(15, 23, 42, 0.12)",
  },

  insightCard: {
    display: "flex",
    alignItems: "flex-start",
    gap: "12px",
    marginTop: "18px",
    padding: "18px",
    border: "1px solid #bfdbfe",
    borderRadius: "16px",
    background: "#eff6ff",
  },

  insightCardMobile: {
    marginTop: "14px",
    padding: "16px",
  },

  insightTitle: {
    color: "#1e3a8a",
    fontSize: "14px",
  },

  insightText: {
    margin: "5px 0 0",
    color: "#475569",
    fontSize: "13px",
    lineHeight: 1.55,
  },
};


const dashExtras = {
  section: { padding: "22px", borderRadius: 18, background: "#fff", border: "1px solid #e5eaf2", marginBottom: 18, boxShadow: "0 8px 18px rgba(15,23,42,.035)" },
  headingRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap", marginBottom: 18 },
  sectionHeading: { margin: 0, fontSize: 19, color: "#0f172a" },
  sectionSub: { margin: "5px 0 0", color: "#64748b", fontSize: 12, lineHeight: 1.5 },
  secondaryButton: { display: "inline-flex", alignItems: "center", gap: 7, borderRadius: 9, border: "1px solid #dbe3ef", background: "#f8fafc", padding: "9px 12px", fontWeight: 650, color: "#334155", cursor: "pointer" },
  financialGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 235px), 1fr))", gap: 12 },
  balanceCard: { border: "1px solid #e2e8f0", borderRadius: 13, padding: 16, background: "#fafcff", display: "flex", flexDirection: "column", gap: 8, minWidth: 0 },
  kpiLabel: { display: "flex", alignItems: "center", gap: 7, color: "#475569", fontSize: 13, fontWeight: 700 },
  kpiValue: { color: "#0f172a", fontSize: 23, overflowWrap: "anywhere" },
  muted: { color: "#64748b", fontSize: 12, lineHeight: 1.5 },
  noticeRow: { display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap", marginTop: 13, fontSize: 13, color: "#7c4a03", padding: 12, borderRadius: 9, background: "#fffbeb" },
  warning: { color: "#92400e", fontSize: 12, margin: "10px 0 0" },
  dueGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))", gap: 14, marginTop: 15 },
  duePanel: { borderRadius: 12, border: "1px solid #e2e8f0", padding: 15, minWidth: 0 },
  smallHeading: { margin: "0 0 12px", fontSize: 15 },
  dueRow: { display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: "1px solid #f1f5f9", fontSize: 12 },
  dueName: { minWidth: 0, overflowWrap: "anywhere", color: "#334155" },
  dueAmount: { fontWeight: 800, whiteSpace: "nowrap" },
  pageLink: { display: "inline-block", color: "#2563eb", fontSize: 12, fontWeight: 700, marginTop: 12, textDecoration: "none" },
  exportGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))", gap: 10 },
  exportButton: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 9, padding: "14px 11px", border: "1px solid #cbd5e1", borderRadius: 11, background: "#eff6ff", color: "#1d4ed8", cursor: "pointer", fontSize: 12, fontWeight: 750, textAlign: "center" },
  exportMessage: { padding: 12, background: "#eff6ff", borderRadius: 9, color: "#1e40af", fontSize: 12, marginTop: 12, overflowWrap: "anywhere" },
  finePrint: { margin: "14px 0 0", color: "#64748b", fontSize: 11, lineHeight: 1.6 },
};
