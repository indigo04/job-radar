/** Known providers, including integrations deferred until access is available. */
export enum JobSource {
  DJINNI = 'DJINNI',
  DOU = 'DOU',
  WORK_UA = 'WORK_UA',
  ROBOTA_UA = 'ROBOTA_UA',
  JOBICO = 'JOBICO',
  ASHBY_WEB3 = 'ASHBY_WEB3',
  LEVER_WEB3 = 'LEVER_WEB3',
  CAREERS = 'CAREERS',
  WEB3_CAREER = 'WEB3_CAREER',
  FIND_WEB3 = 'FIND_WEB3',
}

/** Primary role family used for cross-source filtering. */
export enum JobCategory {
  FRONTEND = 'FRONTEND',
  BACKEND = 'BACKEND',
  FULLSTACK = 'FULLSTACK',
  BLOCKCHAIN = 'BLOCKCHAIN',
  OTHER = 'OTHER',
}

/** Career levels plus an explicit unknown state for insufficient evidence. */
export enum Seniority {
  TRAINEE = 'TRAINEE',
  JUNIOR = 'JUNIOR',
  STRONG_JUNIOR = 'STRONG_JUNIOR',
  MIDDLE = 'MIDDLE',
  SENIOR = 'SENIOR',
  LEAD = 'LEAD',
  UNKNOWN = 'UNKNOWN',
}

/** Workplace arrangement inferred from metadata and vacancy text. */
export enum WorkFormat {
  REMOTE = 'REMOTE',
  HYBRID = 'HYBRID',
  OFFICE = 'OFFICE',
  UNKNOWN = 'UNKNOWN',
}

/** Workload or engagement classification supported by the current storage model. */
export enum EmploymentType {
  FULL_TIME = 'FULL_TIME',
  PART_TIME = 'PART_TIME',
  CONTRACT = 'CONTRACT',
  INTERNSHIP = 'INTERNSHIP',
  UNKNOWN = 'UNKNOWN',
}

/** CEFR requirement, distinguishing no requirement from an unknown level. */
export enum EnglishLevel {
  NONE = 'NONE',
  A1 = 'A1',
  A2 = 'A2',
  B1 = 'B1',
  B2 = 'B2',
  C1 = 'C1',
  C2 = 'C2',
  UNKNOWN = 'UNKNOWN',
}

/** Supported denominations for vacancy salary bounds. */
export enum Currency {
  USD = 'USD',
  EUR = 'EUR',
  UAH = 'UAH',
}
