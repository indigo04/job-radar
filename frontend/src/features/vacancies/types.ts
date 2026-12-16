/** Contracts returned by the owner vacancy endpoints. */
type Criterion = { weight: number; points: number; assessed: boolean };
export type Assessment = {
  locationReason?: string | null;
  role: string;
  criteria: Record<string, Criterion>;
  skills: { skill: string; matched: boolean; priority: string; fit: number }[];
};

/** The list omits the description and full match evidence until a detail request. */
export type JobSummary = {
  id: string;
  title: string;
  company: string;
  source: { name: string };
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

export type Job = JobSummary & {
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
