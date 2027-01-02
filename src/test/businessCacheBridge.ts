import { isBusinessDatasetKey } from "@/lib/erpStorage";
import { dropCommitted, peekCommitted, putCommitted } from "@/lib/erpCommittedCache";

let installed = false;
let jsdomInstalled = false;

function patchStorageInstance(ls: Storage) {
  const originalGetItem = ls.getItem.bind(ls);
  const originalSetItem = ls.setItem.bind(ls);
  const originalRemoveItem = ls.removeItem.bind(ls);

  const getItem = (key: string) => {
    if (isBusinessDatasetKey(key)) return peekCommitted(key);
    return originalGetItem(key);
  };
  const setItem = (key: string, value: string) => {
    if (isBusinessDatasetKey(key)) {
      putCommitted(key, String(value), Date.now(), "local");
      originalRemoveItem(key);
      return;
    }
    originalSetItem(key, value);
  };
  const removeItem = (key: string) => {
    if (isBusinessDatasetKey(key)) dropCommitted(key);
    originalRemoveItem(key);
  };

  try {
    ls.getItem = getItem as typeof ls.getItem;
    ls.setItem = setItem as typeof ls.setItem;
    ls.removeItem = removeItem as typeof ls.removeItem;
  } catch {
    Object.defineProperty(ls, "getItem", { configurable: true, writable: true, value: getItem });
    Object.defineProperty(ls, "setItem", { configurable: true, writable: true, value: setItem });
    Object.defineProperty(ls, "removeItem", { configurable: true, writable: true, value: removeItem });
  }
}

/** Tests only: business keys live in the committed cache, never on disk or SQL. */
export function installTestBusinessCacheBridge() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const proto = Storage.prototype;
  const originalGetItem = proto.getItem;
  const originalSetItem = proto.setItem;
  const originalRemoveItem = proto.removeItem;

  const isLocalStore = (storage: Storage) => {
    if (typeof window === "undefined" || !storage) return false;
    try {
      if (storage === window.sessionStorage) return false;
    } catch {
      return false;
    }
    return storage === window.localStorage || storage instanceof Storage;
  };

  proto.getItem = function getItem(key: string) {
    if (isLocalStore(this) && isBusinessDatasetKey(key)) return peekCommitted(key);
    return originalGetItem.call(this, key);
  };

  proto.setItem = function setItem(key: string, value: string) {
    if (isLocalStore(this) && isBusinessDatasetKey(key)) {
      putCommitted(key, value, Date.now(), "local");
      originalRemoveItem.call(this, key);
      return;
    }
    return originalSetItem.call(this, key, value);
  };

  proto.removeItem = function removeItem(key: string) {
    if (isLocalStore(this) && isBusinessDatasetKey(key)) dropCommitted(key);
    return originalRemoveItem.call(this, key);
  };

  try {
    patchStorageInstance(window.localStorage);
  } catch {
    /* jsdom */
  }
}

/** jsdom's localStorage.setItem often bypasses Storage.prototype. Patch the live instance. */
export function installJsdomBusinessStorage() {
  if (jsdomInstalled || typeof window === "undefined") return;
  const raw = typeof localStorage !== "undefined" ? localStorage : window.localStorage;
  if (!raw) return;
  jsdomInstalled = true;
  try {
    patchStorageInstance(raw);
    if (window.localStorage && window.localStorage !== raw) patchStorageInstance(window.localStorage);
  } catch {
    jsdomInstalled = false;
  }
}
