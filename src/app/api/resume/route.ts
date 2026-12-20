import { NextResponse } from "next/server";

import { getAi } from "@/lib/ai";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { clearScores } from "@/lib/match/run-scoring";
import { getProfile, saveResume } from "@/lib/profile/repo";
import { extractResumeText } from "@/lib/resume/extract";
import { type ParsedResume, parseResume } from "@/lib/resume/parse";
import { type Refinement, refineProfile } from "@/lib/resume/refine";
import { checkResumeFile } from "@/lib/resume/validate";
import { getFileStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

function back(request: Request, error: string) {
  const url = new URL("/resume", request.url);
  url.searchParams.set("error", error);
  return NextResponse.redirect(url, 303);
}

/** Receives the upload form. Stores the file, then sends the browser back to the resume page. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const form = await request.formData();
  const file = form.get("resume");

  if (!(file instanceof File)) return back(request, "Choose a file first.");

  const data = new Uint8Array(await file.arrayBuffer());
  const check = checkResumeFile(data);
  if (!check.ok) return back(request, check.error);

  const [db, store] = await Promise.all([getDb(), getFileStore()]);
  const previous = await getProfile(db, viewer.id);
  const resumeKey = `resumes/${viewer.id}/${crypto.randomUUID()}.${check.kind}`;

  // Read the resume before storing anything, so a file we cannot read changes nothing.
  let parsed: ParsedResume;
  let refined: { profile: ParsedResume["profile"]; refinement: Refinement } | null = null;
  try {
    const text = await extractResumeText(data, check.kind);
    if (text.length < 30) {
      return back(request, "No text found in that file. If it is a scan, upload a text-based PDF.");
    }
    const ai = await getAi();
    parsed = await parseResume(text, ai);
    // The tidy-up only follows a full AI reading; it never blocks the upload.
    if (parsed.method === "ai") refined = await refineProfile(parsed.profile, text, ai);
  } catch (error) {
    console.error("Resume parsing failed", error);
    return back(request, "That file could not be read. Try saving it again as a PDF.");
  }

  await store.put(resumeKey, data, check.contentType);
  await saveResume(
    db,
    {
      resumeKey,
      resumeFilename: file.name.slice(0, 200),
      data: refined?.profile ?? parsed.profile,
      parseMethod: parsed.method,
      ...(refined ? { rawData: parsed.profile, refinement: refined.refinement } : {}),
    },
    viewer.id,
  );

  await clearScores(db, viewer.id);

  if (previous?.resumeKey) await store.delete(previous.resumeKey);

  return NextResponse.redirect(new URL("/profile?uploaded=1", request.url), 303);
}

/** Streams the stored resume back, so the owner can check what the app holds. */
export async function GET(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const [db, store] = await Promise.all([getDb(), getFileStore()]);
  const current = await getProfile(db, viewer.id);
  const file = current?.resumeKey ? await store.get(current.resumeKey) : null;

  if (!file) return NextResponse.json({ error: "No resume uploaded yet." }, { status: 404 });

  return new NextResponse(file.data as BodyInit, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
    },
  });
}
