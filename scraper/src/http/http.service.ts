import { Inject, Injectable, Logger } from '@nestjs/common';
import { HttpService as AxiosService } from '@nestjs/axios';
import axios, { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import type { AxiosRequestConfig } from 'axios';
import { HTTP_CONFIG } from './http.config.js';
import { delay } from '../common/utils/delay.js';

import {
  isRetryableError,
  parseRetryAfter,
  calculateRetryDelay,
} from '../common/utils/retry.js';

/** Limit per-request overrides to response format, headers, redirects and payload size. */
type HttpRequestOptions = Pick<
  AxiosRequestConfig,
  'headers' | 'responseType' | 'maxContentLength' | 'maxRedirects'
>;

/** Fetch public provider data with bounded retries and response checks. */
@Injectable()
export class HttpService {
  private readonly logger = new Logger(HttpService.name);

  constructor(
    @Inject(AxiosService)
    private readonly axiosService: Pick<AxiosService, 'get'>,
  ) {}

  /** Read only the public Jobico get_job method. No backend credentials or tracking URLs. */
  async getJobicoListing(slug: string): Promise<unknown> {
    const reply = await axios.post<unknown>(
      'https://jobico.io/api/mcp',
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_job', arguments: { slug } },
      },
      {
        headers: {
          Accept: 'application/json, text/event-stream',
          'User-Agent': 'JobRadar/1.0',
        },
        timeout: 5000,
        maxRedirects: 0,
        maxContentLength: 2097152,
      },
    );
    return reply.data;
  }

  /** Inspect one original page without following redirects or retrying failures. */
  async getListing(url: string): Promise<string> {
    const response = await firstValueFrom(
      this.axiosService.get<string>(url, {
        maxRedirects: 0,
        responseType: 'text',
        timeout: 5000,
        maxContentLength: 2 * 1024 * 1024,
      }),
    );
    return response.data;
  }

  /**
   * Retry eligible transport failures and respect Retry-After within the wait budget.
   * Never retry a 429 without guidance.
   */
  async get<T>(url: string, options?: HttpRequestOptions): Promise<T> {
    const { maxRetries, maxDelayMs } = HTTP_CONFIG.retry;

    let retryCount = 0;

    while (true) {
      try {
        this.logger.debug(`GET ${url} | Attempt ${retryCount + 1}`);

        const response = await firstValueFrom(
          this.axiosService.get<T>(url, options),
        );

        return response.data;
      } catch (error) {
        if (
          !isAxiosError(error) ||
          !isRetryableError(error) ||
          retryCount >= maxRetries
        ) {
          this.logError(url, error);
          throw error;
        }

        const status = error.response?.status;
        const retryAfter = parseRetryAfter(
          error.response?.headers?.['retry-after'],
        );

        // Do not retry rate-limited requests without
        // explicit Retry-After guidance.
        if (status === 429 && retryAfter === undefined) {
          this.logError(url, error);
          throw error;
        }

        if (retryAfter !== undefined && retryAfter > maxDelayMs) {
          this.logger.warn(`Retry-After exceeds waiting limit: ${url}`);

          throw error;
        }

        retryCount++;

        const delayMs = Math.max(
          calculateRetryDelay(retryCount),
          retryAfter ?? 0,
        );

        this.logger.warn(
          `Request failed: ${url} | ` +
            `Status: ${status ?? 'NO_RESPONSE'} | ` +
            `Retry ${retryCount}/${maxRetries} | ` +
            `Waiting ${Math.round(delayMs)}ms`,
        );

        await delay(delayMs);
      }
    }
  }

  /** Require a nonempty text response from an HTML endpoint. */
  async getHtml(url: string): Promise<string> {
    const html = await this.get<string>(url);

    if (typeof html !== 'string' || !html.trim()) {
      throw new Error(`Invalid HTML response: ${url}`);
    }

    return html;
  }

  /** Request XML as text and enforce the positive byte limit again after decoding. */
  async getXml(url: string, maxBytes: number): Promise<string> {
    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
      throw new Error('Invalid XML response size limit');
    }

    const xml = await this.get<string>(url, {
      responseType: 'text',

      maxContentLength: maxBytes,

      headers: {
        Accept: 'application/xml,text/xml;q=0.9',
      },
    });

    if (typeof xml !== 'string' || !xml.trim()) {
      throw new Error(`Invalid XML response: ${url}`);
    }

    if (Buffer.byteLength(xml, 'utf8') > maxBytes) {
      throw new Error(`XML response exceeds size limit: ${url}`);
    }

    return xml;
  }

  /** Return the response body using the caller's expected JSON type. */
  async getJson<T>(url: string): Promise<T> {
    return this.get<T>(url);
  }

  /** Report the request URL and available failure metadata after giving up. */
  private logError(url: string, error: unknown): void {
    if (isAxiosError(error)) {
      this.logger.error(
        `Request failed: ${url} | ` +
          `Status: ${error.response?.status ?? 'NO_RESPONSE'} | ` +
          `Code: ${error.code ?? 'UNKNOWN'} | ` +
          error.message,
      );

      return;
    }

    this.logger.error(
      `Unexpected error: ${url}`,
      error instanceof Error ? error.stack : String(error),
    );
  }
}
