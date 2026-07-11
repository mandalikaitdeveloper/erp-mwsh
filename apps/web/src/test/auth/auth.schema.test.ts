import { describe, expect, it } from "vitest";
import { RequestLoginSchema, RequestRefreshSchema, RequestRegisterSchema } from "@/features/auth/auth.schema";

describe("RequestLoginSchema", () => {
  it("accepts a valid email + password", () => {
    const r = RequestLoginSchema.safeParse({ email: "a@b.com", password: "x" });
    expect(r.success).toBe(true);
  });

  it("rejects an invalid email", () => {
    const r = RequestLoginSchema.safeParse({ email: "not-an-email", password: "x" });
    expect(r.success).toBe(false);
  });

  it("rejects an empty password (min 1)", () => {
    const r = RequestLoginSchema.safeParse({ email: "a@b.com", password: "" });
    expect(r.success).toBe(false);
  });
});

describe("RequestRegisterSchema", () => {
  it("accepts first_name without last_name (last_name optional)", () => {
    const r = RequestRegisterSchema.safeParse({
      email: "a@b.com",
      password: "password123",
      first_name: "Mika",
    });
    expect(r.success).toBe(true);
  });

  it("requires first_name (breaking change: no `name` field)", () => {
    const r = RequestRegisterSchema.safeParse({ email: "a@b.com", password: "password123" });
    expect(r.success).toBe(false);
  });

  it("rejects a password shorter than 8 chars", () => {
    const r = RequestRegisterSchema.safeParse({
      email: "a@b.com",
      password: "short",
      first_name: "Mika",
    });
    expect(r.success).toBe(false);
  });
});

describe("RequestRefreshSchema", () => {
  it("accepts an empty object (refreshToken optional → cookie fallback)", () => {
    expect(RequestRefreshSchema.safeParse({}).success).toBe(true);
  });

  it("rejects an empty-string refreshToken (min 1 when present)", () => {
    expect(RequestRefreshSchema.safeParse({ refreshToken: "" }).success).toBe(false);
  });
});
