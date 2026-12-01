from pathlib import Path
import json, datetime, hashlib, subprocess
P=Path(__file__).parent
S=Path('/home/jimmy/.hermes/profiles/producer-001/skills/research/grounded-citations/scripts/sources.py')
ledger=P/'citation_ledger.json'
def ledger_run(*args):
 return subprocess.run(['python',str(S),'--ledger',str(ledger),*args],capture_output=True,text=True)
# Retain search responses unchanged; offsets below refer to decoded descriptions.
def evidence(file,url,needle):
 d=json.loads((P/file).read_text())
 matches=[(i,x) for i,x in enumerate(d['result']['data']['web']) if x['url']==url]
 i,x=matches[0]; start=x['description'].index(needle)
 return {'source_url':url,'raw_capture':str(P/file),'retrieved_at':d['retrieved_at'],'capture_type':'primary_source_search_snippet_NOT_full_page','json_pointer':f'/result/data/web/{i}/description','offset_units':'zero-based Unicode code points in decoded JSON description; end exclusive','start':start,'end':start+len(needle),'exact_excerpt':needle,'page_publication_or_revision_date':None,'search_index_crawl_time':None}
topps='https://ripped.topps.com/best-topps-series-1-rookie-cards/'
check='https://www.topps.com/media/pdf/MLB2501-2025ToppsSeries1BBChecklist.pdf'
psa='https://www.psacard.com/gradingstandards'
primer='https://www.psacard.com/info/get-started'
a=evidence('search_13.json',topps,'2025 Topps Series 1 Baseball #181 James Wood RC')
b=evidence('search_2.json',check,'James Wood Washington Nationals® Rookie')
c=evidence('search_3.json',psa,'GEM-MT PSA 10')
# Full grade passage is retained in raw capture, not quoted in the report.
d=json.loads((P/'search_12.json').read_text()); x=d['result']['data']['web'][0]; desc=x['description']; st=desc.index('### PSA 10 vs 9 vs 8'); en=desc.index('### PSA 7 vs 6 vs 5 vs 4')
dref={'source_url':primer,'raw_capture':str(P/'search_12.json'),'retrieved_at':d['retrieved_at'],'capture_type':'primary_source_search_snippet_NOT_full_page','json_pointer':'/result/data/web/0/description','offset_units':'zero-based Unicode code points in decoded JSON description; end exclusive','start':st,'end':en,'exact_excerpt':None,'search_index_crawl_time':None,'page_publication_or_revision_date':None}
# Save source ledger with URLs registered mechanically from retrieval records.
logs=[]
for u in [topps,check,psa,primer]:
 r=ledger_run('add',u);logs.append({'url':u,'returncode':r.returncode,'stdout':r.stdout,'stderr':r.stderr})
