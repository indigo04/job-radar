/** Contracts returned by the owner vacancy endpoints. */
type Criterion = { weight: number; points: number; assessed: boolean };
export type Assessment = {
  locationReason?: string | null;
  role: string;
  criteria: Record<string, Criterion>;
  skills: { skill: string; matched: boolean; priority: string; fit: number }[];
};

/** A provider can republish the same role under a second ID and application URL. */
export type Publication = {
  opened?: boolean;
  id: string;
  name: string;
  url: string;
  firstSeenAt: string;
  publishedAt: string | null;
};

/** The list omits the description and full match evidence until a detail request. */
export type JobSummary = {
  /** The check time can be later than the actual closure. */
  closedAt?: string | null;
  id: string;
  title: string;
  company: string;
  source: { name: string };
  /** Optional during rolling deployments against the original single-listing API. */
  publications?: Publication[];
  activityAt?: string | null;
  location: string | null;
  workFormat: string;
  seniority: string;
  category: string;
  salaryMin: string | null;
  salaryMax: string | null;
  currency: string | null;
  firstSeenAt: string;
  publishedAt: string | null;
  matchScore: number | null;
  skills: { name: string }[];
};

/** Events contain observations, with provider dates only for a confirmed renewal. */
export type PublicationEvent = {
  jobId: string;
  name: string;
  kind: "FIRST_SEEN" | "CLOSED" | "REOPENED" | "REPUBLISHED";
  observedAt: string;
  previousPublishedAt: string | null;
  publishedAt: string | null;
};

export type Job = JobSummary & {
  history?: PublicationEvent[];
  description: string;
  url: string;
  employmentType: string;
  experienceYears: number | null;
  englishLevel: string;
  matchDetails: Assessment | null;
};

export type JobPage = {
  items: JobSummary[];
  total: number;
  page: number;
  hasNext: boolean;
};
