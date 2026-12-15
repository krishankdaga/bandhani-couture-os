/** Words that keep their own capitalisation when an enum value is turned into text. */
const PROPER: Record<string, string> = { whatsapp: "WhatsApp", upi: "UPI", qc: "QC", pan: "PAN", sku: "SKU", csv: "CSV", po: "PO", crm: "CRM" };

/** Turns a stored enum value such as "IN_PRODUCTION" into sentence case ("In production"). */
export function humanize(value: string | null | undefined) {
  if (!value) return "";
  const text = value.replaceAll("_", " ").trim().toLowerCase().replace(/\b[a-z]+\b/g, (word) => PROPER[word] ?? word);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
