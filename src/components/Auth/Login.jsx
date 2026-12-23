import { useBusinessBranding } from "../../libs/businessBranding";
import { T, useT } from "../../i18n/LanguageContext";
import { useState } from "react";
import api from "../../libs/api";
import ConnectionNotice from "../common/ConnectionNotice";
import { classifyConnectionError } from "../../libs/connectionStatus";
export default function Login() {
  const { business } = useBusinessBranding(); // CHUE_BUSINESS_BRANDING_V1
  const t = useT();
  const [credentials, setCredentials] = useState({
    username: "",
    password: "",
  });

  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (e) => {
    setCredentials({ ...credentials, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await api.post("accounts/login/", credentials);

      localStorage.setItem("access", response.data.access);
      localStorage.setItem("refresh", response.data.refresh);



      // Using window.location.href ensures a full hard-reload so any
      // global state or API interceptors pick up the new token immediately.
      window.location.href = "/dashboard";
    } catch (err) {
      // CHUE_AUTH_UI_V1: Do not log Axios errors containing credentials.
      const status = err.response?.status;
      if (classifyConnectionError(err)) {
        // The shared bilingual notice includes recovery instructions.
        setError(null);
      } else if (!err.response) {
        setError("Unable to connect to the server. Check your connection and try again.");
      } else if (status === 400 || status === 401) {
        setError("Invalid username or password.");
      } else if (status === 403) {
        setError("Access denied. Contact your business administrator.");
      } else if (status === 429) {
        setError("Too many attempts. Please try again later.");
      } else {
        setError("Unable to sign in. Please try again later.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        {/* Branding / Header Section */}
        <div style={styles.header}>
          <div style={styles.logoCircle}>
            {business?.logo_url ? <img src={business.logo_url} alt="" referrerPolicy="no-referrer" style={{width: "100%", height: "100%", objectFit: "contain", borderRadius: "50%"}} /> : <span style={styles.logoIcon}>📦</span>}
          </div>
          <h2 style={styles.title}>{business?.name || t("System Login")}</h2>
          <p style={styles.subtitle}>
            <T text={"Enter your credentials to access the portal"} /></p>
        </div>

        <ConnectionNotice login />

        {/* Authentication/validation errors, separate from connection status */}
        {error && (
          <div style={styles.errorBanner}>
            <span style={{ marginRight: "8px" }}>⚠️</span> {t(error)}
          </div>
        )}

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.inputGroup}>
            <label style={styles.label}><T text={"Username"} /></label>
            <input
              type="text"
              name="username"
              placeholder={t("e.g., admin_user")}
              value={credentials.username}
              onChange={handleChange}
              required
              style={styles.input}
              disabled={isSubmitting}
            />
          </div>

          <div style={styles.inputGroup}>
            <label style={styles.label}><T text={"Password"} /></label>
            <div style={styles.passwordWrapper}>
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                placeholder="••••••••"
                value={credentials.password}
                onChange={handleChange}
                required
                style={styles.passwordInput}
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={styles.eyeButton}
                tabIndex="-1"
              >
                {t(showPassword ? "Hide" : "Show")}
              </button>
            </div>
          </div>

          <button
            type="submit"
            style={{
              ...styles.submitBtn,
              background: isSubmitting ? "#93c5fd" : "#2563eb",
              cursor: isSubmitting ? "not-allowed" : "pointer",
            }}
            disabled={isSubmitting}
          >
            {t(isSubmitting ? "Authenticating..." : "Sign In")}
          </button>
        </form>

        {/* Account assistance */}
        <p style={styles.footerText}>
          <T text={"Contact your business administrator for a new account or password reset."} />
        </p>
      </div>
    </div>
  );
}

/* ---------- STYLES ---------- */
const styles = {
  page: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "100vh",
    background: "#f8fafc", // Soft gray-blue background
    padding: "20px",
    fontFamily: "system-ui, -apple-system, sans-serif",
  },
  container: {
    width: "100%",
    maxWidth: "420px",
    background: "#ffffff",
    borderRadius: "16px",
    padding: "40px 32px",
    boxShadow:
      "0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)",
    border: "1px solid #e2e8f0",
  },
  header: {
    textAlign: "center",
    marginBottom: "32px",
  },
  logoCircle: {
    width: "56px",
    height: "56px",
    background: "#eff6ff",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    margin: "0 auto 16px auto",
  },
  logoIcon: {
    fontSize: "24px",
  },
  title: {
    margin: "0 0 8px 0",
    fontSize: "24px",
    fontWeight: 700,
    color: "#0f172a",
    letterSpacing: "-0.5px",
  },
  subtitle: {
    margin: 0,
    color: "#64748b",
    fontSize: "15px",
  },
  errorBanner: {
    display: "flex",
    alignItems: "center",
    background: "#fef2f2",
    color: "#b91c1c",
    padding: "12px 16px",
    borderRadius: "8px",
    marginBottom: "24px",
    fontSize: "14px",
    fontWeight: 500,
    border: "1px solid #fecaca",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
  },
  inputGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  label: {
    fontSize: "14px",
    fontWeight: 600,
    color: "#334155",
  },
  input: {
    width: "100%",
    padding: "14px 16px",
    borderRadius: "10px",
    border: "1px solid #cbd5e1",
    fontSize: "15px",
    color: "#0f172a",
    boxSizing: "border-box",
    outline: "none",
    transition: "border-color 0.2s ease",
    background: "#fff",
  },
  passwordWrapper: {
    position: "relative",
    display: "flex",
    alignItems: "center",
  },
  passwordInput: {
    width: "100%",
    padding: "14px 70px 14px 16px", // Extra padding on right for the button
    borderRadius: "10px",
    border: "1px solid #cbd5e1",
    fontSize: "15px",
    color: "#0f172a",
    boxSizing: "border-box",
    outline: "none",
    background: "#fff",
  },
  eyeButton: {
    position: "absolute",
    right: "12px",
    background: "none",
    border: "none",
    color: "#64748b",
    fontSize: "13px",
    fontWeight: 600,
    cursor: "pointer",
    padding: "4px 8px",
  },
  submitBtn: {
    width: "100%",
    padding: "14px",
    color: "#ffffff",
    border: "none",
    borderRadius: "10px",
    fontSize: "15px",
    fontWeight: 600,
    marginTop: "8px",
    transition: "background 0.2s ease",
  },
  recoveryBox: {
    marginTop: "24px",
    padding: "16px",
    background: "#fffbeb",
    border: "1px solid #fde68a",
    borderRadius: "8px",
    textAlign: "center",
  },
  recoveryText: {
    margin: "0 0 8px 0",
    color: "#92400e",
    fontSize: "14px",
    fontWeight: 500,
  },
  recoveryLink: {
    color: "#d97706",
    fontWeight: 600,
    textDecoration: "none",
    fontSize: "14px",
  },
  footerText: {
    textAlign: "center",
    marginTop: "32px",
    color: "#64748b",
    fontSize: "14px",
  },
  footerLink: {
    color: "#2563eb",
    fontWeight: 600,
    textDecoration: "none",
  },
};
