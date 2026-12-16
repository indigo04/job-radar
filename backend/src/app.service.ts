import { Injectable } from '@nestjs/common';

/** Supply the root endpoint response independently of Nest routing. */
@Injectable()
export class AppService {
  /** Return the starter greeting without accessing the database. */
  getHello(): string {
    return 'Hello World!';
  }
}
