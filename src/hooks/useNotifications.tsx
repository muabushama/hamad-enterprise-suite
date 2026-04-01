import { createContext, useContext, useState, ReactNode } from "react";

interface Notification {
  id: number;
  title: string;
  message: string;
  time: string;
  read: boolean;
  type: "info" | "success" | "warning" | "error";
}

interface NotificationsContextType {
  notifications: Notification[];
  addNotification: (n: Omit<Notification, "id" | "time" | "read">) => void;
  markAsRead: (id: number) => void;
  markAllAsRead: () => void;
  unreadCount: number;
}

const NotificationsContext = createContext<NotificationsContextType>({
  notifications: [],
  addNotification: () => {},
  markAsRead: () => {},
  markAllAsRead: () => {},
  unreadCount: 0,
});

const initialNotifications: Notification[] = [
  { id: 1, title: "شحنة جديدة وصلت", message: "الشحنة SHP-003 وصلت إلى الميناء", time: "منذ 5 دقائق", read: false, type: "success" },
  { id: 2, title: "فاتورة مستحقة", message: "فاتورة INV-003 مستحقة الدفع - 32,000 ج.م", time: "منذ 30 دقيقة", read: false, type: "warning" },
  { id: 3, title: "مخزون منخفض", message: "الصنف 'سير ناقل حركة' وصل للحد الأدنى", time: "منذ ساعة", read: false, type: "error" },
  { id: 4, title: "عميل جديد", message: "تم تسجيل عميل جديد: شركة البركة للتجارة", time: "منذ ساعتين", read: false, type: "info" },
  { id: 5, title: "طلب إجازة", message: "طلب إجازة جديد من أحمد محمد - 5 أيام", time: "منذ 3 ساعات", read: true, type: "info" },
  { id: 6, title: "تذكرة دعم", message: "تذكرة TKT-001 بأولوية عالية بانتظار الرد", time: "منذ 4 ساعات", read: true, type: "warning" },
  { id: 7, title: "إفراج جمركي", message: "تم الانتهاء من الإفراج الجمركي لـ CUS-002", time: "أمس", read: true, type: "success" },
  { id: 8, title: "صيانة مجدولة", message: "صيانة مكيفات المخزن غداً", time: "أمس", read: true, type: "info" },
];

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>(initialNotifications);

  const addNotification = (n: Omit<Notification, "id" | "time" | "read">) => {
    setNotifications(prev => [{
      ...n, id: Date.now(), time: "الآن", read: false,
    }, ...prev]);
  };

  const markAsRead = (id: number) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  };

  const markAllAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <NotificationsContext.Provider value={{ notifications, addNotification, markAsRead, markAllAsRead, unreadCount }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export const useNotifications = () => useContext(NotificationsContext);
