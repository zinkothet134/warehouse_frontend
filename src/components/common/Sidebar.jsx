import { useBusinessBranding } from "../../libs/businessBranding";
import { useLanguage } from "../../i18n/LanguageContext";
// src/components/common/Sidebar.jsx
import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import "../../assets/common/Sidebar.css";

// 1. Define the Navigation Configuration Object
const navConfig = [
  {
    title: "Overview",
    roles: ["ADMIN", "WAREHOUSE", "CASHIER", "SALES"],
    items: [{ name: "Dashboard", path: "/dashboard", icon: "📊" }],
  },
  {
    title: "Catalog & Inventory",
    roles: ["ADMIN", "WAREHOUSE"],
    items: [
      { name: "Brands & Categories", path: "/products/attributes", icon: "🏷️" },
      { name: "Products", path: "/products", icon: "👟" },
      { name: "Bulk Product Creation", path: "/products/bulk-create", icon: "📦" },
      { name: "Product Variant", path: "/variants", icon: "𝍔" },
      { name: "Stock Levels", path: "/inventory/levels", icon: "📦" },
      { name: "Receive Stock", path: "/inventory/receive", icon: "📥" },
      { name: "Bulk Stock Import", path: "/inventory/bulk-import", icon: "📑" },
      // 👇 Add the new location links here
      { name: "Locations", path: "/inventory/locations", icon: "🏠" },

      // { name: "Add Location", path: "/inventory/locations/add" },
      // 🌟 ADD THE PRINT LABELS ROUTE HERE 🌟
      { name: "Print Labels", path: "/inventory/labels", icon: "🖨️" },
      { name: "Suppliers", path: "/purchasing/suppliers", icon: "🏭" },
      {
        name: "Purchase Orders",
        path: "/purchasing/purchase-orders",
        icon: "📋",
      },
    ],
  },
  {
    title: "Sales & Customers",
    roles: ["ADMIN", "CASHIER", "SALES"],
    items: [
      { name: "Point of Sales", path: "/pos", icon: "🧑‍💻" },
      { name: "Viber Order Assistant", path: "/viber-orders", icon: "📋" },

      { name: "Order History", path: "/orders", icon: "🧾" },
      { name: "Customers", path: "/customers", icon: "👥" },
    ],
  },
  {
    title: "Administration",
    roles: ["ADMIN"],
    items: [
      { name: "Online Orders", path: "/online-orders", icon: "🛍️" },
      { name: "Supplier Payable Dashboard", path: "/purchasing/payable-dashboard", icon: "💳" },
      { name: "Returns & Exchanges", path: "/returns", icon: "🔄" },
      { name: "Staff Management", path: "/staff", icon: "🛡️" },
      { name: "Viber Publishing", path: "/viber", icon: "💬" },
      { name: "Settings", path: "/settings", icon: "⚙️" },
    ],
  },
];

export default function Sidebar() {
  const { business } = useBusinessBranding(); // CHUE_BUSINESS_BRANDING_V1
  const { t, language } = useLanguage();
  const navLabel = name => language === "my" && name === "Supplier Payable Dashboard" ? "ပေးသွင်းသူ ပေးရန်ကျန်ငွေစာရင်း" : language === "my" && name === "Online Orders" ? "အွန်လိုင်းအော်ဒါများ" : language === "my" && name === "Bulk Product Creation" ? "ပစ္စည်းအသစ် အစုလိုက်ဖန်တီးရန်" : language === "my" && name === "Bulk Stock Import" ? "ကုန်လက်ကျန် အစုလိုက်သွင်းရန်" : language === "my" && name === "Viber Publishing" ? "Viber ကြော်ငြာတင်ရန်" : language === "my" && name === "Viber Order Assistant" ? "Viber အော်ဒါ လက်ခံရန်" : t(name);
  const location = useLocation();
  const navigate = useNavigate();
  const [isCollapsed, setIsCollapsed] = useState(() => window.matchMedia("(max-width: 1280px)").matches);

  // Notice we default to 'SALES' so it has a safe fallback before the token decodes
  const [user, setUser] = useState({ username: "User", role: "SALES" });

  useEffect(() => {
    const token = localStorage.getItem("access");
    if (token) {
      try {
        const decoded = jwtDecode(token);
        setUser({
          username: decoded.username || "Staff",
          role: decoded.role || "SALES", // Set the state here!
        });
      } catch (e) {
        console.error("Invalid token in sidebar");
      }
    }
    const compact = window.matchMedia("(max-width: 1280px)");
    const handleResize = (event) => setIsCollapsed(event.matches);
    compact.addEventListener("change", handleResize);
    return () => compact.removeEventListener("change", handleResize);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("access");
    localStorage.removeItem("refresh");
    navigate("/login");
  };

  // 3. Filter using the state variable: user.role
  const visibleGroups = navConfig.filter((group) =>
    group.roles.includes(user.role),
  );

  return (
    <aside className={`sidebar ${isCollapsed ? "collapsed" : ""}`}>
      {/* Toggle Button */}
      <button
        type="button"
        className="toggle-btn"
        aria-expanded={!isCollapsed}
        aria-label={t(isCollapsed ? "Expand menu" : "Collapse menu")}
        title={t(isCollapsed ? "Expand menu" : "Collapse menu")}
        onClick={() => setIsCollapsed(!isCollapsed)}
      >
        {t(isCollapsed ? "▶" : "◀")}
      </button>

      {/* Sidebar Header */}
      <div className="sidebar-header" style={{flexWrap: "wrap"}}>
        {!isCollapsed && business && <div title={business.name} style={{fontSize: "0.9rem", fontWeight: 700, overflowWrap: "anywhere", width: "100%", marginBottom: 6}}>{business.name}</div>}
        <div className="avatar">
          {t(user.username ? user.username.charAt(0).toUpperCase() : "S")}
        </div>
        {!isCollapsed && (
          <div className="user-info">
            <span className="username">{user.username}</span>
            <span className="user-role">{t(user.role)}</span>
          </div>
        )}
      </div>

      {/* Sidebar Body (Dynamic Navigation) */}
      <div className="sidebar-body">
        {/* 4. Map over our visible groups to generate the links dynamically */}
        {visibleGroups.map((group, index) => (
          <div key={index} className="sidebar-group">
            {/* Only show group titles if the sidebar is open */}
            {!isCollapsed && <h4 className="group-title">{t(group.title)}</h4>}

            {group.items.map((item, idx) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={idx}
                  to={item.path}
                  className={`nav-link ${isActive ? "active" : ""}`}
                  aria-label={navLabel(item.name)} title={navLabel(item.name)}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => { if (window.matchMedia("(max-width: 1280px)").matches) setIsCollapsed(true); }}
                >
                  <span className="nav-icon">{item.icon}</span>
                  {!isCollapsed && (
                    <span className="nav-text">{navLabel(item.name)}</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </div>

      {/* Sidebar Footer */}
      <div className="sidebar-footer">
        <button type="button" className="logout-btn" aria-label={t("Logout")} title={t("Logout")} onClick={handleLogout}>
          <span className="nav-icon">🚪</span>
          {!isCollapsed && t("Logout")}
        </button>
      </div>
    </aside>
  );
}
