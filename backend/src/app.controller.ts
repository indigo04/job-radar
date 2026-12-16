import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Inject, Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

/** Serve the root response used by the HTTP smoke test. */
@ApiTags('Service')
@Controller()
export class AppController {
  constructor(
    @Inject(AppService)
    private readonly appService: Pick<AppService, 'getHello'>,
  ) {}

  /** Return the starter greeting without accessing the database. */
  @Get()
  @ApiOperation({ summary: 'Check public HTTP routing' })
  @ApiResponse({
    status: 200,
    description: 'Plain greeting without a database query.',
    content: {
      'text/html': { schema: { type: 'string', example: 'Hello World!' } },
    },
  })
  getHello(): string {
    return this.appService.getHello();
  }
}
