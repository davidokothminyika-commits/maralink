import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import { createLogger } from '../src/lib/logger';

describe('structured logger', () => {
  it('redacts secrets and authorization headers', () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });
    const logger = createLogger({ level: 'info', destination });

    logger.info(
      {
        headers: { authorization: 'Bearer super-secret-token' },
        DATABASE_URL: 'postgresql://user:secret@host/db',
        msg: 'test',
      },
      'test log',
    );

    const output = lines.join('');
    expect(output).toContain('[redacted]');
    expect(output).not.toContain('super-secret-token');
    expect(output).not.toContain('postgresql://user:secret@host/db');
    expect(JSON.parse(output).service).toBe('maralink-api');
  });
});
