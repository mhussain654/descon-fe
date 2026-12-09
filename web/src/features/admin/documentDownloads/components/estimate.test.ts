import { describe, expect, it } from "vitest";
import { preparationSeconds } from "./estimate";

const MB = 1024 * 1024;
const RATES = { secondsPerFile: 0.5, bytesPerSecond: 2 * MB };

describe("preparationSeconds", () => {
  it("adds half a second per file to the size at 2 MB a second", () => {
    // A typical candidate: 10 files of 2 MB.
    expect(preparationSeconds({ fileCount: 10, byteSize: 20 * MB }, RATES)).toBe(15);
    expect(preparationSeconds({ fileCount: 1000, byteSize: 2000 * MB }, RATES)).toBe(1500);
  });

  it("never promises less than a few seconds", () => {
    expect(preparationSeconds({ fileCount: 1, byteSize: 1024 }, RATES)).toBe(5);
    expect(preparationSeconds({ fileCount: 0, byteSize: 0 }, RATES)).toBe(5);
  });
});
