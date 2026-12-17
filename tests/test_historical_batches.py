import json
import os
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from blacklight.collector import collect
from blacklight.snapshot import SnapshotStore, read, write
from tools.backfill import merge, periods


class HistoricalBatchTests(unittest.TestCase):
    def test_new_countries_cover_all_quarters_since_january_2021(self):
        batches = periods(date(2026, 12, 17), date(2021, 1, 1))
        self.assertEqual(len(batches), 24)
        self.assertEqual(batches[0]['start'], '2021-01-01')
        self.assertEqual(batches[-1]['end'], '2026-12-17')
        for previous, following in zip(batches, batches[1:]):
            self.assertEqual(date.fromisoformat(previous['end']) + timedelta(days=1), date.fromisoformat(following['start']))

    def test_quarters_cover_every_remaining_day(self):
        batches = periods(date(2026, 12, 16), date(2021, 4, 1))
        self.assertEqual(len(batches), 23)
        self.assertEqual(batches[0]['start'], '2021-04-01')
        self.assertEqual(batches[-1]['end'], '2026-12-16')
        for previous, following in zip(batches, batches[1:]):
            self.assertEqual(date.fromisoformat(previous['end']) + timedelta(days=1), date.fromisoformat(following['start']))

    def test_grouped_search_respects_both_date_bounds(self):
        calls = []
        def request(url, **kwargs):
            calls.append(parse_qs(urlparse(url).query))
            return {'body': '{"results": []}'}
        with tempfile.TemporaryDirectory() as temp, \
             patch.dict(os.environ, {'COLLECT_CACHE_DIR': temp, 'COLLECT_PUBLICATION_START': '2022-04-01',
                                    'COLLECT_PUBLICATION_END': '2022-06-30', 'COLLECT_GROUP_COUNTRIES': '1',
                                    'COLLECT_BACKFILL_MONTHS': '120', 'COLLECT_REFRESH_CONTACTS': '0'}), \
             patch('blacklight.collector.legacy.request', side_effect=request), \
             patch('blacklight.collector.legacy.epmc_lookup', return_value=({}, [])):
            report = collect(SnapshotStore([], {}), datetime(2026, 12, 16, tzinfo=timezone.utc), ['US', 'DE'])
        self.assertEqual(report['publication_end'], '2022-06-30')
        self.assertEqual(set(map(tuple, report['successful_windows'])), set(map(tuple, report['searched_windows'])))
        for call in calls:
            filters = call['filter'][0]
            self.assertIn('authorships.countries:de|us', filters)
            self.assertNotIn('2026', filters)

    def test_merge_keeps_existing_papers_and_deduplicates_additions(self):
        rows, state = read()
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            destination = root / 'data'
            destination.mkdir()
            write(destination, rows, state)
            for label in ['2022-01', '2022-04']:
                directory = root / 'downloads' / label
                directory.mkdir(parents=True)
                new = dict(rows[0], doi='https://doi.org/10.1234/historical-new', publication_date='2022-02-01')
                write(directory, [*rows, new], state)
                report = dict(label=label, start='2022-01-01', end='2022-03-31', status='complete',
                              collection={'new': 1, 'verified': 1, 'warnings': [], 'countries': ['US']})
                (directory / 'run-report.json').write_text(json.dumps(report), encoding='utf-8')
            report = merge(root / 'downloads', destination, expected=[{'label': '2022-01'}, {'label': '2022-04'}])
            merged, _ = read(destination)
            self.assertEqual(report['new'], 1)
            self.assertEqual(len(merged), len(rows) + 1)
            self.assertEqual(report['warnings'], [])
