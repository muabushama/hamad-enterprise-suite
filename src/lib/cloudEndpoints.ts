const DEFAULT_CLOUD_ORIGIN = "https://eltemna-group.codingearth4417.workers.dev";

export const ERP_CLOUD_ORIGIN = String(import.meta.env.VITE_ERP_CLOUD_ORIGIN || DEFAULT_CLOUD_ORIGIN).replace(/\/$/, "");
export const ERP_SYNC_API_URL = `${ERP_CLOUD_ORIGIN}/api/erp-sync`;
export const ERP_UPLOAD_API_URL = `${ERP_CLOUD_ORIGIN}/api/erp-upload`;
