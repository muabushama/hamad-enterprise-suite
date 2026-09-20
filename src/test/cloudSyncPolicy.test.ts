import { describe, expect, it } from "vitest";
import {
  chunkItems,
  isEmptyValue,
  nextLastSeen,
  shouldApplyRemote,
  shouldSyncKey,
} from "@/lib/cloudSyncPolicy";

describe("cloudSyncPolicy", () => {
  it("يزامن مفاتيح erp فقط", () => {
    expect(shouldSyncKey("erp_employees_v1")).toBe(true);
    expect(shouldSyncKey("erp_cloud_sync_outbox_v1")).toBe(false);
    expect(shouldSyncKey("theme")).toBe(false);
  });

  it("يطبق نسخة السيرفر الأحدث ويتجاهل الصندوق الأقدم", () => {
    expect(shouldApplyRemote({ remoteTs: 200, localTs: 100 })).toBe("apply");
    expect(shouldApplyRemote({ remoteTs: 200, localTs: 200 })).toBe("apply");
    expect(shouldApplyRemote({ remoteTs: 100, localTs: 200 })).toBe("keep-local");
    expect(shouldApplyRemote({ remoteTs: 200, localTs: 100, outboxTs: 250 })).toBe("keep-local");
    expect(shouldApplyRemote({ remoteTs: 300, localTs: 100, outboxTs: 250 })).toBe("apply");
  });

  it("لا يتجاوز lastSeen مفتاحاً لم يُطبَّق بعد", () => {
    expect(nextLastSeen({ current: 10, appliedTs: [40, 50], skippedTs: [] })).toBe(50);
    expect(nextLastSeen({ current: 10, appliedTs: [50], skippedTs: [30] })).toBe(29);
    expect(nextLastSeen({ current: 10, appliedTs: [], skippedTs: [] })).toBe(10);
  });

  it("يعتبر المصفوفات الفارغة قيمة فاضية", () => {
    expect(isEmptyValue("[]")).toBe(true);
    expect(isEmptyValue('[{"id":"1"}]')).toBe(false);
  });

  it("يقسم الدفعات", () => {
    expect(chunkItems([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
