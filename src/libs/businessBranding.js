// CHUE_BUSINESS_BRANDING_V1: fetch public display data from this host's API only.
import { useEffect, useState } from "react";
import axios from "axios";
import api from "./api";
import { connectionMonitor } from "./connectionStatus";

export function useBusinessBranding() {
  const [state, setState] = useState({ business: null, brandingError: false });
  useEffect(() => {
    const controller = new AbortController();
    axios.get("accounts/business-branding/", {
      baseURL: api.defaults.baseURL,
      signal: controller.signal,
      timeout: 10000,
      withCredentials: false,
    }).then(({data}) => {
      if (!controller.signal.aborted) {
        if (!data || typeof data.name !== "string" || !data.name.trim()) {
          setState({ business: null, brandingError: true });
        } else {
          setState({ business: data, brandingError: false });
        }
      }
    }).catch(error => {
      if (!controller.signal.aborted) {
        connectionMonitor.reportFailure(error, false);
        setState({ business: null, brandingError: true });
      }
    });
    return () => controller.abort();
  }, []);
  return state;
}
