import { BadRequestException, type PipeTransform } from '@nestjs/common';

import type { z } from 'zod';

/** Validate incoming data and expose only issue codes and paths to callers. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  /**
   * Return parsed data or throw HTTP 400 with at most 20 issues and the full issue
   * count.
   */
  transform(value: unknown): T {
    const result = this.schema.safeParse(value);

    if (result.success) {
      return result.data;
    }

    const issues = result.error.issues.slice(0, 20).map((issue) => ({
      path: issue.path.map(String).join('.'),
      code: issue.code,
    }));

    throw new BadRequestException({
      code: 'VALIDATION_FAILED',

      message: 'Request validation failed',

      issues,

      issueCount: result.error.issues.length,
    });
  }
}
