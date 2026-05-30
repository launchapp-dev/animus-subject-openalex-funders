# animus-subject-openalex-funders

OpenAlex funders subject backend plugin for Animus.

This plugin uses the public OpenAlex Funders API to expose research funding organizations and their grant-linked scholarly output as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-openalex-funders
```

Optional environment:

- `OPENALEX_FUNDER_SEARCH`: funder search query, default `National Institutes of Health`
- `OPENALEX_API_URL`: API base URL, default `https://api.openalex.org`
- `OPENALEX_FUNDER_FILTER`: optional OpenAlex funders filter expression
- `OPENALEX_FUNDER_SORT`: optional OpenAlex funders sort expression
- `OPENALEX_FUNDER_LOCAL_QUERY`: local post-fetch text filter
- `OPENALEX_FUNDER_LIMIT`: max funders from 1 to 100, default `25`
- `OPENALEX_MAILTO`: optional contact email sent to the OpenAlex polite pool

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
