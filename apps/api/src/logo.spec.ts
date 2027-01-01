import { detectLogoMime } from "./logo";

describe("logo mime", () => {
  it("accepts png, jpeg and webp magic bytes", () => {
    expect(detectLogoMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectLogoMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectLogoMime(Buffer.from("RIFF....WEBP"))).toBe("image/webp");
  });

  it("rejects svg and empty payloads", () => {
    expect(detectLogoMime(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(detectLogoMime(Buffer.alloc(0))).toBeNull();
  });
});
