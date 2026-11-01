"""Validate saved first-party page evidence and emit the comp report."""
import datetime as dt
import hashlib
import json
import pathlib
import re
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parent
EDT = ZoneInfo('America/New_York')
START = dt.datetime(2026, 8, 3, tzinfo=EDT)
END = dt.datetime(2026, 11, 1, tzinfo=EDT)
UIDS = ['c8e2038e-cb45-11f1-9234-0affc8ad4933',
        '9a24f27c-b14b-11f1-a38d-0ad40a69ff9d',
        'dc52e8e0-91f0-11f1-bd27-0a58a9feac02']
rows = []
for uid in UIDS:
    meta = json.loads((ROOT / (uid + '.browser.retrieval.json')).read_text())
    raw = pathlib.Path(meta['raw_body_path']).read_text()
    body = pathlib.Path(meta['readable_body_path']).read_text()
    listings = []
    for chunk in re.findall(r'self\.__next_f\.push\((\[.*?\])\)</script>', raw):
        try:
            a = json.loads(chunk)
        except json.JSONDecodeError:
            continue
        if len(a) < 2 or not isinstance(a[1], str):
            continue
        marker = '"prefetchedItemData":'
        if marker in a[1]:
            listing, _ = json.JSONDecoder().raw_decode(a[1].split(marker, 1)[1])
            if listing.get('id') == uid:
                listings.append(listing)
    assert listings, uid
    listing = listings[0]
    assert listing['status'] == 'STATUS_SOLD'
    assert listing['states']['isClosed'] is True
    assert listing['listingType'] == 'WEEKLY'
    assert listing['auction']['status'] == 'CLOSED'
    assert listing['bidCount'] > 0
    vault = listing['vaultItem']
    assert vault['gradingService']['name'] == 'PSA'
    assert vault['cardGrade']['grade'] == 8
    assert vault['cardMetadata']['year'] == '1986'
    assert vault['cardMetadata']['brand'] == 'Fleer'
    assert vault['cardMetadata']['set'] == 'Fleer'
    assert vault['cardMetadata']['cardNumber'] == '57'
    assert vault['cardMetadata']['subject'] == 'Michael Jordan'
    assert listing['title'].endswith('PSA 8 NM-MT')
    assert not re.search(r'PSA 8\s*\(', listing['title'])
    assert len(listing['collectSales']) == 1
    sale = listing['collectSales'][0]
    sold = dt.datetime.fromisoformat(sale['soldDate'].replace('Z', '+00:00'))
    assert START <= sold < END
    displayed_date = re.search(r'SOLD:\s*([^\n]+)', body).group(1)
    parsed_date = dt.datetime.strptime(displayed_date, '%b %d, %Y').date()
    assert parsed_date == sold.astimezone(EDT).date()
    amount_text = re.search(r'\n(\$[\d,]+)\n', body).group(1)
    amount_cents = int(amount_text.replace('$', '').replace(',', '')) * 100
    assert amount_cents == sale['soldFor']['amountInCents']
    assert sale['soldFor']['currency'] == 'USD'
    assert "W/ Buyer's Premium" in body
    assert vault['gradeCert'] in body
    (ROOT / (uid + '.listing.json')).write_text(json.dumps(listing, indent=2) + '\n')
    rows.append({
        'source_platform': 'Fanatics Collect',
        'original_url': meta['original_url'],
        'final_url': meta['final_url'],
        'canonical_url': 'https://www.fanaticscollect.com/weekly/' + uid + '/' + listing['slug'],
        'listing_uuid': uid,
        'listing_integer_id': listing['integerId'],
        'auction_name': listing['auction']['name'],
        'lot_id_displayed': listing['lotString'],
        'title': listing['title'],
        'card': vault['cardMetadata'],
        'grader': 'PSA', 'grade': 8,
        'grade_qualifier': None,
        'unqualified_evidence_basis': 'First-party lot title and grade metadata show PSA 8 NM-MT with no qualifier; independent PSA certification lookup and physical slab-image inspection not completed.',
        'certification_number': vault['gradeCert'],
        'certification_lookup_url_shown': vault['gradingServiceUrl'],
        'status_displayed': 'SOLD',
        'status_embedded': listing['status'],
        'auction_status_embedded': listing['auction']['status'],
        'listing_type_embedded': listing['listingType'],
        'bid_count': listing['bidCount'],
        'sold_date_displayed': displayed_date,
        'browser_timezone': meta['browser_timezone'],
        'sale_timestamp_utc': sale['soldDate'],
        'sale_timestamp_edt': sold.astimezone(EDT).isoformat(),
        'sale_timestamp_evidence_path': 'prefetchedItemData.collectSales[0].soldDate',
        'scheduled_auction_end_utc': listing['auction']['endsAt'],
        'actual_sale_vs_schedule_note': 'Actual collectSales timestamp is used, not the scheduled auction ending time.',
        'currency': sale['soldFor']['currency'],
        'displayed_amount': amount_text,
        'displayed_amount_cents': amount_cents,
        'buyer_premium_included': True,
        'buyer_premium_label': "W/ Buyer's Premium",
        'hammer_amount': None,
        'buyer_premium_rate': None,
        'buyer_premium_amount': None,
        'fee_breakdown_status': 'unknown; no hammer or premium breakdown inferred from currentBid or arithmetic',
        'within_requested_window': True,
        'retrieved_at_utc': meta['retrieved_at_utc'],
        'raw_body_path': meta['raw_body_path'],
        'raw_body_kind': 'Unmodified rendered document.documentElement.outerHTML from normal public browser navigation, not original HTTP response bytes',
        'readable_body_path': meta['readable_body_path'],
        'listing_evidence_path': str(ROOT / (uid + '.listing.json')),
        'raw_body_sha256': hashlib.sha256(raw.encode()).hexdigest(),
    })
