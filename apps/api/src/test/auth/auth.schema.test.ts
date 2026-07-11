import { describe, test, expect } from 'bun:test';
import { RequestRegisterSchema, RequestLoginSchema, RequestRefreshSchema } from '../../modules/auth/auth.schema.js';

const VALID_REGISTER = {
  email: 'user@example.com',
  password: 'Password1!',
  first_name: 'John',
};

describe('RequestRegisterSchema', () => {
  test('accepts valid input', () => {
    expect(RequestRegisterSchema.safeParse(VALID_REGISTER).success).toBe(true);
  });

  test('accepts with optional last_name', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, last_name: 'Doe' }).success).toBe(true);
  });

  test('rejects invalid email', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, email: 'not-an-email' }).success).toBe(false);
  });

  test('rejects email over 100 chars', () => {
    const long = 'a'.repeat(92) + '@test.com';
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, email: long }).success).toBe(false);
  });

  test('rejects password under 8 chars', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, password: 'P1!' }).success).toBe(false);
  });

  test('rejects password over 128 chars', () => {
    const long = 'Password1!' + 'a'.repeat(119);
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, password: long }).success).toBe(false);
  });

  test('rejects password without uppercase', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, password: 'password1!' }).success).toBe(false);
  });

  test('rejects password without lowercase', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, password: 'PASSWORD1!' }).success).toBe(false);
  });

  test('rejects password without number', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, password: 'Password!' }).success).toBe(false);
  });

  test('rejects password without special char', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, password: 'Password1' }).success).toBe(false);
  });

  test('rejects empty first_name', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, first_name: '' }).success).toBe(false);
  });

  test('rejects first_name over 100 chars', () => {
    expect(RequestRegisterSchema.safeParse({ ...VALID_REGISTER, first_name: 'a'.repeat(101) }).success).toBe(false);
  });
});

describe('RequestLoginSchema', () => {
  test('accepts valid credentials', () => {
    expect(RequestLoginSchema.safeParse({ email: 'user@example.com', password: 'any' }).success).toBe(true);
  });

  test('accepts weak password (min=1 — wrong-creds must not shadow 422)', () => {
    expect(RequestLoginSchema.safeParse({ email: 'user@example.com', password: 'a' }).success).toBe(true);
  });

  test('rejects empty password', () => {
    expect(RequestLoginSchema.safeParse({ email: 'user@example.com', password: '' }).success).toBe(false);
  });

  test('rejects invalid email', () => {
    expect(RequestLoginSchema.safeParse({ email: 'bad', password: 'any' }).success).toBe(false);
  });
});

describe('RequestRefreshSchema', () => {
  test('accepts empty object (cookie-based)', () => {
    expect(RequestRefreshSchema.safeParse({}).success).toBe(true);
  });

  test('accepts with refreshToken in body', () => {
    expect(RequestRefreshSchema.safeParse({ refreshToken: 'v3.local.xxx' }).success).toBe(true);
  });

  test('rejects empty string refreshToken', () => {
    expect(RequestRefreshSchema.safeParse({ refreshToken: '' }).success).toBe(false);
  });
});
