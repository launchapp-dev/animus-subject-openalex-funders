import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-openalex-funders";
const VERSION = "0.1.0";
const SUBJECT_KIND = "openalex.funder";
const DEFAULT_API_URL = "https://api.openalex.org";
const DEFAULT_SEARCH = "National Institutes of Health";

interface Config {
  apiUrl: string;
  search: string;
  filter?: string;
  sort?: string;
  mailto?: string;
  localQuery?: string;
  limit: number;
}

interface OpenAlexFunder {
  id?: string;
  display_name?: string;
  alternate_titles?: string[];
  country_code?: string | null;
  description?: string | null;
  homepage_url?: string | null;
  image_url?: string | null;
  image_thumbnail_url?: string | null;
  awards_count?: number | null;
  grants_count?: number | null;
  works_count?: number;
  cited_by_count?: number;
  summary_stats?: { h_index?: number; i10_index?: number; "2yr_mean_citedness"?: number };
  roles?: Array<{ role?: string; id?: string; works_count?: number }>;
  ids?: Record<string, string | number | null | undefined>;
  counts_by_year?: Array<{ year?: number; works_count?: number; cited_by_count?: number }>;
  works_api_url?: string | null;
  created_date?: string;
  updated_date?: string;
}

interface OpenAlexListResponse {
  meta?: { count?: number; per_page?: number; page?: number; next_cursor?: string };
  results?: OpenAlexFunder[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("OPENALEX_API_URL"), DEFAULT_API_URL),
    search: optionalEnv("OPENALEX_FUNDER_SEARCH") ?? optionalEnv("OPENALEX_SEARCH") ?? DEFAULT_SEARCH,
    filter: optionalEnv("OPENALEX_FUNDER_FILTER") ?? optionalEnv("OPENALEX_FILTER"),
    sort: optionalEnv("OPENALEX_FUNDER_SORT") ?? optionalEnv("OPENALEX_SORT"),
    mailto: optionalEnv("OPENALEX_MAILTO"),
    localQuery: optionalEnv("OPENALEX_FUNDER_LOCAL_QUERY") ?? optionalEnv("OPENALEX_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("OPENALEX_FUNDER_LIMIT") ?? optionalEnv("OPENALEX_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function funderId(funder: OpenAlexFunder): string {
  return funder.id ?? "";
}

function shortFunderId(id: string): string {
  return id.replace(/^https?:\/\/openalex\.org\//, "");
}

function funderSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseFunderSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!value) throw new Error(`expected id '${SUBJECT_KIND}:<openalex-funder-id>', got '${id}'`);
  return value;
}

function toIso(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value) ? `${value}Z` : value;
  const millis = Date.parse(normalized);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function titleFromFunder(funder: OpenAlexFunder): string {
  return funder.display_name || shortFunderId(funderId(funder));
}

function nativeStatus(funder: OpenAlexFunder): string {
  return funder.country_code ? normalizeLabelValue(funder.country_code) : "funder";
}

function statusFromFunder(funder: OpenAlexFunder): SubjectStatus {
  return funderId(funder) && titleFromFunder(funder) ? "done" : "ready";
}

function priorityFromFunder(funder: OpenAlexFunder): number {
  const cited = funder.cited_by_count ?? 0;
  if (cited >= 10000000) return 1;
  if (cited >= 1000000) return 2;
  if ((funder.works_count ?? 0) > 0) return 3;
  return 4;
}

function labelsFromFunder(config: Config, funder: OpenAlexFunder): string[] {
  const labels = new Set<string>(["openalex", "funder", nativeStatus(funder)]);
  if (config.search) labels.add(`search:${normalizeLabelValue(config.search)}`);
  if (funder.country_code) labels.add(`country:${normalizeLabelValue(funder.country_code)}`);
  if (funder.ids?.ror) labels.add("ror");
  if (funder.ids?.wikidata) labels.add("wikidata");
  if (funder.ids?.crossref) labels.add("crossref");
  if (funder.ids?.doi) labels.add("doi");
  return [...labels];
}

function descriptionFromFunder(funder: OpenAlexFunder): string {
  const country = funder.country_code ? `country:${funder.country_code}` : undefined;
  const awards = funder.awards_count === undefined || funder.awards_count === null ? undefined : `awards:${funder.awards_count}`;
  const grants = funder.grants_count === undefined || funder.grants_count === null ? undefined : `grants:${funder.grants_count}`;
  const stats = [`works:${funder.works_count ?? 0}`, `citations:${funder.cited_by_count ?? 0}`];
  const hIndex = funder.summary_stats?.h_index === undefined ? undefined : `h-index:${funder.summary_stats.h_index}`;
  return [funder.description, country, awards, grants, ...stats, hIndex].filter(Boolean).join(" | ");
}

function subjectFromFunder(config: Config, funder: OpenAlexFunder, fetchedAt = new Date().toISOString()): Subject {
  const id = funderId(funder);
  return {
    id: funderSubjectId(id),
    kind: SUBJECT_KIND,
    title: titleFromFunder(funder),
    description: descriptionFromFunder(funder),
    status: statusFromFunder(funder),
    created_at: toIso(funder.created_date) ?? fetchedAt,
    updated_at: toIso(funder.updated_date) ?? fetchedAt,
    labels: labelsFromFunder(config, funder),
    assignee: funder.country_code || undefined,
    url: id || undefined,
    native_status: nativeStatus(funder),
    priority: priorityFromFunder(funder),
    custom: {
      openalex_id: id,
      short_id: shortFunderId(id),
      alternate_titles: funder.alternate_titles,
      country_code: funder.country_code,
      description: funder.description,
      homepage_url: funder.homepage_url,
      image_url: funder.image_url,
      image_thumbnail_url: funder.image_thumbnail_url,
      awards_count: funder.awards_count,
      grants_count: funder.grants_count,
      works_count: funder.works_count,
      cited_by_count: funder.cited_by_count,
      summary_stats: funder.summary_stats,
      roles: funder.roles,
      ids: funder.ids,
      counts_by_year: funder.counts_by_year,
      works_api_url: funder.works_api_url,
      raw: funder,
    },
  };
}

function matchesConfiguredFilters(config: Config, funder: OpenAlexFunder): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    funder.id,
    funder.display_name,
    funder.alternate_titles?.join(" "),
    funder.country_code,
    funder.description,
    funder.homepage_url,
    funder.roles?.map((role) => [role.role, role.id].filter(Boolean).join(" ")).join(" "),
    Object.values(funder.ids ?? {}).join(" "),
    funder.works_api_url,
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, funder: OpenAlexFunder, params: SubjectListParams): boolean {
  if (!funderId(funder) || !matchesConfiguredFilters(config, funder)) return false;
  const subject = subjectFromFunder(config, funder);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

class OpenAlexFundersClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    if (this.config.mailto) url.searchParams.set("mailto", this.config.mailto);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`OpenAlex API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(limit = this.config.limit): Promise<OpenAlexFunder[]> {
    const payload = await this.requestJson<OpenAlexListResponse>("/funders", {
      search: this.config.search,
      filter: this.config.filter,
      sort: this.config.sort,
      per_page: limit,
    });
    return payload.results ?? [];
  }

  async get(id: string): Promise<OpenAlexFunder> {
    return this.requestJson<OpenAlexFunder>(`/funders/${encodePart(shortFunderId(id))}`);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: OpenAlexFundersClient; config: Config } | null = null;
  const runtime = (): { client: OpenAlexFundersClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new OpenAlexFundersClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list(listLimit(params, config.limit));
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromFunder(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromFunder(config, await client.get(parseFunderSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["funder", "us", "gb", "de", "cn", "jp", "fr", "ca"],
        status_dispatch_hints: [{ native_status: "us", status: "done" }],
        custom_fields: [
          "openalex_id",
          "short_id",
          "alternate_titles",
          "country_code",
          "description",
          "homepage_url",
          "image_url",
          "image_thumbnail_url",
          "awards_count",
          "grants_count",
          "works_count",
          "cited_by_count",
          "summary_stats",
          "roles",
          "ids",
          "counts_by_year",
          "works_api_url",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list(1);
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  OpenAlexFundersClient,
  descriptionFromFunder,
  labelsFromFunder,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseFunderSubjectId,
  priorityFromFunder,
  funderId,
  funderSubjectId,
  shortFunderId,
  statusFromFunder,
  subjectFromFunder,
  titleFromFunder,
  toIso,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "OpenAlex funders subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "OPENALEX_FUNDER_SEARCH", description: `Optional OpenAlex funder search query. Defaults to ${DEFAULT_SEARCH}.`, required: false },
    { name: "OPENALEX_API_URL", description: `Optional OpenAlex API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "OPENALEX_FUNDER_FILTER", description: "Optional OpenAlex funders filter expression.", required: false },
    { name: "OPENALEX_FUNDER_SORT", description: "Optional OpenAlex funders sort expression.", required: false },
    { name: "OPENALEX_FUNDER_LOCAL_QUERY", description: "Optional local text query applied to funders after fetch.", required: false },
    { name: "OPENALEX_FUNDER_LIMIT", description: "Optional maximum funder count from 1 to 100. Defaults to 25.", required: false },
    { name: "OPENALEX_MAILTO", description: "Optional contact email sent to OpenAlex polite pool.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
