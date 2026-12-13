import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { getProfile, saveResume } from "@/lib/profile/repo";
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
  const form = await request.formData();
  const file = form.get("resume");

  if (!(file instanceof File)) return back(request, "Choose a file first.");

  const data = new Uint8Array(await file.arrayBuffer());
  const check = checkResumeFile(data);
  if (!check.ok) return back(request, check.error);

  const [db, store] = await Promise.all([getDb(), getFileStore()]);
  const previous = await getProfile(db);
  const resumeKey = `resumes/${crypto.randomUUID()}.${check.kind}`;

  await store.put(resumeKey, data, check.contentType);
  await saveResume(db, { resumeKey, resumeFilename: file.name.slice(0, 200) });

  if (previous?.resumeKey) await store.delete(previous.resumeKey);

  return NextResponse.redirect(new URL("/resume?uploaded=1", request.url), 303);
}

/** Streams the stored resume back, so the owner can check what the app holds. */
export async function GET() {
  const [db, store] = await Promise.all([getDb(), getFileStore()]);
  const current = await getProfile(db);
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
