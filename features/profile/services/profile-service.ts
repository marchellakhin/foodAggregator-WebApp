export interface ProfileOverview {
  displayName: string;
  email: string;
  initials: string;
  memberSince: string;
  accountLabel: string;
}

export interface ProfileService {
  getProfileOverview(): Promise<ProfileOverview | null>;
}
