/** [x, y, طول على X, عرض على Y] بالمليمتر */
export type PlanBox = [number, number, number, number];

export type PlanRoom = {
  id: string;
  name: string;
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  /** منور أو سلالم أو حمام — لا يُسكَّن فيها */
  storable: boolean;
  /** ارتفاعات أدوار الرف من القطاعات (من الأرض لفوق) */
  levelsMm?: number[];
  /** الرفوف كما هي مرسومة في المسقط */
  racks?: PlanBox[];
};

export type WarehousePlanFloor = {
  index: number;
  name: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  walls: PlanBox[];
  rooms: PlanRoom[];
};

export type WarehousePlan = {
  id: string;
  /** يدخل في أكواد الرفوف ومعرّفات التخطيط */
  code: string;
  name: string;
  /** كلمات للتعرف على مخزن السيستم المقابل من اسمه */
  match: string[];
  floors: WarehousePlanFloor[];
};
