import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { HttpService as AxiosService } from '@nestjs/axios';
import axios, { AxiosError } from 'axios';
import type { AxiosResponse } from 'axios';
import { of, throwError } from 'rxjs';

import { HttpService } from './http.service.js';

describe('HttpService', () => {
  let service: HttpService;

  const getMock = vi.fn();
  const url = 'https://example.com';

  function createResponse(data: unknown): AxiosResponse {
    return {
      data,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {},
    } as AxiosResponse;
  }

  function createHttpError(
    status: number,
    headers: Record<string, string> = {},
  ): AxiosError {
    return new AxiosError(
      `HTTP ${status}`,
      'ERR_BAD_RESPONSE',
      undefined,
      undefined,
      {
        ...createResponse(null),
        status,
        headers,
      },
    );
  }

  it('uses only the fixed public Jobico lookup with a bounded POST', async () => {
    const post = vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { jsonrpc: '2.0' } });
    expect(await service.getJobicoListing('developer')).toEqual({
      jsonrpc: '2.0',
    });
    expect(post).toHaveBeenCalledExactlyOnceWith(
      'https://jobico.io/api/mcp',
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_job', arguments: { slug: 'developer' } },
      },
      {
        timeout: 5000,
        maxRedirects: 0,
        maxContentLength: 2097152,
        headers: {
          Accept: 'application/json, text/event-stream',
          'User-Agent': 'JobRadar/1.0',
        },
      },
    );
  });

  it('uses a single bounded request for page checks and refuses redirects', async () => {
    getMock.mockReturnValueOnce(of(createResponse('<h1>Title</h1>')));
    expect(await service.getListing(url)).toBe('<h1>Title</h1>');
    expect(getMock).toHaveBeenCalledWith(url, {
      maxRedirects: 0,
      timeout: 5000,
      responseType: 'text',
      maxContentLength: 2097152,
    });
    getMock.mockReturnValueOnce(throwError(() => createHttpError(503)));
    await expect(service.getListing(url)).rejects.toThrow('HTTP 503');
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  beforeEach(() => {
    vi.useFakeTimers();

    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    getMock.mockReset();

    service = new HttpService({
      get: getMock,
    } as unknown as AxiosService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should return response data', async () => {
    getMock.mockReturnValue(of(createResponse({ success: true })));

    await expect(service.get(url)).resolves.toEqual({
      success: true,
    });

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('should retry after a 500 error', async () => {
    getMock
      .mockReturnValueOnce(throwError(() => createHttpError(500)))
      .mockReturnValueOnce(of(createResponse('success')));

    const result = service.get<string>(url);

    await vi.runAllTimersAsync();

    await expect(result).resolves.toBe('success');

    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('should not retry a 403 error', async () => {
    getMock.mockReturnValue(throwError(() => createHttpError(403)));

    await expect(service.get(url)).rejects.toThrow('HTTP 403');

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('should not retry a 404 error', async () => {
    getMock.mockReturnValue(throwError(() => createHttpError(404)));

    await expect(service.get(url)).rejects.toThrow('HTTP 404');

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('should stop after exhausting retries', async () => {
    getMock.mockReturnValue(throwError(() => createHttpError(503)));

    const result = service.get(url);

    const assertion = expect(result).rejects.toThrow('HTTP 503');

    await vi.runAllTimersAsync();
    await assertion;

    expect(getMock).toHaveBeenCalledTimes(4);
  });

  it('should retry a temporary network error', async () => {
    getMock
      .mockReturnValueOnce(
        throwError(() => new AxiosError('Connection reset', 'ECONNRESET')),
      )
      .mockReturnValueOnce(of(createResponse('success')));

    const result = service.get(url);

    await vi.runAllTimersAsync();

    await expect(result).resolves.toBe('success');

    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('should respect Retry-After', async () => {
    getMock
      .mockReturnValueOnce(
        throwError(() =>
          createHttpError(429, {
            'retry-after': '10',
          }),
        ),
      )
      .mockReturnValueOnce(of(createResponse('success')));

    const result = service.get(url);

    await vi.advanceTimersByTimeAsync(9_999);

    expect(getMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toBe('success');

    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('should not retry when Retry-After is too long', async () => {
    getMock.mockReturnValue(
      throwError(() =>
        createHttpError(429, {
          'retry-after': '60',
        }),
      ),
    );

    await expect(service.get(url)).rejects.toThrow('HTTP 429');

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('should not retry 429 without Retry-After', async () => {
    getMock.mockReturnValue(throwError(() => createHttpError(429)));

    await expect(service.get(url)).rejects.toThrow('HTTP 429');

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('should reject an empty HTML response', async () => {
    getMock.mockReturnValue(of(createResponse('')));

    await expect(service.getHtml(url)).rejects.toThrow('Invalid HTML response');
  });

  describe('XML responses', () => {
    it('returns XML with source-specific request options', async () => {
      const xml = '<source><job /></source>';

      getMock.mockReturnValue(of(createResponse(xml)));

      await expect(service.getXml(url, 1024)).resolves.toBe(xml);

      expect(getMock).toHaveBeenCalledWith(url, {
        responseType: 'text',
        maxContentLength: 1024,
        headers: {
          Accept: 'application/xml,text/xml;q=0.9',
        },
      });

      expect(getMock).toHaveBeenCalledTimes(1);
    });

    it('rejects empty XML responses', async () => {
      getMock.mockReturnValue(of(createResponse('   ')));

      await expect(service.getXml(url, 1024)).rejects.toThrow(
        'Invalid XML response',
      );

      expect(getMock).toHaveBeenCalledTimes(1);
    });

    it('rejects non-string XML responses', async () => {
      getMock.mockReturnValue(of(createResponse({ error: true })));

      await expect(service.getXml(url, 1024)).rejects.toThrow(
        'Invalid XML response',
      );
    });

    it('checks UTF-8 byte length instead of string length', async () => {
      const xml = 'Привіт';

      getMock.mockReturnValue(of(createResponse(xml)));

      await expect(service.getXml(url, 6)).rejects.toThrow(
        'XML response exceeds size limit',
      );
    });

    it('accepts a response exactly at the size limit', async () => {
      const xml = '<source />';

      getMock.mockReturnValue(of(createResponse(xml)));

      await expect(
        service.getXml(url, Buffer.byteLength(xml, 'utf8')),
      ).resolves.toBe(xml);
    });

    it.each([0, -1, 1.5, Infinity])(
      'rejects invalid size limit %s',
      async (maxBytes) => {
        await expect(service.getXml(url, maxBytes)).rejects.toThrow(
          'Invalid XML response size limit',
        );

        expect(getMock).not.toHaveBeenCalled();
      },
    );

    it('preserves request options during retries', async () => {
      const xml = '<source />';

      getMock
        .mockReturnValueOnce(throwError(() => createHttpError(503)))
        .mockReturnValueOnce(of(createResponse(xml)));

      const result = service.getXml(url, 1024);

      await vi.runAllTimersAsync();

      await expect(result).resolves.toBe(xml);

      expect(getMock).toHaveBeenCalledTimes(2);

      expect(getMock.mock.calls[0]).toEqual(getMock.mock.calls[1]);
    });

    it('propagates Axios response size errors without retrying', async () => {
      getMock.mockReturnValue(
        throwError(
          () =>
            new AxiosError(
              'maxContentLength size exceeded',
              'ERR_BAD_RESPONSE',
            ),
        ),
      );

      await expect(service.getXml(url, 1024)).rejects.toThrow(
        'maxContentLength size exceeded',
      );

      expect(getMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe('HTTP payloads and transport failures', () => {
  const url = 'https://example.org';
  afterEach(() => vi.restoreAllMocks());
  it('returns JSON and HTML payloads without wrapping them', async () => {
    const get = vi
      .fn()
      .mockReturnValueOnce(of({ data: { id: 1 } }))
      .mockReturnValueOnce(of({ data: '<p>job</p>' }));
    const service = new HttpService({ get });
    await expect(service.getJson(url)).resolves.toEqual({ id: 1 });
    await expect(service.getHtml(url)).resolves.toBe('<p>job</p>');
  });
  it.each([new Error('offline'), 'offline', new AxiosError('unknown')])(
    'propagates unexpected errors without retrying %s',
    async (error) => {
      const log = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});
      const get = vi.fn().mockReturnValue(throwError(() => error));
      await expect(new HttpService({ get }).get(url)).rejects.toBe(error);
      expect(get).toHaveBeenCalledOnce();
      expect(log).toHaveBeenCalledOnce();
      if (error instanceof AxiosError)
        expect(log).toHaveBeenCalledWith(
          expect.stringContaining('Code: UNKNOWN'),
        );
      else
        expect(log).toHaveBeenCalledWith(
          expect.stringContaining(url),
          error instanceof Error ? error.stack : error,
        );
    },
  );
});
