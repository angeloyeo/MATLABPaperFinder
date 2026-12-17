from datetime import date, timedelta

import pycountry

COUNTRIES = {c.alpha_2: c.name for c in pycountry.countries}
SEARCH_COUNTRIES = dict(sorted({'US': 'United States', 'CN': 'China', 'JP': 'Japan',
                               'KR': 'South Korea', 'DE': 'Germany', 'FR': 'France',
                               'IT': 'Italy', 'ES': 'Spain', 'GB': 'United Kingdom',
                               'SG': 'Singapore', 'TH': 'Thailand', 'AU': 'Australia',
                               'NZ': 'New Zealand', 'IN': 'India'}.items(),
                              key=lambda item: item[1]))
from .taxonomy import FIELDS, normalize_topic


def validate_filters(data):
    if not isinstance(data, dict):
        raise ValueError('Filters must be an object.')
    countries = data.get('countries', [])
    if not isinstance(countries, list) or any(not isinstance(c, str) or c not in COUNTRIES for c in countries):
        raise ValueError('Choose valid country codes.')
    query, account = data.get('query', ''), data.get('account', '')
    if not isinstance(query, str) or len(query) > 250 or not isinstance(account, str) or len(account) > 250:
        raise ValueError('Search text is too long.')
    topic = normalize_topic(data.get('topic', ''))
    if topic not in ['', *FIELDS]:
        raise ValueError('Choose a supported application area.')
    product = data.get('product', '')
    if product not in ['', 'MATLAB', 'Simulink']:
        raise ValueError('Choose a supported product.')
    start, end = data.get('from', ''), data.get('to', '')
    for value in (start, end):
        if not isinstance(value, str):
            raise ValueError('Dates must use YYYY-MM-DD.')
        if value:
            date.fromisoformat(value)
    if start and end and start > end:
        raise ValueError('The start date must not be after the end date.')
    days = data.get('rolling_days', 0)
    if not isinstance(days, int) or not 0 <= days <= 3650:
        raise ValueError('Rolling publication window must be 0–3,650 days.')
    first, corresponding = data.get('first', False), data.get('corresponding', False)
    if not isinstance(first, bool) or not isinstance(corresponding, bool):
        raise ValueError('Author role filters must be boolean.')
    view = data.get('view', 'all')
    if view not in ['all', 'latest']:
        raise ValueError('Choose a supported view.')
    sort = data.get('sort', 'date_desc')
    if sort not in ['date_desc', 'date_asc', 'seen_desc', 'title']:
        raise ValueError('Choose a supported sort order.')
    return dict(countries=sorted(set(countries)), query=query.strip(), account=account,
                topic=topic, product=product, **{'from': start, 'to': end},
                rolling_days=days, first=first, corresponding=corresponding, view=view, sort=sort)


def matching(rows, filters, today=None):
    today = today or date.today()
    start = filters['from']
    if filters['rolling_days']:
        start = max(start, (today - timedelta(days=filters['rolling_days'])).isoformat())
    selected = set(filters['countries'])
    tokens = filters['query'].casefold().split()
    output = []
    for row in rows:
        if selected and not selected.intersection(row.get('countries', [])):
            continue
        if normalize_topic(filters['topic']) and normalize_topic(filters['topic']) not in row.get('fields', []):
            continue
        if filters.get('product') and filters['product'] not in row.get('products', []):
            continue
        if filters['account'] and filters['account'] not in row.get('universities', []):
            continue
        published = row.get('publication_date', '')
        if (start and published < start) or (filters['to'] and published > filters['to']):
            continue
        # Roles must belong to an educational affiliation in a selected country.
        role_countries = selected or set(row.get('countries', []))
        if filters['first'] and not role_countries.intersection(row.get('first_author_countries', [])):
            continue
        if filters['corresponding'] and not role_countries.intersection(row.get('corresponding_author_countries', [])):
            continue
        haystack = ' '.join([row.get('title', ''), row.get('journal', ''), row.get('doi', ''),
                             row.get('quotes', ''), row.get('affiliations', ''),
                             *row.get('authors', []), *row.get('universities', []),
                             *row.get('fields', [])]).casefold()
        if all(token in haystack for token in tokens):
            output.append(row)
    sort = filters.get('sort', 'date_desc')
    if sort == 'title':
        return sorted(output, key=lambda r: r.get('title', '').casefold())
    key = 'discovered_at' if sort == 'seen_desc' else 'publication_date'
    return sorted(output, key=lambda r: (r.get(key, ''), r['doi']), reverse=sort != 'date_asc')
