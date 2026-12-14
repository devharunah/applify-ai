/** @jest-environment node */
import { sendEmail } from "../send";

const email = { to: "jordan.avery@example.com", subject: "Hello", text: "Body" };
const saved = { ...process.env };

afterEach(() => {
  process.env = { ...saved };
});

describe("sendEmail", () => {
  it("posts to Resend with the key and the default shared sender", async () => {
    process.env["RESEND_API_KEY"] = "test-key-not-real";
    Reflect.deleteProperty(process.env, "EMAIL_FROM");
    const fetcher = jest.fn(async () => new Response("{}", { status: 200 }));

    await sendEmail(email, fetcher as unknown as typeof fetch);

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["authorization"]).toBe(
      "Bearer test-key-not-real",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      from: "Applify AI <onboarding@resend.dev>",
      to: ["jordan.avery@example.com"],
      subject: "Hello",
      text: "Body",
    });
  });

  it("says why when Resend refuses", async () => {
    process.env["RESEND_API_KEY"] = "test-key-not-real";
    const fetcher = jest.fn(
      async () =>
        new Response("You can only send testing emails to your own email address", { status: 403 }),
    );
    await expect(sendEmail(email, fetcher as unknown as typeof fetch)).rejects.toThrow(
      /403.*own email address/,
    );
  });

  it("sends nothing without a key, and fails loudly in production", async () => {
    Reflect.deleteProperty(process.env, "RESEND_API_KEY");
    const fetcher = jest.fn();
    const info = jest.spyOn(console, "info").mockImplementation(() => {});

    await sendEmail(email, fetcher as unknown as typeof fetch);
    expect(fetcher).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalled();

    (process.env as Record<string, string>)["NODE_ENV"] = "production";
    await expect(sendEmail(email, fetcher as unknown as typeof fetch)).rejects.toThrow(
      /RESEND_API_KEY/,
    );
    info.mockRestore();
  });
});
