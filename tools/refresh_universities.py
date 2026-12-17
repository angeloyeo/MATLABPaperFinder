"""Backfill institution country metadata for papers already in the archive."""
import concurrent.futures
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from blacklight.snapshot import read, write
from blacklight.institutions import university_countries, combine_countries


def main():
    rows, state = read()
    ids = sorted({match.group() for row in rows
                  if (match := re.search(r'W\d+', row.get('source_url', '')))})
    batches = [ids[index:index + 50] for index in range(0, len(ids), 50)]
    def lookup(batch):
        params = {'filter': 'openalex_id:' + '|'.join(batch), 'select': 'id,authorships', 'per-page': 50}
        if os.environ.get('OPENALEX_API_KEY'):
            params['api_key'] = os.environ['OPENALEX_API_KEY']
        request = urllib.request.Request('https://api.openalex.org/works?' + urlencode(params),
                                         headers={'User-Agent': 'PFinder university metadata'})
        with urllib.request.urlopen(request, timeout=30) as response:
            return university_countries(json.load(response)['results'])
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        mappings = list(pool.map(lookup, batches))
    state['university_countries'] = combine_countries(state.get('university_countries', {}), *mappings)
    state['university_metadata_updated_at'] = datetime.now(timezone.utc).isoformat()
    write(ROOT / 'data', rows, state)
    names = {name for row in rows for name in row['universities']}
    unresolved = names - set(state['university_countries'])
    print(json.dumps({'requests': len(batches), 'universities': len(names), 'resolved': len(names) - len(unresolved),
                      'unresolved': sorted(unresolved)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
