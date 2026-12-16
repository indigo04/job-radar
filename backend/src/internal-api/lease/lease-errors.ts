import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

/** Build the HTTP 404 response for SOURCE_NOT_FOUND. */
export function sourceNotFound() {
  return new NotFoundException({
    code: 'SOURCE_NOT_FOUND',
    message: 'Requested source does not exist',
  });
}

/** Build the HTTP 409 response for SOURCE_DISABLED. */
export function sourceDisabled() {
  return new ConflictException({
    code: 'SOURCE_DISABLED',
    message: 'Requested source is disabled',
  });
}

/** Build the HTTP 409 response for SOURCE_ALREADY_RUNNING. */
export function sourceAlreadyRunning() {
  return new ConflictException({
    code: 'SOURCE_ALREADY_RUNNING',
    message: 'Source already has an active execution',
  });
}

/** Build the HTTP 409 response for ACQUIRE_REQUEST_CONFLICT. */
export function acquireRequestConflict() {
  return new ConflictException({
    code: 'ACQUIRE_REQUEST_CONFLICT',
    message: 'Acquire request conflicts with an existing execution',
  });
}

/** Build the HTTP 409 response for ACQUIRE_REQUEST_INACTIVE. */
export function acquireRequestInactive() {
  return new ConflictException({
    code: 'ACQUIRE_REQUEST_INACTIVE',
    message: 'Acquire request no longer has an active lease',
  });
}

/** Build the HTTP 503 response for DATABASE_CLOCK_CONFLICT. */
export function databaseClockConflict() {
  return new ServiceUnavailableException({
    code: 'DATABASE_CLOCK_CONFLICT',
    message: 'Unable to safely evaluate execution time',
  });
}

/** Build the HTTP 404 response for SCRAPE_RUN_NOT_FOUND. */
export function scrapeRunNotFound() {
  return new NotFoundException({
    code: 'SCRAPE_RUN_NOT_FOUND',
    message: 'Requested scrape run does not exist',
  });
}

/** Build the HTTP 403 response for LEASE_TOKEN_INVALID. */
export function invalidLeaseToken() {
  return new ForbiddenException({
    code: 'LEASE_TOKEN_INVALID',
    message: 'Invalid lease credentials',
  });
}

/** Build the HTTP 409 response for LEASE_INACTIVE. */
export function leaseInactive() {
  return new ConflictException({
    code: 'LEASE_INACTIVE',
    message: 'Scrape run is no longer active',
  });
}

/** Build the HTTP 409 response for LEASE_EXPIRED. */
export function leaseExpired() {
  return new ConflictException({
    code: 'LEASE_EXPIRED',
    message: 'Execution lease has expired',
  });
}

/** Build the HTTP 409 response for COMPLETION_CONFLICT. */
export function completionConflict() {
  return new ConflictException({
    code: 'COMPLETION_CONFLICT',

    message:
      'Scrape run was completed with a different result',
  });
}

/** Build the HTTP 409 response for COMPLETION_SOURCE_MISMATCH. */
export function completionSourceMismatch() {
  return new ConflictException({
    code: 'COMPLETION_SOURCE_MISMATCH',

    message:
      'Execution result does not belong to the scrape run source',
  });
}
