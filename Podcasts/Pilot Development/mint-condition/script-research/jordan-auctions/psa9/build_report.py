"""Validate PSA9 lot evidence, preserving displayed/UTC/EDT dates separately."""
import datetime as dt
import hashlib
import json
import pathlib
import re
from zoneinfo import ZoneInfo

P = pathlib.Path(__file__).resolve().parent
TZ = ZoneInfo('America/New_York')
START = dt.datetime(2026, 8, 3, tzinfo=TZ)
END = dt.datetime(2026, 11, 1, tzinfo=TZ)
UIDS = ['b3eabe82-8b97-11f1-924b-0a75b240a311', '90a3f8d4-b2fd-11f1-a38a-0afff030d9bf', 'b7621138-c741-11f1-bfed-0a58a9feac02']
rows = []
for n, uid in enumerate(UIDS, 1):
    meta = json.loads((P / (uid + '.browser.retrieval.json')).read_text())
    raw_path = meta.get('settled_raw_body_path', meta['raw_body_path'])
    body_path = meta.get('settled_readable_body_path', meta['readable_body_path'])
    raw = pathlib.Path(raw_path).read_text()
    body = pathlib.Path(body_path).read_text()
    initial_body = pathlib.Path(meta['readable_body_path']).read_text()
    found = []
    for chunk in re.findall(r'self\.__next_f\.push\((\[.*?\])\)</script>', raw):
        try:
            part = json.loads(chunk)
        except json.JSONDecodeError:
            continue
        if len(part) > 1 and isinstance(part[1], str) and '"prefetchedItemData":' in part[1]:
            obj, _ = json.JSONDecoder().raw_decode(part[1].split('"prefetchedItemData":', 1)[1])
            if obj.get('id') == uid:
                found.append(obj)
    assert found, uid
    d = found[0]
    v = d['vaultItem']
    assert d['status'] == 'STATUS_SOLD'
    assert d['listingType'] == 'WEEKLY'
    assert d['states']['isClosed'] and d['auction']['status'] == 'CLOSED'
    assert d['bidCount'] > 0
    assert v['gradingService']['name'] == 'PSA' and v['cardGrade']['grade'] == 9
    assert d['title'].endswith('PSA 9 MINT')
    assert not re.search(r'PSA 9\s*\(', d['title'])
    cm = v['cardMetadata']
    for key, value in {'year':'1986','brand':'Fleer','set':'Fleer','cardNumber':'57','subject':'Michael Jordan'}.items():
        assert cm[key] == value
    assert len(d['collectSales']) == 1
    sale = d['collectSales'][0]
    sold = dt.datetime.fromisoformat(sale['soldDate'].replace('Z', '+00:00'))
    assert START <= sold < END
    date_displayed = re.search(r'SOLD:\s*([^\n]+)', body).group(1)
    date_initial = re.search(r'SOLD:\s*([^\n]+)', initial_body).group(1)
    assert dt.datetime.strptime(date_displayed, '%b %d, %Y').date() == sold.astimezone(TZ).date()
    amount = re.search(r'\n(\$[\d,]+)\n', body).group(1)
    cents = int(amount.replace('$','').replace(',','')) * 100
    assert cents == sale['soldFor']['amountInCents'] and sale['soldFor']['currency'] == 'USD'
    assert "W/ Buyer's Premium" in body
    assert v['gradeCert'] in body
    evidence_path = P / (uid + '.listing.json')
    evidence_path.write_text(json.dumps(d, indent=2) + '\n')
    rows.append({
        'source_citation_id': n,
        'source_platform': 'Fanatics Collect',
        'original_url': meta['original_url'], 'final_url': meta['final_url'],
        'canonical_url': 'https://www.fanaticscollect.com/weekly/' + uid + '/' + d['slug'],
        'listing_uuid': uid, 'listing_integer_id': d['integerId'],
        'lot_id_displayed': d['lotString'], 'auction_name': d['auction']['name'],
        'title': d['title'], 'card': cm,
        'grader': 'PSA', 'grade': 9, 'grade_qualifier': None,
        'unqualified_evidence_basis': 'First-party title PSA 9 MINT, grade metadata 9, no qualifier in title. Independent PSA certificate validation and slab-image inspection not completed.',
        'certification_number': v['gradeCert'], 'certification_lookup_url_shown': v['gradingServiceUrl'],
        'status_displayed': 'SOLD', 'status_embedded': d['status'],
        'auction_status_embedded': d['auction']['status'], 'listing_type_embedded': d['listingType'],
        'bid_count': d['bidCount'],
        'initial_sold_date_displayed': date_initial,
        'settled_sold_date_displayed': date_displayed,
        'browser_timezone': meta['browser_timezone'],
        'sale_timestamp_utc': sale['soldDate'], 'sale_timestamp_edt': sold.astimezone(TZ).isoformat(),
        'sale_date_basis': 'Own listing prefetchedItemData.collectSales[0].soldDate, not similarItemTransactions or scheduled auction time',
        'scheduled_auction_end_utc': d['auction']['endsAt'],
        'currency': 'USD', 'displayed_amount': amount, 'displayed_amount_cents': cents,
        'buyer_premium_included': True, 'amount_basis_label': "W/ Buyer's Premium",
        'hammer_amount': None, 'buyer_premium_rate': None, 'buyer_premium_amount': None,
        'fee_breakdown_status': 'unknown; currentBid is not used to infer hammer or fees',
        'within_requested_window': True,
        'initial_retrieved_at_utc': meta['retrieved_at_utc'],
        'retrieved_at_utc': meta.get('settled_retrieved_at_utc', meta['retrieved_at_utc']),
        'raw_body_path': raw_path, 'readable_body_path': body_path,
        'raw_body_kind': 'Unmodified rendered DOM document.documentElement.outerHTML, not original HTTP response bytes',
        'initial_raw_body_path': meta['raw_body_path'], 'initial_readable_body_path': meta['readable_body_path'],
        'listing_evidence_path': str(evidence_path),
        'raw_body_sha256': hashlib.sha256(raw.encode()).hexdigest(),
    })
