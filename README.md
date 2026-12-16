# PFinder — MATLAB Paper Finder

A searchable archive of academic papers with publicly verified MATLAB or Simulink usage. The website is static and runs on GitHub Pages. Python collects and verifies papers through GitHub Actions; JavaScript searches the published archive in the browser. No IPWS, internal database, Flask hosting, or SMTP configuration is required.

Website: https://angeloyeo.github.io/MATLABPaperFinder/

## Search features

- University affiliation countries: China, France, Germany, Italy, Japan, South Korea, Spain, United Kingdom and United States.
- Sixteen application areas, publication periods, university and author-role filters.
- Search titles, authors, institutions and verified usage passages.
- Public source links and corresponding-author names/emails when verifiable.
- Export the current view as CSV or share its URL.
- Last published collection time and new-in-last-collection view.

RSS updates are planned for a future release. The initial GitHub snapshot contains 54 verified papers from the existing PFinder archive. Country coverage depends on successful public full-text verification and is not guaranteed to be evenly distributed.

## Enable GitHub Pages

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Open **Actions → Refresh papers and publish Pages**. If GitHub displays a workflow enablement prompt, enable workflows.
4. Choose **Run workflow**, branch `main`. Leave **Collect new papers before publishing** unchecked for the first website-only publication. Check it to test collection and publishing together.
5. Inspect **Publish website** and **Verify published revision and data**. A successful run reports: `Pages verified: expected source revision and CSV SHA-256 are served.`

The workflow declares the permissions it needs. If automatic data push is rejected, check **Settings → Actions → General → Workflow permissions** and repository rules for `main`. No personal access token is required for the normal workflow: GitHub supplies its short-lived `GITHUB_TOKEN`.

The schedule runs daily at **08:00 Korea time** (`0 23 * * *` UTC on the preceding day). GitHub schedules run on the default branch and can be delayed. For public repositories, GitHub may disable scheduled workflows after 60 days without repository activity; re-enable them under Actions if needed.

## Optional OpenAlex API key

If required by the current OpenAlex policy or quota, add `OPENALEX_API_KEY` under **Settings → Secrets and variables → Actions → New repository secret**. Do not commit keys or copy internal IPWS/DB tokens to this repository.

## How refresh works

```text
GitHub schedule / manual workflow
  → existing Python OpenAlex + public full-text collector
  → validated data/papers.csv and data/collection.json
  → commit and push only substantive data changes
  → build the static website from the updated checkout
  → deploy Pages and verify the CSV hash and source revision
```

The same workflow continues after its data commit, so the site contains the new data rather than the original workflow checkout. Data commits include `[skip ci]`; pushes made with `GITHUB_TOKEN` also do not launch another push workflow. Workflow concurrency serializes collection and deployment; a changed remote `main` aborts collection push rather than force pushing. GitHub may coalesce pending concurrent runs; the next schedule still collects against current `main`.

If the published source revision and CSV hash already match, deployment is skipped. If an earlier deployment failed, a later run can republish the unchanged snapshot. Source-only pushes still publish the website. Primary collection errors preserve the committed snapshot and fail the workflow. Partial Europe PMC metadata failures are warnings; every added paper still requires a verified public usage passage. No missing emails are invented.

Collection is bounded: a 730-day requested publication window, the latest 30 days plus three rotating older calendar months per run, two pages per product/country/window, and at most 150 full-text candidates per run. Candidates are balanced across publication months, areas and affiliation countries. GitHub Actions caches the backfill cursor and verification attempts even when the CSV is unchanged. The website distinguishes the requested window from the actual earliest/latest verified papers. Application areas are sorted A�Z; date filters use MM/DD/YYYY. This is not an exhaustive search. The existing parser/storage helpers are reused, with an in-memory snapshot adapter; there is no database connection during collection or website serving.

## Local preview

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python tools/build_pages.py
python -m http.server 8080 --directory _site
```

Open http://localhost:8080/. `data/papers.csv` uses JSON within list-valued CSV cells. The manifest contains the CSV SHA-256; line endings are fixed so Windows and Linux produce the same hash. `_site` is generated and ignored by Git.

For a collection-only experiment, run `python -m blacklight.refresh_csv`. This updates local snapshot files on success but does not commit or publish them.

Optional Playwright checks are in `tests/browser_check.py`; Playwright is not a runtime dependency.

For a broader manual collection, enable **Search every month in the two-year window** in Actions. This searches all monthly slices and verifies up to 300 candidates; public full-text access and page limits still make coverage partial.
