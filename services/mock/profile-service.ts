import type { ProfileService } from "@/features/profile/services/profile-service";
import { profileOverview } from "@/mocks/profile/profile-overview";

export const mockProfileService: ProfileService = {
  async getProfileOverview() {
    return profileOverview;
  },
};