(P/'ledger_registration.json').write_text(json.dumps(logs,indent=2))
report={
 'generated_at':datetime.datetime.now().astimezone().isoformat(),
 'overall_status':'PARTIAL: issuer snippets support #181 and RC; requested issuer checklist/card-image verification and live full PSA rubric blocked',
 'identity':{
  'supported_at_snippet_level':{'player':'James Wood','year':2025,'issuer':'Topps','series':'Series 1 Baseball','card_number':'181','designation':'RC','evidence':a},
  'checklist_supported_at_snippet_level':{'section':'BASE SET','player':'James Wood','team':'Washington Nationals','designation':'Rookie','evidence':b,'number_present_in_retrieved_checklist_snippet':False},
  'strict_issuer_checklist_or_card_image_gate_passed':False,
  'final_verified_base_card_number':None,
  'physical_RC_logo_visually_verified':False,
  'base_vs_variation_image_verified':False,
  'gaps':['Official Topps editorial snippet explicitly identifies #181 RC, but is not an inspected checklist or card image.','Issuer checklist snippet lists James Wood as Rookie in BASE SET; its captured text does not connect a number to that row.','Checklist PDF request returned HTTP 403 HTML, not a PDF. No card front/back was captured or inspected.','No secondary source was substituted for issuer identity confirmation.'],
  'pilot_gate':'Keep Wood conditional. If mentioning #181, say issuer search snippet only, not checklist/image verified; otherwise withhold the number pending issuer checklist or card front/back.'},
 'psa':{
  'live_full_standards_verified':False,
  'current_revision_verified':False,
  'standards_evidence':c,
  'usable_provisional_lesson':{
   'status':'Official PSA introductory guidance retrieved only as indexed search snippets; NOT a current full formal rubric.',
   'supported_checks':['Centering','Surface and edges','Folds or creases','Staining or damage'],
   'grade_comparison_paraphrase':{'10':'Near-perfect presentation, clean surface and crisp corners.','9':'Almost flawless; a small print issue or slight misalignment may remain.','8':'Can initially resemble a 9; modest corner fraying, a print issue or slight misalignment may appear.'},
   'evidence_8_to_10':dref,
   'scale':'PSA introductory page identifies a 10-point scale.',
   'lesson_caveat':'Inspect multiple condition features; do not assign an actual card grade or imply that one defect mechanically determines its grade.'},
  'blocked_or_withheld':['Exact formal descriptions for grades 1 through 9 and half-grades were not fully captured from the live standards page.','No centering tolerance is recommended for pilot narration: the raw standards snippet contains numbers, but live revision and full context remain unverified.','Do not use old PSA glossary centering values as the current grading rubric.','Do not treat pack, ticket, autograph, pin or coin grading standards as trading-card standards.','No revision history, date of a standards change, or guaranteed grade was inferred.']},
 'access_issues':['Direct HTTP requests returned 403 for Topps pages, Topps PDF and PSA standards.','Normal browser navigation showed Topps 403 and PSA Cloudflare verification. No challenge was bypassed.','web_extract failed because configured backend is search-only.','Search tool used its Exa fallback; all claim-bearing results selected are official Topps or PSA URLs. Snippets can be stale; retrieval time is not page crawl time.'],
 'source_evidence':[a,b,c,dref],
 'raw_capture_policy':'Internal raw responses retained verbatim. Exact excerpts in this report: at most 25 words per source. Failed HTML captures are not evidence of page contents.',
 'timestamp_policy':'Timestamps include machine-local UTC offset. HTTP fetch manifest records request initiation; search responses record immediately after tool return. Browser additional manifest records after capture. Initial PSA browser capture has no exact persisted capture timestamp; do not infer one from later Topps manifest.',
 'artifacts':[]}
for f in sorted(P.iterdir()):
 if f.is_file() and f.name not in ['report.json','verification.json']:
  raw=f.read_bytes();report['artifacts'].append({'path':str(f),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
(P/'report.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
checks=[]
for e in report['source_evidence']:
 obj=json.loads(Path(e['raw_capture']).read_text())
 for token in e['json_pointer'].split('/')[1:]:obj=obj[int(token)] if isinstance(obj,list) else obj[token]
 extracted=obj[e['start']:e['end']]
 checks.append({'url':e['source_url'],'offset_valid':bool(extracted),'excerpt_matches':e['exact_excerpt'] is None or extracted==e['exact_excerpt']})
assert all(x['offset_valid'] and x['excerpt_matches'] for x in checks)
assert all(Path(x['path']).is_file() for x in report['artifacts'])
assert not report['identity']['strict_issuer_checklist_or_card_image_gate_passed']
assert all(x['returncode']==0 for x in logs), logs
(P/'verification.json').write_text(json.dumps({'verified_at':datetime.datetime.now().astimezone().isoformat(),'checks':checks,'artifact_count':len(report['artifacts']),'all_artifacts_exist':True,'json_valid':True,'scope':'File integrity, excerpt offsets and honest evidence gating only; NOT live-source factual verification.'},indent=2))
print(json.dumps({'report':str(P/'report.json'),'verification':str(P/'verification.json'),'artifact_count':len(report['artifacts']),'checks':checks},indent=2))
