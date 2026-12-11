import { describe, it, expect } from "vitest";
import { CHANNEL_TO_QUEUE, CHANNEL_TO_RETRY_QUEUE, CHANNEL_TO_DLQ, QUEUES } from "../../src/shared/constants/queues";

describe("queue mapping", () => {
  it("maps channels to dedicated queues", () => {
    expect(CHANNEL_TO_QUEUE.EMAIL).toBe(QUEUES.EMAIL);
    expect(CHANNEL_TO_QUEUE.SMS).toBe(QUEUES.SMS);
    expect(CHANNEL_TO_QUEUE.WEBHOOK).toBe(QUEUES.WEBHOOK);
  });

  it("has separate retry and dlq queues per channel", () => {
    expect(CHANNEL_TO_RETRY_QUEUE.EMAIL).not.toBe(CHANNEL_TO_QUEUE.EMAIL);
    expect(CHANNEL_TO_DLQ.EMAIL).not.toBe(CHANNEL_TO_QUEUE.EMAIL);
    expect(CHANNEL_TO_DLQ.SMS).toBe(QUEUES.SMS_DLQ);
  });
});
