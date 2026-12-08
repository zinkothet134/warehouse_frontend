export function orderLockReason(order) {
  // Fail closed if the corresponding backend update is missing.
  return typeof order?.action_lock_reason === "string" ? order.action_lock_reason : "UNKNOWN_STATUS";
}
export function lockMessage(reason, language) {
  const messages = {
    RECEIVED: ["Goods have already been received. Deleting this order could invalidate stock and supplier records.", "ပစ္စည်းလက်ခံပြီးသော အော်ဒါဖြစ်ပါသည်။ ဖျက်ပါက ကုန်လက်ကျန်နှင့် ငွေစာရင်း မှားယွင်းနိုင်ပါသည်။"],
    RELATED_RECORDS: ["Payments, returns or settlements are linked to this order. Reverse them through an audited workflow before deletion.", "ငွေပေးချေမှု၊ ပြန်ပို့မှု သို့မဟုတ် ငွေစာရင်းရှင်းလင်းမှု ရှိပါသည်။ တိုက်ရိုက်ဖျက်၍ မရပါ။"],
    UNVERIFIED: ["Opening payment history is unverified. Verify it in Payments & Returns first.", "ယခင်ငွေပေးချေမှု မှတ်တမ်းကို မစစ်ဆေးရသေးပါ။ ငွေပေးချေမှု / ပြန်ပို့မှုတွင် အရင်စစ်ဆေးပါ။"],
    CANCELLED: ["Cancelled purchase orders are retained for audit history.", "ပယ်ဖျက်ပြီးသော အော်ဒါကို စာရင်းစစ်မှတ်တမ်းအတွက် သိမ်းထားပါသည်။"],
    UNKNOWN_STATUS: ["Order eligibility cannot be verified. Update the backend and refresh before changing this order.", "အော်ဒါ ပြင်ခွင့်ရှိမရှိ မစစ်နိုင်သေးပါ။ စနစ်အပ်ဒိတ်လုပ်ပြီး စာရင်းပြန်ယူပါ။"],
  };
  return (messages[reason] || messages.UNKNOWN_STATUS)[language === "my" ? 1 : 0];
}
export function apiMessage(err, fallback) {
  const data = err?.response?.data;
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  return data ? JSON.stringify(data) : fallback;
}
