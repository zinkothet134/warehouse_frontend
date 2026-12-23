import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import ConnectionNotice from "./ConnectionNotice";
import "../../assets/common/Layout.css";

export default function Layout() {
  const isPOS = useLocation().pathname.replace(/\/$/, "") === "/pos";
  return (
    <div className={`app-layout${isPOS ? " app-layout-pos" : ""}`}>
      {/* The Sidebar stays locked on the left */}
      <Sidebar />

      {/* The main content area dynamically changes based on the URL */}
      <main className="main-content">
        <ConnectionNotice />
        <Outlet />
      </main>
    </div>
  );
}
