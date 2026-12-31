import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { enqueueJob } from "@/lib/jobs";
import { PIECE_MAX_BYTES, handedIn, heldBy, keepSample, machineFor, pieceAudio, startSaving } from "@/lib/machine-jobs";
import { readBody } from "@/lib/read-body";
import { carryOn } from "@/lib/run-job";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const no = (status: number, error: string) => NextResponse.json({ error }, { status });

// POST the mp3 of one piece, with the machine's own key and the claim it was
// given with the piece (X-Claim). Only the machine that holds the piece can hand
// it in, once, and only audio that fits its words is kept.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const machine = await machineFor(sql, req.headers.get("authorization"));
  if (!machine) return no(401, "This machine's key isn't right, or it is switched off.");
  const { id } = await params;
  const claim = req.headers.get("x-claim") ?? "";
  const gone = () => no(409, "This piece isn't yours any more. Ask for the next one.");
  const held = await heldBy(sql, machine, id, claim);
  if (!held) return gone();
  const sent = await readBody(req, PIECE_MAX_BYTES);
  if (!sent) return no(413, "That audio is too big for one piece.");
  const piece = pieceAudio(sent, held.text);
  if (!piece) return no(422, "That isn't a 44.1 kHz mono 128 kbit/s mp3 of this piece.");
  const mine = await startSaving(sql, machine, id, claim);
  if (!mine) return gone();
  try {
    if (mine.recording.startsWith("sample-")) {
      return (await keepSample(sql, machine, id, mine.recording, piece.audio)) ? new NextResponse(null, { status: 204 }) : gone();
    }
    await getStorage().putPiece(mine.recording, `${mine.piece}_${piece.ms}_pocket_${machine.id}`, piece.audio);
    const done = await handedIn(sql, machine, id);
    if (!done) return gone();
    const { resume } = done;
    if (resume) await enqueueJob(resume, () => carryOn(resume));
  } catch (err) {
    return no(500, sanitizeError(err, "machine piece"));
  }
  return new NextResponse(null, { status: 204 });
}