assert len(rows) == len(set(r['listing_uuid'] for r in rows)) == 3
assert (END-START).days == 90
report = {
    'created_at_utc': dt.datetime.now(dt.timezone.utc).isoformat(),
    'editorial_status': 'PSA9 prioritized per explicit mid-task direction; research only, no price/population/script claims cleared pending parent review',
    'requested_cohort': 'Original 1986-87 Fleer Michael Jordan #57 PSA9 unqualified COMPLETED AUCTIONS',
    'first_party_naming': 'Fanatics calls original card 1986 Fleer Basketball, set Fleer, #57; not Fleer Sticker #8',
    'window': {'start_inclusive_edt': START.isoformat(), 'end_exclusive_edt': END.isoformat(),
               'start_inclusive_utc': START.astimezone(dt.timezone.utc).isoformat(),
               'end_exclusive_utc': END.astimezone(dt.timezone.utc).isoformat(), 'duration_days': 90},
    'verified_lot_count': len(rows), 'lots': rows,
    'excluded_records': [{'listing_uuid':'ac2bb9de-5184-4cf9-aef7-0cf3a9725990', 'reason':'User-identified accepted offer, not an auction comp; not used or independently revalidated'}],
    'coverage': 'Three first-party verified completed auctions, not an exhaustive census. No expansion beyond 90 days.',
    'trend_inference': None,
    'trend_warning': 'No trend, return, average, median, momentum or general market conclusion inferred from this sparse selected sample.',
    'date_warning': 'Initial server-rendered/search dates can show UTC next day. After hydration, browser America/Detroit displays EDT previous day. Exact own-lot UTC sale timestamps and calculated EDT are preserved. The user-supplied reported Aug24 is UTC Aug24 but EDT Aug23.',
    'banner_warning': 'A global current-auction banner can appear above historical lots. Eligibility uses the exact target lot SOLD status, own CLOSED state, own auction CLOSED status and own collectSales, never the global banner.',
    'limitations': ['Unqualified verified from first-party title and metadata only; not independent PSA lookup or slab image inspection.', 'Raw saved body is rendered HTML/DOM, not original HTTP response bytes. Original-resource extraction unavailable because resource was not cached.', 'No fee breakdown inferred. Total explicitly includes buyer premium.'],
    'retrieval_method': 'Normal public browser navigation; no login, challenge solving, access bypass, purchases, paid APIs or publishing',
    'attempted_urls': [r['original_url'] for r in rows],
    'psa8_historical_report_separate': str(P.parent / 'jordan_psa8_auction_report.json'),
}
(P / 'jordan_psa9_auction_report.json').write_text(json.dumps(report, indent=2) + '\n')
md = ['# PSA9 Jordan auction research — parent review required', '',
      'Window: August 3, 2026 00:00 EDT inclusive to November 1, 2026 00:00 EDT exclusive. No 180-day expansion.', '',
      '| Lot | Actual sale EDT | UTC | Displayed total USD, buyer premium included | Cert | Source |',
      '|---|---|---|---:|---|---|']
for r in rows:
    md.append(f"| {r['lot_id_displayed']} | {r['sale_timestamp_edt']} | {r['sale_timestamp_utc']} | {r['displayed_amount']} | {r['certification_number']} | [{r['source_citation_id']}] |")
md += ['', 'All three exact lots are sold Weekly auctions with bids and closed own-listing/auction states; titles and grade metadata show PSA9 without a qualifier.[1][2][3]', '',
       'The reported August 24 date is UTC; the first lot actually sold August 23 at 23:32:42 EDT. Initial server dates change after local-time hydration; both captures are retained.[1]', '',
       'Amounts are explicitly with buyer premium. Hammer, premium rate, and fee breakdown remain unknown.[1][2][3]', '',
       'Unqualified status rests on first-party lot title/metadata, not independent PSA cert or slab-image validation. Three selected results support no market trend. PSA8 research is separate and superseded for the pilot benchmark. No price, population, or script claim is editorially cleared.', '',
       'The JSON contains exact original URLs, listing UUID/integer IDs, dates, amount basis, certs, retrieval UTC timestamps, hashes, and evidence paths. Saved raw bodies are rendered DOM HTML rather than original HTTP response bytes.', '']
(P / 'PSA9_REVIEW.md').write_text('\n'.join(md))
print(json.dumps({'report_path': str(P/'jordan_psa9_auction_report.json'), 'verified_lot_count':len(rows), 'lots': [{k:r[k] for k in ['original_url','lot_id_displayed','sale_timestamp_utc','sale_timestamp_edt','displayed_amount','currency','certification_number','retrieved_at_utc']} for r in rows]}, indent=2))
