"""Exercise the subscription UI with a configured service, without Cloudflare login."""
import json
import os
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ['BROWSER_EXECUTABLE'], headless=True)
    page = browser.new_page(viewport={'width':1440, 'height':1050})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    def snapshot(route):
        response = route.fetch()
        data = response.json()
        data['metadata']['rss_url'] = 'https://pfinder-rss.example.workers.dev'
        data['metadata']['alerts_available'] = True
        route.fulfill(response=response, json=data)
    page.route('**/data/papers.json', snapshot)
    page.goto(os.environ.get('TEST_BASE_URL', 'http://127.0.0.1:8096/_site/'), wait_until='networkidle')
    page.wait_for_function("() => !document.getElementById('rss-updates').disabled")
    page.locator('#query').fill('control')
    page.locator('#product').select_option('Simulink')
    page.locator('#to').fill('12/17/2026')
    page.locator('#to').dispatch_event('change')
    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('pfinder-filters')).to==='2026-12-17'")
    page.locator('#rss-updates').click()
    page.locator('#rss-dialog').wait_for(state='visible')
    url = page.locator('#rss-url').input_value()
    f = json.loads(parse_qs(urlparse(url).query)['filters'][0])
    assert f['query'] == 'control' and f['product'] == 'Simulink'
    assert f['to'] == '2026-12-17' and 'sort' not in f and 'page' not in f
    assert page.locator('#rss-open').get_attribute('href') == url
    assert page.locator('#rss-date-note').is_visible()
    Path('test-artifacts').mkdir(exist_ok=True)
    page.screenshot(path='test-artifacts/rss-subscription.png')
    page.locator('#rss-close').click()
    assert not page.locator('#rss-dialog').is_visible()
    page.locator('#from').fill('02/30/2026')
    page.locator('#from').dispatch_event('change')
    page.wait_for_function("() => !document.getElementById('search-error').hidden")
    assert page.locator('#rss-updates').is_disabled()
    assert not errors, errors
    browser.close()
print('RSS subscription dialog, saved filters, fixed-date note, and invalid dates verified.')
