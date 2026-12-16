import { BadRequestException } from '@nestjs/common';

import { describe, expect, it } from 'vitest';

import { z } from 'zod';

import { ZodValidationPipe } from './zod-validation.pipe.js';

describe('ZodValidationPipe', () => {
  it('returns validated data', () => {
    const pipe = new ZodValidationPipe(
      z.strictObject({
        name: z.string().min(1),
      }),
    );

    expect(
      pipe.transform({
        name: 'Example',
      }),
    ).toEqual({
      name: 'Example',
    });
  });

  it('returns structured HTTP 400 without input values', () => {
    const pipe = new ZodValidationPipe(
      z.strictObject({
        leaseToken: z.string().length(64),
      }),
    );

    const secret = 'sensitive-invalid-token';

    try {
      pipe.transform({
        leaseToken: secret,
      });

      throw new Error('Expected validation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);

      if (!(error instanceof BadRequestException)) {
        throw error;
      }

      expect(error.getStatus()).toBe(400);

      const response = error.getResponse();

      expect(response).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',

        issues: [
          {
            path: 'leaseToken',
            code: 'too_small',
          },
        ],

        issueCount: 1,
      });

      expect(JSON.stringify(response)).not.toContain(secret);
    }
  });

  it('limits the number of returned validation issues', () => {
    const pipe = new ZodValidationPipe(z.array(z.string()));

    try {
      pipe.transform(Array.from({ length: 30 }, () => 123));

      throw new Error('Expected validation to fail');
    } catch (error) {
      if (!(error instanceof BadRequestException)) {
        throw error;
      }

      expect(error.getResponse()).toMatchObject({
        issueCount: 30,

        issues: expect.any(Array),
      });

      const response = error.getResponse();

      expect(response).toHaveProperty('issues.length', 20);
    }
  });
});
