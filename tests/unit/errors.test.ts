import { describe, it, expect } from "vitest";
import { isTransientError, PermanentProviderError, TransientProviderError } from "../../src/shared/errors/app-errors";

describe("error classification", () => {
  it("treats TransientProviderError as transient", () => {
    expect(isTransientError(new TransientProviderError("x", "smtp"))).toBe(true);
  });
  it("treats PermanentProviderError as non-transient", () => {
    expect(isTransientError(new PermanentProviderError("x", "smtp"))).toBe(false);
  });
  it("treats network errors as transient", () => {
    expect(isTransientError(new Error("ECONNRESET"))).toBe(true);
  });
});
