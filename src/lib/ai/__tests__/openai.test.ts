import { firstJsonObject } from "../openai";

describe("reading the model's JSON", () => {
  it("reads one object as it is", () => {
    expect(firstJsonObject('{"a":1}')).toEqual({ a: 1 });
  });

  it("takes the first of two objects sent back to back", () => {
    const twice = '{"action":"update_search","reply":""}{"action":"find_jobs","reply":""}';
    expect(firstJsonObject(twice)).toEqual({ action: "update_search", reply: "" });
  });

  it("is not fooled by braces and escaped quotes inside strings", () => {
    const text = '{"reply":"use {braces} and \\"quotes\\" }"}\n{"x":2}';
    expect(firstJsonObject(text)).toEqual({ reply: 'use {braces} and "quotes" }' });
  });

  it("still fails on text with no object", () => {
    expect(() => firstJsonObject("no json here")).toThrow();
  });
});
