import { AlertCircle, Package } from "lucide-react";
import { productCodeForVariant } from "../../libs/posProductCode.js";

function variantLabels(variant) {
  if (Array.isArray(variant.attributes_details) && variant.attributes_details.length) {
    return variant.attributes_details.map(attr =>
      attr.attribute_name ? `${attr.attribute_name}: ${attr.value}` : String(attr.value ?? "")
    ).filter(Boolean);
  }
  // Retain support for older catalog payloads.
  if (Array.isArray(variant.attributes)) {
    return variant.attributes.map(attr =>
      attr.name?.toLowerCase() === "size" ? `Size ${attr.value}` : String(attr.value ?? "")
    ).filter(Boolean);
  }
  if (variant.attributes && typeof variant.attributes === "object") {
    return Object.entries(variant.attributes).map(([key, value]) =>
      key.toLowerCase() === "size" ? `Size ${value}` : String(value ?? "")
    ).filter(Boolean);
  }
  return [];
}

// Presentation only: the parent retains the existing sale mode, prices and cart behavior.
export default function POSProductCard({ variant, price, photo, showPhoto, busy, onSelect, t }) {
  const stockLevel = variant.stock || 0;
  const disabled = stockLevel <= 0 || busy;
  const productName = variant.product_name || t("Unknown Product");
  const badges = variantLabels(variant);
  const productCode = productCodeForVariant(variant);
  const stockClass = stockLevel > 5 ? "good" : stockLevel > 0 ? "low" : "out";

  return (
    <button type="button" className="pos-product-card" disabled={disabled}
      onClick={() => { if (!disabled) onSelect(variant); }}>
      <span className="pos-card-top">
        {showPhoto && (
          <span className={`pos-card-media${photo ? "" : " pos-card-media-empty"}`} aria-hidden="true">
            {photo
              ? <img className="pos-card-image" src={photo} alt="" loading="lazy" decoding="async" />
              : <Package size={23} strokeWidth={1.5} />}
          </span>
        )}
        <span className="pos-card-info">
          <span className="pos-card-name" title={productName}>{productName}</span>
          <span className="pos-card-identifiers">
            {productCode && <span className="pos-card-pcode">{productCode}</span>}
            <span className="pos-card-sku" title={variant.sku}>{variant.sku}</span>
          </span>
        </span>
      </span>
      {badges.length > 0 && (
        <span className="pos-card-variants">
          {badges.map((badge, index) => <span key={index} className="pos-card-variant">{badge}</span>)}
        </span>
      )}
      <span className="pos-card-footer">
        <span className="pos-card-price">{price}</span>
        <span className={`pos-card-stock pos-card-stock-${stockClass}`}>
          {stockLevel > 0 ? (
            <>
              <Package size={13} aria-hidden="true" />
              <strong>{stockLevel}</strong>
              <span>{t("in stock")}</span>
            </>
          ) : (
            <>
              <AlertCircle size={13} aria-hidden="true" />
              <span>{t("Out of stock")}</span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}
