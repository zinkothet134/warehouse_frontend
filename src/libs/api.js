import axios from "axios";
import { connectionMonitor, shouldEndSession } from "./connectionStatus";

// --- 1. EXTRACT TENANT PREFIX ---
// Extracts the subdomain from the frontend URL to use for the backend URL
const getTenantPrefix = () => {
  const host = window.location.hostname;

  // Localhost handling (e.g., mandalay.localhost)
  if (host.includes("localhost") || host.includes("127.0.0.1")) {
    const parts = host.split(".");
    return parts.length > 1 && parts[0] !== "www" ? parts[0] : "api";
  }

  // Production handling (e.g., mandalay.chuefamily.online)
  const parts = host.split(".");
  if (parts.length >= 3 && parts[0] !== "www") {
    return parts[0]; // Returns "mandalay"
  }

  // Fallback to the main/public API
  return "api";
};

// --- 2. DYNAMIC BASE URL SETUP ---
const getBaseUrl = () => {
  // Allow local development override (e.g., pointing to localhost:8000 via VITE_API_BASE_URL)
  if (import.meta.env.DEV && import.meta.env.VITE_API_BASE_URL) {
  return import.meta.env.VITE_API_BASE_URL.trim();
}

  const prefix = getTenantPrefix();

  // FORMATTING THE NEW SUBDOMAIN ARCHITECTURE
  // If the prefix is "api" (public tenant), leave it as "api"
  // If it is a specific tenant (like "mandalay"), format it as "api-mandalay"
  const backendSubdomain = prefix === "api" ? "api" : `api-${prefix}`;

  // Dynamically constructs:
  // https://api-mandalay.chuefamily.online/api/ OR https://api.chuefamily.online/api/
  return `https://${backendSubdomain}.chuefamily.online/api/`;
};

const API_BASE_URL = getBaseUrl();

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000, // Finite timeout; a lost write response is not safe to retry automatically.
});

// --- 3. REQUEST INTERCEPTOR ---
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("access");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // No custom tenant header needed; Django-tenants reads the Host from the URL we just constructed
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

// --- 4. RESPONSE INTERCEPTOR ---
api.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    connectionMonitor.reportFailure(error);
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !String(originalRequest.url || "").includes("login")
    ) {
      originalRequest._retry = true;
      const refreshToken = localStorage.getItem("refresh");

      if (refreshToken) {
        try {
          const response = await axios.post(
            `${API_BASE_URL}accounts/token/refresh/`,
            { refresh: refreshToken },
            { timeout: 15000 },
          );
          localStorage.setItem("access", response.data.access);
          originalRequest.headers.Authorization = `Bearer ${response.data.access}`;
          // The original operation was rejected with 401, not a transport
          // failure. Preserve the existing one-time authentication retry.
          return api(originalRequest);
        } catch (refreshError) {
          connectionMonitor.reportFailure(refreshError, false);
          if (shouldEndSession(refreshError)) {
            localStorage.removeItem("access");
            localStorage.removeItem("refresh");
            window.location.href = "/login";
          }
          // In particular, keep credentials and the current screen on timeout,
          // network failure, 5xx, or other non-authentication refresh failure.
          return Promise.reject(refreshError);
        }
      }
    }

    return Promise.reject(error);
  },
);

// Read-only, unauthenticated probe against the SAME tenant API. The endpoint
// already exists for the branded login page and performs no business writes.
export async function checkBackendConnection() {
  const ticket = connectionMonitor.beginCheck();
  if (!ticket) return;
  try {
    const { data } = await axios.get("accounts/business-branding/", {
      baseURL: API_BASE_URL,
      timeout: 10000,
      withCredentials: false,
    });
    // An HTML proxy/error page or unexpected payload is not a successful check.
    connectionMonitor.finishCheck(ticket, typeof data?.name === "string" && !!data.name.trim());
  } catch (error) {
    connectionMonitor.finishCheck(ticket, false, error);
  }
}

export default api;
