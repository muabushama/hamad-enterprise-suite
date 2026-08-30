const base = process.argv[2] || "https://temna-group-self.vercel.app";
const ws = "eltemna-group";

async function main() {
  const val = JSON.stringify([{ id: "C-TEST", name: "عميل تجريبي" }]);
  const ts = Date.now();

  const put = await fetch(`${base}/api/erp-sync?workspace=${ws}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: "erp_customers_v1", value: val, updated_at_ms: ts }),
  });
  console.log("PUT", put.status, await put.text());

  for (const delay of [0, 1000, 3000]) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const get = await fetch(`${base}/api/erp-sync?workspace=${ws}`);
    const body = await get.json();
    console.log(`GET after ${delay}ms`, get.status, "keys:", body.keys?.length, body.keys?.map((k) => k.storage_key));
  }
}

main().catch(console.error);
