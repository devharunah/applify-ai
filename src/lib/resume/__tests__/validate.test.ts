import { MAX_RESUME_BYTES, checkResumeFile } from "../validate";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("checkResumeFile", () => {
  it("accepts a PDF", () => {
    expect(checkResumeFile(bytes("%PDF-1.4 rest"))).toMatchObject({ ok: true, kind: "pdf" });
  });

  it("accepts a Word document", () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
    expect(checkResumeFile(zip)).toMatchObject({ ok: true, kind: "docx" });
  });

  it("rejects other files whatever they are called", () => {
    expect(checkResumeFile(bytes("<html>hello</html>"))).toMatchObject({ ok: false });
    expect(checkResumeFile(bytes("MZ executable"))).toMatchObject({ ok: false });
  });

  it("rejects empty and oversized files", () => {
    expect(checkResumeFile(new Uint8Array())).toEqual({ ok: false, error: "That file is empty." });

    const big = new Uint8Array(MAX_RESUME_BYTES + 1);
    big.set(bytes("%PDF-"));
    expect(checkResumeFile(big)).toEqual({ ok: false, error: "Files can be up to 5 MB." });
  });
});
