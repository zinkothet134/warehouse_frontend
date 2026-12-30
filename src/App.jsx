import { LanguageProvider } from "./i18n/LanguageContext";
import LanguageSwitcher from "./i18n/LanguageSwitcher";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import Login from "./components/Auth/Login"; // Make sure the export/import matches your actual file
// We will import these once you create them:
// import PasswordResetRequest from './components/Auth/PasswordResetRequest';
import ProtectedRoute from "./components/common/ProtectedRoute";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import ViberPublishing from "./pages/ViberPublishing";
import ViberOrderAssistant from "./pages/ViberOrderAssistant";
import OnlineOrders from "./pages/OnlineOrders";
import Inventory from "./pages/Inventory";
import ReceiveStock from "./pages/ReceiveStock";
import BulkStockImport from "./pages/BulkStockImport";
import BulkProductCreate from "./pages/BulkProductCreate";
import BulkProductNameUpdate from "./pages/BulkProductNameUpdate";
import AddProduct from "./pages/AddProduct";
import POS from "./pages/POS";
import BrandsCategories from "./pages/BrandsCategories";

// Layout Component
import Layout from "./components/common/Layout";
import "./App.css";
import Suppliers from "./pages/Suppliers";
import SupplierPayableDashboard from "./pages/SupplierPayableDashboard";
import AddSupplier from "./pages/AddSupplier";
import EditSupplierModal from "./pages/EditSupplier";
import PurchaseOrders from "./pages/PurchaseOrders";
import AddPurchaseOrder from "./pages/AddPurchaseOrder";
import OrderHistory from "./pages/OrderHistory";
import ReturnsCentre from "./pages/ReturnsCentre";
import Customers from "./pages/Customers";
import EditProduct from "./pages/EditProduct";
import PrintLabels from "./pages/PrintLabels";
import StaffManagement from "./pages/StaffManagement";
import VariantManager from "./pages/VariantManager";
import AddLocation from "./pages/AddLocation";
import LocationList from "./pages/LocationList";
import EditLocation from "./pages/EditLocation";

// // Mock pages for testing (We will build real versions of these next!)
// const Dashboard = () => (
//   <div>
//     <h2>Welcome to the Dashboard!</h2>
//     <p>Here are your stats.</p>
//   </div>
// );

function App() {
  // A simple check: if a token exists in local storage, they are logged in
  const isAuthenticated = !!localStorage.getItem("access");
  return (
    <LanguageProvider>
      <Router>
        <LanguageSwitcher />
      <Routes>
        {/* =========================================
            1. PUBLIC ROUTES (No Sidebar)
            ========================================= */}
        <Route path="/login" element={<Login />} />
        {/* CHUE_AUTH_UI_V1: accounts are managed by business admins. */}
        <Route path="/register" element={<Navigate to="/login" replace />} />
        <Route path="/forgot-password" element={<Navigate to="/login" replace />} />
        <Route path="/reset-password" element={<Navigate to="/login" replace />} />

        {/* =========================================
            2. PROTECTED ROUTES (Sidebar Layout)
            ========================================= */}
        {/* If logged in, load the Layout. If not, kick them back to /login */}
        <Route
          path="/"
          element={isAuthenticated ? <Layout /> : <Navigate to="/login" />}
        >
          {/* If they visit the root "/", redirect them to "/dashboard" */}
          <Route index element={<Navigate to="/dashboard" />} />
          {/* These pages will render INSIDE the <Outlet /> of the Layout component */}
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="products" element={<Products />} />
          <Route path="viber" element={<ViberPublishing />} />
          <Route path="viber-orders" element={<ViberOrderAssistant />} />
          <Route path="online-orders" element={<OnlineOrders />} />
          <Route path="/variants" element={<VariantManager />} />
          <Route path="products/add" element={<AddProduct />} />
          <Route path="products/bulk-create" element={<BulkProductCreate />} />
          <Route path="products/name-update" element={<BulkProductNameUpdate />} />
          <Route path="inventory/levels" element={<Inventory />} />{" "}
          <Route path="inventory/receive" element={<ReceiveStock />} />
          <Route path="inventory/bulk-import" element={<BulkStockImport />} />
          <Route path="/inventory/locations" element={<LocationList />} />
          <Route path="/inventory/locations/add" element={<AddLocation />} />
          <Route
            path="/inventory/locations/edit/:id"
            element={<EditLocation />}
          />
          <Route path="pos" element={<POS />} />
          {/* 👈 This will now load your real table */}
          <Route path="products/attributes" element={<BrandsCategories />} />
          <Route path="purchasing/suppliers" element={<Suppliers />} />
          <Route path="purchasing/payable-dashboard" element={<SupplierPayableDashboard />} />
          <Route path="purchasing/suppliers/add" element={<AddSupplier />} />
          <Route
            path="purchasing/purchase-orders"
            element={<PurchaseOrders />}
          />
          <Route
            path="purchasing/purchase-orders/add"
            element={<AddPurchaseOrder />}
          />
          <Route path="/orders" element={<OrderHistory />} />
          <Route path="/returns" element={<ReturnsCentre />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/products/edit/:id" element={<EditProduct />} />
          <Route path="/inventory/labels" element={<PrintLabels />} />
          {/* 🌟 ADDED THE STAFF MANAGEMENT ROUTE HERE */}
          <Route path="staff" element={<StaffManagement />} />
        </Route>

        {/* Catch-all: If they type a random URL, send them home */}
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      </Router>
    </LanguageProvider>
  );
}

export default App;
