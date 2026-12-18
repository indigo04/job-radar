import { applyDecorators } from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import { profileUpdateSchema } from '../matching/profile.js';
import { body, failure, ok, ownerSession, schema } from './common.js';

export const ownerSchemas = {
  Owner: schema(
    z.strictObject({ name: z.string().nullable(), email: z.email() }),
  ),
  ProfileSnapshot: schema(profileUpdateSchema),
  SavedProfile: schema(
    profileUpdateSchema.extend({
      rescored: z
        .boolean()
        .describe(
          'False when saved successfully but rescoring must be retried.',
        ),
    }),
  ),
};

const origin = ApiHeader({
  name: 'Origin',
  required: true,
  description: 'Configured frontend or callback origin, sent by the browser.',
});
const invalidOrigin = failure(
  403,
  'Origin is missing or outside the configured application origins.',
);
const unavailable = failure(503, 'Google owner sign-in is not configured.');

/** Document browser redirects and cookie rotation without storing an example credential. */
function redirect(status: 302 | 303, destination: string, cookie: string) {
  return ApiResponse({
    status,
    description: destination,
    headers: {
      Location: {
        description: destination,
        schema: { type: 'string', format: 'uri' },
      },
      'Set-Cookie': { description: cookie, schema: { type: 'string' } },
    },
  });
}

export const signIn = applyDecorators(
  ApiOperation({
    summary: 'Start Google sign-in in the browser',
    description:
      'Uses OAuth state, nonce and PKCE. The optional job ID selects the destination after sign-in.',
  }),
  ApiQuery({ name: 'jobId', required: false, schema: schema(z.uuid()) }),
  redirect(
    302,
    'Google consent page.',
    'Sets the ten-minute HTTP-only flow cookie.',
  ),
  failure(400, 'Invalid vacancy UUID.'),
  unavailable,
);
export const callback = applyDecorators(
  ApiOperation({
    summary: 'Exchange the single-use Google authorization code',
  }),
  ApiSecurity('SignInFlow'),
  ApiSecurity('SecureSignInFlow'),
  ApiQuery({
    name: 'code',
    required: true,
    schema: { type: 'string', minLength: 1 },
  }),
  ApiQuery({ name: 'state', required: true, schema: { type: 'string' } }),
  redirect(
    302,
    'Dashboard or requested vacancy.',
    'Clears the flow cookie and creates a twelve-hour HTTP-only session.',
  ),
  failure(
    401,
    'Invalid, expired or reused callback, or Google verification failed.',
  ),
  failure(403, 'The Google subject is not the configured owner.'),
  unavailable,
);
export const identity = applyDecorators(
  ApiOperation({ summary: 'Read the current owner identity' }),
  ownerSession,
  ok('Owner', 'Owner name and email.'),
);
export const logout = applyDecorators(
  ApiOperation({
    summary: 'Revoke the browser session',
    description:
      'Idempotent with no session. A trusted Origin is always required.',
    security: [{}, { OwnerSession: [] }, { SecureOwnerSession: [] }],
  }),
  origin,
  invalidOrigin,
  unavailable,
  redirect(303, 'Configured frontend.', 'Expires the session cookie.'),
);
export const profile = applyDecorators(
  ApiTags('Matching profile'),
  ownerSession,
);
export const readProfile = applyDecorators(
  ApiOperation({ summary: 'Read the current matching profile and version' }),
  ok('ProfileSnapshot', 'Snapshot for optimistic editing.'),
  failure(404, 'No matching profile configured.'),
);
export const saveProfile = applyDecorators(
  ApiOperation({
    summary: 'Replace the matching profile and rescore vacancies',
    description:
      'Rescoring does not send notifications. If rescored is false, retry with the returned version.',
  }),
  origin,
  invalidOrigin,
  body(
    'ProfileSnapshot',
    'Supply the complete profile with unique track roles and the version returned by GET /profile. Use skillLevels to set one proficiency per skill across its assigned roles.',
  ),
  ok('SavedProfile', 'Persisted snapshot and rescoring outcome.'),
  failure(400, 'Invalid profile or version format.'),
  failure(
    409,
    'The profile is read-only, already being saved or has changed since the last read.',
  ),
);
