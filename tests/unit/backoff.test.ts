import { describe, it, expect } from "vitest";
import { computeBackoffDelayMs } from "../../src/modules/notification/retry/backoff";

describe("computeBackoffDelayMs", () => {
  it("grows exponentially and respects max", () => {
    const d0 = computeBackoffDelayMs({ attempt: 0, baseMs: 1000, maxMs: 60000, factor: 2 });
    const d3 = computeBackoffDelayMs({ attempt: 3, baseMs: 1000, maxMs: 60000, factor: 2 });
    expect(d0).toBeGreaterThanOrEqual(1000);
    expect(d0).toBeLessThanOrEqual(2000);
    expect(d3).toBeGreaterThanOrEqual(8000);
    expect(d3).toBeLessThanOrEqual(9000);
  });

  it("caps at max", () => {
    const d = computeBackoffDelayMs({ attempt: 10, baseMs: 1000, maxMs: 5000, factor: 2 });
    expect(d).toBeLessThanOrEqual(5000);
  });
});
