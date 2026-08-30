const base = process.argv[2] || "https://temna-group-self.vercel.app";
const ws = "eltemna-group";

async function putKey(key, value, ts) {
  const response = await fetch(`${base}/api/erp-sync?workspace=${ws}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, value, updated_at_ms: ts }),
  });
  return { status: response.status, body: await response.text() };
}

async function getKeys() {
  const response = await fetch(`${base}/api/erp-sync?workspace=${ws}`);
  const body = await response.json();
  return body.keys || [];
}

async function main() {
  const ts = Date.now();
  const keys = [
    ["erp_customers_v1", JSON.stringify([{ id: "C-100", name: "عميل 1" }])],
    ["erp_suppliers_v1", JSON.stringify([{ id: "S-100", name: "مورد 1" }])],
    ["erp_sales_invoices_v1", JSON.stringify([{ id: "INV-100" }])],
  ];

  for (const [key, value] of keys) {
    const result = await putKey(key, value, ts + keys.findIndex((k) => k[0] === key));
    console.log("PUT", key, result.status, result.body);
  }

  await new Promise((r) => setTimeout(r, 1500));
  const loaded = await getKeys();
  console.log(
    "GET keys:",
    loaded.length,
    loaded.map((k) => k.storage_key)
  );
}

main().catch(console.error);
