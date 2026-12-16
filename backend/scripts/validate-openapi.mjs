// Compare the generated contract with real compiled Express registrations, including hidden routes.
import assert from 'node:assert/strict';
import SwaggerParser from '@apidevtools/swagger-parser';
import { Test } from '@nestjs/testing';
import { AppModule } from '../dist/app.module.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { createApiDocument } from '../dist/openapi/swagger.js';

const fixture = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(PrismaService)
  .useValue({})
  .compile();
const app = fixture.createNestApplication();
app.setGlobalPrefix('api/v1');
try {
  await app.init();
  const document = createApiDocument(app);
  await SwaggerParser.validate(structuredClone(document), {
    resolve: { external: false },
  });
  const actual = [];
  for (const { route } of app.getHttpAdapter().getInstance().router.stack) {
    if (!route) continue;
    const path = route.path.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
    for (const method of Object.keys(route.methods))
      actual.push(method + ' ' + path);
  }
  const documented = [];
  const ids = new Set();
  for (const [path, item] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      const label = method + ' ' + path;
      documented.push(label);
      assert.ok(
        operation.summary && operation.tags.length && operation.operationId,
        label,
      );
      assert.ok(!ids.has(operation.operationId), label);
      ids.add(operation.operationId);
      const responses = Object.entries(operation.responses);
      assert.ok(
        responses.some(([code]) => /^[23]/.test(code)),
        label,
      );
      for (const [code, response] of responses) {
        assert.ok(response.description, label + ' ' + code);
        assert.ok(
          response.content || response.headers?.Location,
          label + ' ' + code,
        );
      }
      if (path !== '/api/v1' && path !== '/api/v1/auth/google') {
        assert.ok(operation.security?.length, 'Missing security on ' + label);
        assert.ok(
          responses.some(([code]) => /^4/.test(code)),
          'Missing client errors on ' + label,
        );
      }
      if (path.startsWith('/api/v1/internal/')) {
        assert.deepEqual(operation.security, [{ IngestionKey: [] }]);
      }
      if (
        ['post', 'put', 'patch'].includes(method) &&
        !path.endsWith('/auth/logout')
      ) {
        assert.ok(
          operation.requestBody?.required,
          'Missing payload on ' + label,
        );
      }
    }
  }
  assert.deepEqual(documented.sort(), actual.sort());
  console.log(
    'Validated OpenAPI',
    document.openapi,
    'against',
    actual.length,
    'HTTP operations.',
  );
} finally {
  await app.close();
}
