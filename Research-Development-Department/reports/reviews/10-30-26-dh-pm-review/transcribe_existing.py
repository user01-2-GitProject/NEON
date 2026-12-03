from pathlib import Path
import datetime
import json
import os
import time
from faster_whisper import WhisperModel

ROOT = Path('/home/jimmy/NeedlesslyEngineeredOnlineNetwork/pm-2026-10-30-review')
CACHE = '/home/jimmy/.hermes/profiles/producer-001/cache/scratch/pm-asr-20261030-models'
model = WhisperModel('base.en', device='cpu', compute_type='int8', cpu_threads=min(6, os.cpu_count() or 1), download_root=CACHE)
for edition in ['pm', 'am']:
    started = time.time()
    source = ROOT / f'existing-{edition}-reference.mp3'
    import subprocess
    import numpy as np
    decoded = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(source), '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True)
    audio = np.frombuffer(decoded.stdout, dtype=np.int16).astype(np.float32) / 32768.0
    iterator, info = model.transcribe(audio, language='en', beam_size=3, vad_filter=True, condition_on_previous_text=False)
    rows = []
    with (ROOT / f'{edition}-asr-segments.jsonl').open('w') as out:
        for segment in iterator:
            row = {'start': segment.start, 'end': segment.end, 'text': segment.text, 'avg_logprob': segment.avg_logprob, 'no_speech_prob': segment.no_speech_prob}
            rows.append(row)
            out.write(json.dumps(row) + '\n')
            out.flush()
    result = {'status': 'MACHINE TRANSCRIPT, NOT APPROVED SOURCE SCRIPT', 'source_audio': str(source), 'model': 'base.en', 'tool': 'faster-whisper', 'generated_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'elapsed_seconds': time.time()-started, 'audio_duration_reported': info.duration, 'speaker_diarization': False, 'segments': rows}
    (ROOT / f'{edition}-machine-transcript.json').write_text(json.dumps(result, indent=2) + '\n')
    lines = [f'# {edition.upper()} existing audio — machine transcript', '', '**NOT an approved script. ASR may mishear names, digits and words. Speaker identity is not diarized. Timecodes are automatic, not producer cues.**', '']
    for row in rows:
        lines.append(f"[{row['start']:.2f}–{row['end']:.2f}] {row['text'].strip()}")
    (ROOT / f'{edition}-machine-transcript.md').write_text('\n\n'.join(lines) + '\n')
    print(json.dumps({'edition':edition,'segments':len(rows),'elapsed_seconds':result['elapsed_seconds'],'path':str(ROOT/f'{edition}-machine-transcript.md')}), flush=True)
