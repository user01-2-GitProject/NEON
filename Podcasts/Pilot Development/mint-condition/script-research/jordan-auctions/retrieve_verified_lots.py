"""Archive public first-party lot pages; no account/API usage."""
import datetime
import hashlib
import json
import pathlib
import urllib.request
import urllib.error
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parent
class BodyText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.skip += 1
    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.skip = max(0, self.skip - 1)
    def handle_data(self, data):
        if not self.skip and data.strip():
            self.parts.append(data.strip())

urls = [
    'https://www.fanaticscollect.com/weekly/c8e2038e-cb45-11f1-9234-0affc8ad4933',
    'https://www.fanaticscollect.com/weekly/9a24f27c-b14b-11f1-a38d-0ad40a69ff9d',
    'https://www.fanaticscollect.com/weekly/dc52e8e0-91f0-11f1-bd27-0a58a9feac02/1986-fleer-basketball-michael-jordan-rookie-57-psa-8-nm-mt',
]
retrievals = []
for url in urls:
    uuid = url.split('/')[4]
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    try:
        response = urllib.request.urlopen(url, timeout=60)
        raw = response.read()
        status = response.status
        final_url = response.url
        error = None
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        status = exc.code
        final_url = exc.url
        error = str(exc)
    except Exception as exc:
        retrievals.append(dict(original_url=url, retrieval_started_at_utc=started, error=str(exc)))
        continue
    retrieved = datetime.datetime.now(datetime.timezone.utc).isoformat()
    raw_path = ROOT / (uuid + '.raw.html')
    raw_path.write_bytes(raw)
    parser = BodyText()
    parser.feed(raw.decode('utf-8', errors='replace'))
    text = '\n'.join(parser.parts)
    body_path = ROOT / (uuid + '.body.txt')
    body_path.write_text(text)
    result = dict(original_url=url, final_url=final_url, http_status=status,
                  retrieval_started_at_utc=started, retrieved_at_utc=retrieved,
                  raw_body_path=str(raw_path), readable_body_path=str(body_path),
                  raw_body_sha256=hashlib.sha256(raw).hexdigest(), error=error)
    retrievals.append(result)
    print(json.dumps(result))
    print(text[:22000])
(ROOT / 'retrievals.json').write_text(json.dumps(retrievals, indent=2) + '\n')