rows.sort(key=lambda row: row['sale_timestamp_utc'])
report = {
    'report_created_at_utc': dt.datetime.now(dt.timezone.utc).isoformat(),
    'requested_cohort': 'Original 1986-87 Fleer Michael Jordan #57, PSA 8 without qualifier, completed public auctions only',
    'source_year_naming': 'Fanatics titles/metadata use 1986 Fleer rather than 1986-87; set Fleer, card 57, not Fleer Sticker #8 or a reprint.',
    'window': {'start_inclusive_edt': START.isoformat(), 'end_exclusive_edt': END.isoformat(),
               'start_inclusive_utc': START.astimezone(dt.timezone.utc).isoformat(),
               'end_exclusive_utc': END.astimezone(dt.timezone.utc).isoformat(),
               'duration_days': (END-START).days},
    'verified_lot_count': len(rows), 'lots': rows,
    'coverage': 'Three verified first-party lots; deliberately bounded sample, not an exhaustive census of the 90-day period.',
    'trend_inference': None,
    'trend_warning': 'No market trend, return, average, median, or momentum conclusion is inferred from this sparse selected sample.',
    'issues': [
        'Direct urllib first-party HTTP requests returned 403/error 1010. Normal public browser navigation succeeded without login, challenge solving, or access bypass.',
        'Search snippets show next-day UTC dates, while the browser renders local EDT dates. Actual lot collectSales timestamps validate the local dates and the requested window.',
        'CDP original-resource retrieval failed because the document was not cached. Saved browser raw HTML is rendered DOM, clearly distinguished from HTTP response bytes.',
        'Screenshot capture timed out; no image-based slab/cert verification is claimed.',
        'Fee breakdown remains unknown; displayed totals explicitly include buyer premium.',
    ],
    'attempted_urls': [row['original_url'] for row in rows],
    'direct_http_attempt_log_path': str(ROOT / 'retrievals.json'),
    'search_discovery_log_path': str(ROOT / 'search_discovery.json'),
    'restrictions_respected': ['No account or login', 'No purchases', 'No paid or credit-consuming API requests', 'No access bypass', 'No publishing'],
}
assert len(rows) == 3 and len(set(row['listing_uuid'] for row in rows)) == 3
assert report['window']['duration_days'] == 90
(ROOT / 'jordan_psa8_auction_report.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps({'verified_lot_count': len(rows), 'report_path': str(ROOT / 'jordan_psa8_auction_report.json'), 'window': report['window'], 'lots': [{k: r[k] for k in ['lot_id_displayed','sale_timestamp_utc','sale_timestamp_edt','displayed_amount','currency','certification_number']} for r in rows]}, indent=2))
