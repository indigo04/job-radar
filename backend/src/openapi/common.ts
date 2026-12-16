import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiParam,
  ApiResponse,
  ApiSecurity,
  type SchemaObject,
} from '@nestjs/swagger';
import { z } from 'zod';

/** Preserve the actual Zod input contract, including strict objects and enum values. */
export function schema(
  value: z.ZodType,
  io: 'input' | 'output' = 'input',
): SchemaObject {
  return z.toJSONSchema(value, {
    target: 'openapi-3.0',
    io,
    override: ({ jsonSchema }) => {
      // In OpenAPI 3.0 nullable extends the type, but enum still filters null.
      if (jsonSchema.nullable && Array.isArray(jsonSchema.enum)) {
        jsonSchema.enum = [...jsonSchema.enum, null];
      }
    },
  }) as SchemaObject;
}

/** Reference named components instead of repeating large bodies in every endpoint. */
export function ref(name: string) {
  return { $ref: '#/components/schemas/' + name };
}

/** Describe a successful JSON read or mutation. */
export function ok(model: string, description: string) {
  return ApiResponse({ status: 200, description, schema: ref(model) });
}

/** All API bodies share the Express JSON limit. */
export function body(model: string, description: string) {
  return applyDecorators(
    ApiBody({ required: true, schema: ref(model), description }),
    failure(413, 'The JSON body exceeds 5 MiB.'),
  );
}

/** Standard Nest errors and the internal API's structured errors have different envelopes. */
export function failure(
  status: number,
  description: string,
  model = 'HttpError',
) {
  return ApiResponse({ status, description, schema: ref(model) });
}

/** Document the shared path parameter with the appropriate resource name. */
export function identifier(resource: string) {
  return ApiParam({
    name: 'id',
    required: true,
    description: resource + ' UUID',
    schema: schema(z.uuid()),
  });
}

export const errorSchemas = {
  HttpError: schema(
    z.object({
      statusCode: z.int(),
      message: z.union([z.string(), z.array(z.string())]),
      error: z.string().optional(),
    }),
  ),
  LeaseError: schema(z.strictObject({ code: z.string(), message: z.string() })),
  ValidationError: schema(
    z.strictObject({
      code: z.literal('VALIDATION_FAILED'),
      message: z.string(),
      issueCount: z.int().positive(),
      issues: z
        .array(z.strictObject({ path: z.string(), code: z.string() }))
        .max(20),
    }),
  ),
};

/** TLS and loopback use different cookie names. Either one can identify the owner. */
export const ownerSession = applyDecorators(
  ApiSecurity('OwnerSession'),
  ApiSecurity('SecureOwnerSession'),
  failure(401, 'Missing, invalid or expired owner session.'),
  failure(503, 'Google sign-in is unavailable.'),
);
