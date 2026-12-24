export const NAME_UPDATE_BASE = 'products/name-update/';
export const MAX_NAME_FILE = 8 * 1024 * 1024;
export const MAX_NAME_ROWS = 2000;

export function validNameFile(file) {
  return !!file && /\.(xlsx|csv)$/i.test(file.name) && file.size > 0 && file.size <= MAX_NAME_FILE;
}

export function checkedNameBatch(data, detail = true) {
  if (!data || typeof data.id !== 'string' || !['REVIEW', 'APPLIED', 'CANCELLED'].includes(data.status)
      || !Number.isInteger(data.changed_count) || data.changed_count < 1 || data.changed_count > MAX_NAME_ROWS
      || !Number.isInteger(data.source_row_count) || data.source_row_count < data.changed_count || data.source_row_count > MAX_NAME_ROWS
      || !/^[a-f0-9]{64}$/.test(data.review_version)) throw new Error('Invalid or incomplete name update response.');
  if (detail && (!Array.isArray(data.rows) || data.rows.length !== data.changed_count
      || data.rows.some(r => !r || !Number.isSafeInteger(r.product_id) || r.product_id <= 0
        || r.product_code !== 'P-' + r.product_id || typeof r.current_name !== 'string'
        || typeof r.new_name !== 'string' || !r.new_name || r.current_name === r.new_name)
      || new Set(data.rows.map(r => r.product_id)).size !== data.rows.length)) {
    throw new Error('Incomplete name update preview.');
  }
  return data;
}

export async function checkNameTemplate(blob, kind) {
  if (!(blob instanceof Blob) || !blob.size || blob.size > MAX_NAME_FILE) throw new Error('Invalid template.');
  if (kind === 'xlsx') {
    if (!blob.type.includes('spreadsheetml.sheet')) throw new Error('Invalid Excel response.');
    const sig = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    if (sig.length !== 4 || sig[0] !== 80 || sig[1] !== 75 || sig[2] !== 3 || sig[3] !== 4) throw new Error('Invalid Excel response.');
  } else if (kind === 'csv') {
    if (!blob.type.includes('text/csv') || !(await blob.slice(0, 200).text()).startsWith('product_code,brand,category,current_name,new_name,verification')) throw new Error('Invalid CSV response.');
  } else throw new Error('Invalid template format.');
  return blob;
}

export function saveNameTemplate(blob, kind) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'chue-product-name-update.' + kind;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
