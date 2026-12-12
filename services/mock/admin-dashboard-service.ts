import type { AdminDashboardService } from "@/features/admin-dashboard/services/dashboard-service";
import { adminDashboardOverview } from "@/mocks/admin/dashboard";

export const mockAdminDashboardService: AdminDashboardService = {
  async getOverview() {
    return adminDashboardOverview;
  },
};
