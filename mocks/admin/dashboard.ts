import type { AdminDashboardOverview } from "@/features/admin-dashboard/services/dashboard-service";

export const adminDashboardOverview: AdminDashboardOverview = {
  metrics: [
    {
      id: "restaurants",
      label: "Restoran terdaftar",
      value: "128",
      note: "Data simulasi katalog",
    },
    {
      id: "menus",
      label: "Menu terbandingkan",
      value: "642",
      note: "GoFood & GrabFood (simulasi)",
    },
    {
      id: "submissions",
      label: "Pembaruan harga",
      value: "08",
      note: "Status pratinjau UI",
    },
  ],
  focusAreas: [
    "Katalog restoran dan menu",
    "Data harga GoFood dan GrabFood",
    "Kelola ulasan dan laporan menu",
  ],
};
