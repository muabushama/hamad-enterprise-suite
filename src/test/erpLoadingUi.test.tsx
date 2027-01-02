import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const columns = [
  { key: "id", label: "رقم" },
  { key: "name", label: "الاسم" },
];

describe("ERP loading UI", () => {
  it("shows a table skeleton instead of an empty table while hydrating", () => {
    const { container } = render(
      <DataTable columns={columns} data={[]} status="loading" emptyMessage="لا توجد بيانات" />,
    );
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(screen.queryByText("لا توجد بيانات")).toBeNull();
  });

  it("keeps rows visible while refreshing", () => {
    render(
      <DataTable
        columns={columns}
        data={[{ id: "INV-1", name: "عميل" }]}
        status="refreshing"
      />,
    );
    expect(screen.getAllByText("INV-1").length).toBeGreaterThan(0);
    expect(screen.getByText("جاري تحديث البيانات…")).toBeInTheDocument();
  });

  it("offers retry when loading fails", () => {
    const onRetry = vi.fn();
    render(<DataTable columns={columns} data={[]} status="error" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("disables a busy button and exposes aria-busy", () => {
    render(<Button loading>حفظ</Button>);
    const button = screen.getByRole("button", { name: "حفظ" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("keeps asChild as a single Slot child so linked buttons still render", () => {
    render(
      <Button asChild>
        <a href="/products/all">رجوع للقائمة</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "رجوع للقائمة" })).toBeInTheDocument();
  });

  it("prevents duplicate confirm while a delete is in flight", async () => {
    let resolveConfirm: () => void = () => undefined;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    render(
      <DeleteConfirmDialog open onOpenChange={() => undefined} onConfirm={onConfirm} />,
    );
    const confirm = screen.getByRole("button", { name: /تأكيد الحذف/ });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveConfirm();
    });
  });
});
