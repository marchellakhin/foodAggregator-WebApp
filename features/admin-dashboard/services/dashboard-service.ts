export interface AdminMetric {
  id: string;
  label: string;
  value: string;
  note: string;
}

export interface AdminDashboardOverview {
  metrics: AdminMetric[];
  focusAreas: string[];
}

export interface AdminDashboardService {
  getOverview(): Promise<AdminDashboardOverview>;
}
