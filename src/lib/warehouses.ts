export interface WarehouseSlot {
  id: string;
  name: string;
  type: "number" | "letter";
}

export interface WarehouseBay {
  id: string;
  name: string;
  slots: WarehouseSlot[];
}

export interface WarehouseRoom {
  id: string;
  name: string;
  bays: WarehouseBay[];
}

export interface Warehouse {
  id: string;
  name: string;
  location: string;
  type: "عادي" | "تبريد" | "خارجي";
  capacity: number;
  used: number;
  rooms: WarehouseRoom[];
  isActive: boolean;
  notes: string;
}

export const initialWarehouses: Warehouse[] = [
  {
    id: "WH-001",
    name: "مخزن المحل الرئيسي",
    location: "القاهرة - وسط البلد",
    type: "عادي",
    capacity: 500,
    used: 320,
    isActive: true,
    notes: "المخزن الرئيسي للبيع المباشر",
    rooms: [
      {
        id: "R-001",
        name: "غرفة الاسكوترات",
        bays: [
          { id: "B-001", name: "باكية A", slots: [
            { id: "S-001", name: "A-01", type: "letter" },
            { id: "S-002", name: "A-02", type: "letter" },
            { id: "S-003", name: "A-03", type: "letter" },
          ]},
          { id: "B-002", name: "باكية B", slots: [
            { id: "S-004", name: "B-01", type: "letter" },
            { id: "S-005", name: "B-02", type: "letter" },
          ]},
        ],
      },
      {
        id: "R-002",
        name: "غرفة الدراجات",
        bays: [
          { id: "B-003", name: "باكية 1", slots: [
            { id: "S-006", name: "1-01", type: "number" },
            { id: "S-007", name: "1-02", type: "number" },
          ]},
        ],
      },
      {
        id: "R-003",
        name: "غرفة قطع الغيار",
        bays: [
          { id: "B-004", name: "رف C", slots: [
            { id: "S-008", name: "C-01", type: "letter" },
            { id: "S-009", name: "C-02", type: "letter" },
            { id: "S-010", name: "C-03", type: "letter" },
            { id: "S-011", name: "C-04", type: "letter" },
          ]},
        ],
      },
    ],
  },
  {
    id: "WH-002",
    name: "مخزن المكتب",
    location: "القاهرة - مدينة نصر",
    type: "عادي",
    capacity: 300,
    used: 180,
    isActive: true,
    notes: "مخزن إداري وتوزيع",
    rooms: [
      {
        id: "R-004",
        name: "غرفة التخزين الرئيسية",
        bays: [
          { id: "B-005", name: "باكية D", slots: [
            { id: "S-012", name: "D-01", type: "letter" },
            { id: "S-013", name: "D-02", type: "letter" },
          ]},
          { id: "B-006", name: "باكية E", slots: [
            { id: "S-014", name: "E-01", type: "letter" },
            { id: "S-015", name: "E-02", type: "letter" },
            { id: "S-016", name: "E-03", type: "letter" },
          ]},
        ],
      },
      {
        id: "R-005",
        name: "غرفة التجميع",
        bays: [
          { id: "B-007", name: "منطقة التجميع 1", slots: [
            { id: "S-017", name: "TJ-01", type: "letter" },
            { id: "S-018", name: "TJ-02", type: "letter" },
          ]},
        ],
      },
    ],
  },
  {
    id: "WH-003",
    name: "مخزن الفرع - الإسكندرية",
    location: "الإسكندرية - المنتزه",
    type: "عادي",
    capacity: 200,
    used: 85,
    isActive: true,
    notes: "فرع الإسكندرية",
    rooms: [
      {
        id: "R-006",
        name: "غرفة العرض والتخزين",
        bays: [
          { id: "B-008", name: "باكية 1", slots: [
            { id: "S-019", name: "1-A", type: "letter" },
            { id: "S-020", name: "1-B", type: "letter" },
          ]},
        ],
      },
    ],
  },
];
