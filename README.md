# PFinder — MATLAB Paper Finder

PFinder is a searchable archive of academic papers that explicitly mention MATLAB or Simulink and have publicly verifiable evidence of software use. This repository contains the website, paper collection tools, and published dataset.

[Explore PFinder](https://angeloyeo.github.io/MATLABPaperFinder/)

## Features

- Search titles, authors, universities, and software usage passages.
- Filter by product (MATLAB or Simulink), university affiliation country, application area, publication date, and author role.
- Explore papers from Australia, China, France, Germany, India, Italy, Japan, New Zealand, Singapore, South Korea, Spain, Thailand, the United Kingdom, and the United States.
- Select countries to narrow the university list to schools in those countries.
- Read usage quotations and follow links to the original sources.
- View corresponding-author contact information when publicly verified.
- Export matching papers as CSV.

The archive is updated through recurring literature searches targeting papers published from January 1, 2021 onward. Filtered RSS support is implemented through a Cloudflare Worker. See [RSS setup](rss/README.md); the subscription button becomes available after the service URL is configured.

## Sources and limitations

PFinder searches OpenAlex and verifies software usage in accessible public article text, with additional metadata from Europe PMC.

The archive is not a complete list of papers that use MATLAB or Simulink, and its counts do not measure total usage in research. Papers may be missed when authors omit the software name, mentions are not indexed, full text is unavailable, or papers fall outside the collection limits. Coverage varies by country and publication period. Application areas are inferred from titles and abstracts.

Questions or feedback: [Angelo Yeo](mailto:angeloyeo@gmail.com) or [open an issue](https://github.com/angeloyeo/MATLABPaperFinder/issues/new).
