import { describe, it, expect } from "vitest";
import { validateDomainEvent, validateNotificationJob } from "../../src/modules/notification/validators/event.validator";

describe("validateDomainEvent", () => {
  it("accepts a valid event", () => {
    const event = validateDomainEvent({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventType: "resource.published",
      occurredAt: new Date().toISOString(),
      source: "backend-system",
      version: 1,
      actorId: "user-1",
      data: { resourceId: "r1" },
    });
    expect(event.eventType).toBe("resource.published");
    expect(event.data.resourceId).toBe("r1");
  });

  it("rejects invalid event", () => {
    expect(() => validateDomainEvent({ foo: "bar" })).toThrow();
  });
});

describe("validateNotificationJob", () => {
  it("accepts a valid job", () => {
    const job = validateNotificationJob({
      notificationId: "11111111-1111-4111-8111-111111111111",
      eventId: "22222222-2222-4222-8222-222222222222",
      idempotencyKey: "e:u:EMAIL:resource.published",
      userId: "u1",
      channel: "EMAIL",
      notificationType: "resource.published",
      payload: { email: "a@b.com" },
      attempt: 0,
      maxRetries: 5,
      requestedAt: new Date().toISOString(),
    });
    expect(job.channel).toBe("EMAIL");
  });

  it("rejects bad channel", () => {
    expect(() =>
      validateNotificationJob({
        notificationId: "11111111-1111-4111-8111-111111111111",
        eventId: "22222222-2222-4222-8222-222222222222",
        idempotencyKey: "x",
        userId: "u1",
        channel: "PUSH",
        notificationType: "x",
        payload: {},
        attempt: 0,
        maxRetries: 5,
        requestedAt: new Date().toISOString(),
      }),
    ).toThrow();
  });
});
