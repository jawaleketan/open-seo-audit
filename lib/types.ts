export type CheckStatus = "pass" | "warn" | "fail";

export type Finding = {
  id: string;
  title: string;
  status: CheckStatus;
  points: number;
  maxPoints: number;
  evidence: string;
  fix: string;
};

export type HeadingInfo = {
  level: 1 | 2 | 3;
  text: string;
  isQuestion: boolean;
  answerWords: number;
  answerText: string;
};

export type ParsedPage = {
  url: string;
  title: string;
  description: string;
  h1Count: number;
  headings: HeadingInfo[];
  jsonLdTypes: string[];
  jsonLdBlocks: unknown[];
  wordCount: number;
  text: string;
  /** True when the server sent mostly script and almost no readable text. */
  unreadable: boolean;
};

export type RobotsReport = {
  found: boolean;
  url: string;
  /** The path on the audited page that the rules were matched against. */
  path: string;
  blockedBots: string[];
  allowedBots: string[];
  summary: string;
};

export type LlmsReport = {
  found: boolean;
  url: string;
  bytes: number;
  /** True when the file has a heading, summary, or links an engine can use. */
  valid: boolean;
};

export type AiGrade = {
  score: number;
  entityClarity: number;
  statistics: number;
  authority: number;
  notes: string[];
} | null;

export type SiteAuditPage = {
  url: string;
  score: number;
  technicalScore: number;
  modelScore: number | null;
  wordCount: number;
  unreadable: boolean;
};

export type SiteAuditResult = {
  url: string;
  target: string;
  score: number;
  technicalScore: number;
  modelScore: number | null;
  band: "needs work" | "partial" | "strong";
  pages: SiteAuditPage[];
  /** Pages robots.txt kept us out of, each with the plain sentence we showed. */
  skipped: { url: string; reason: string }[];
  robots: RobotsReport;
  llms: LlmsReport;
  generatedAt: string;
  /** True when this result came from the in process cache. */
  cached: boolean;
};

export type AuditResult = {
  url: string;
  target: string;
  score: number;
  /** Points earned by the fixed checks, always present. */
  technicalScore: number;
  /** The model's own grade, null when the model pass did not run. */
  modelScore: number | null;
  band: "needs work" | "partial" | "strong";
  findings: Finding[];
  page: {
    title: string;
    description: string;
    h1Count: number;
    wordCount: number;
    headings: HeadingInfo[];
    jsonLdTypes: string[];
    unreadable: boolean;
  };
  robots: RobotsReport;
  llms: LlmsReport;
  ai: AiGrade;
  aiNote: string;
  jsonLdDraft: string;
  generatedAt: string;
  /** True when this result came from the in process cache. */
  cached: boolean;
};
