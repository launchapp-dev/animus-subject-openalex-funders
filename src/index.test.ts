import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://api.openalex.org",
  search: "National Institutes of Health",
  limit: 25,
};

const funder = {
  id: "https://openalex.org/F4320332161",
  display_name: "National Institutes of Health",
  alternate_titles: ["US National Institutes of Health", "Institutos Nacionales de la Salud", "NIH"],
  country_code: "US",
  description: "US government medical research agency",
  homepage_url: "http://www.nih.gov",
  image_url: "https://commons.wikimedia.org/wiki/Special:FilePath/NIH_logo.svg",
  image_thumbnail_url: "https://commons.wikimedia.org/wiki/Special:Redirect/file/NIH_logo.svg?width=300",
  awards_count: 2602394,
  grants_count: null,
  works_count: 1614552,
  cited_by_count: 95694876,
  summary_stats: { h_index: 1862, i10_index: 1066202, "2yr_mean_citedness": 5.408402225839744 },
  roles: [
    { role: "funder", id: "https://openalex.org/F4320332161", works_count: 1614552 },
    { role: "institution", id: "https://openalex.org/I1299303238", works_count: 271233 },
  ],
  ids: {
    openalex: "https://openalex.org/F4320332161",
    ror: "https://ror.org/01cwqze88",
    wikidata: "https://www.wikidata.org/entity/Q390551",
    crossref: "100000002",
    doi: "10.13039/100000002",
  },
  counts_by_year: [{ year: 2025, works_count: 57563, cited_by_count: 1528996 }],
  works_api_url: null,
  created_date: "2023-02-13T20:32:25",
  updated_date: "2026-05-30T04:05:16",
};

describe("OpenAlex funder helpers", () => {
  it("builds ids", () => {
    expect(funderId(funder)).toBe("https://openalex.org/F4320332161");
    expect(shortFunderId(funder.id)).toBe("F4320332161");
    expect(funderSubjectId(funder.id)).toBe("openalex.funder:https%3A%2F%2Fopenalex.org%2FF4320332161");
    expect(parseFunderSubjectId("openalex.funder:https%3A%2F%2Fopenalex.org%2FF4320332161")).toBe(funder.id);
    expect(parseFunderSubjectId("F4320332161")).toBe("F4320332161");
  });

  it("maps funders to subjects", () => {
    const subject = subjectFromFunder(config, funder, "2026-05-30T08:00:00Z");
    expect(subject.id).toBe("openalex.funder:https%3A%2F%2Fopenalex.org%2FF4320332161");
    expect(subject.kind).toBe("openalex.funder");
    expect(subject.title).toBe("National Institutes of Health");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("us");
    expect(subject.assignee).toBe("US");
    expect(subject.url).toBe("https://openalex.org/F4320332161");
    expect(subject.priority).toBe(1);
    expect(subject.custom?.short_id).toBe("F4320332161");
    expect(subject.custom?.country_code).toBe("US");
    expect(subject.custom?.homepage_url).toBe("http://www.nih.gov");
    expect(subject.custom?.awards_count).toBe(2602394);
    expect(subject.custom?.roles).toEqual(funder.roles);
    expect(subject.custom?.ids).toEqual(funder.ids);
  });

  it("extracts funder fields", () => {
    expect(titleFromFunder(funder)).toBe("National Institutes of Health");
    expect(descriptionFromFunder(funder)).toBe("US government medical research agency | country:US | awards:2602394 | works:1614552 | citations:95694876 | h-index:1862");
    expect(nativeStatus(funder)).toBe("us");
    expect(nativeStatus({ ...funder, country_code: "GB" })).toBe("gb");
    expect(statusFromFunder({})).toBe("ready");
    expect(priorityFromFunder({ ...funder, cited_by_count: 1200000 })).toBe(2);
    expect(priorityFromFunder({ ...funder, cited_by_count: 10 })).toBe(3);
    expect(priorityFromFunder({ ...funder, works_count: 0, cited_by_count: 0 })).toBe(4);
  });

  it("labels and filters funders", () => {
    expect(labelsFromFunder(config, funder)).toEqual([
      "openalex",
      "funder",
      "us",
      "search:national-institutes-of-health",
      "country:us",
      "ror",
      "wikidata",
      "crossref",
      "doi",
    ]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "NIH" }, funder)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "I1299303238" }, funder)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "100000002" }, funder)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, funder)).toBe(false);
    expect(matchesFilters(config, funder, { labels_all: ["openalex", "crossref"] })).toBe(true);
  });

  it("normalizes timestamps and limits", () => {
    expect(toIso("2023-02-13T20:32:25")).toBe("2023-02-13T20:32:25.000Z");
    expect(toIso(undefined)).toBeUndefined();
    expect(listLimit({ limit: 5 }, 25)).toBe(5);
    expect(listLimit({ limit: 200 }, 25)).toBe(25);
  });
});
