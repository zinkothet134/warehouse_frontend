export const MAX_ORDER_CENTS = 9999999999;
// An unchecked option never charges a fee, even if an old value remains.
export function deliveryFeeCents(enabled, amount, isAdmin) {
  if (!enabled) return 0;
  if (!isAdmin) return null;
  const raw = String(amount ?? "").trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  const cents = Number(whole)*100+Number(fraction.padEnd(2,"0"));
  return cents>0 && cents<=MAX_ORDER_CENTS ? cents : null;
}
