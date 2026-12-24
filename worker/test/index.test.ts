import { describe, expect, it } from 'vitest';
import { FILLER_NAME, handleRequest, type Env } from '../src/index';

const bytes = new Uint8Array([1, 2, 3, 4]);

function makeEnv(overrides: Partial<Env> = {}): Env {
  const get = async (name: string) =>
    name === FILLER_NAME ? { body: new Response(bytes).body, size: bytes.length } : null;
  return { SOURCE_KEY: 'secret', BUCKET: { get } as unknown as Env['BUCKET'], ...overrides };
}

const ask = (query: string, init?: RequestInit, env = makeEnv()) =>
  handleRequest(new Request(`https://source.example/${query}`, init), env);

describe('source worker', () => {
  it('serves the filler with the opt-in header', async () => {
    const response = await ask('?key=secret');
    expect(response.status).toBe(200);
    expect(response.headers.get('X-DataRecycle-Source')).toBe('1');
    expect(response.headers.get('Cache-Control')).toContain('no-transform');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it.each(['', '?key=', '?key=wrong'])('refuses %j', async (query) => {
    const response = await ask(query);
    expect(response.status).toBe(403);
    expect(response.headers.has('X-DataRecycle-Source')).toBe(false);
  });

  it('refuses everything when no key is configured', async () => {
    expect((await ask('?key=', undefined, makeEnv({ SOURCE_KEY: undefined }))).status).toBe(403);
    expect((await ask('?key=', undefined, makeEnv({ SOURCE_KEY: '' }))).status).toBe(403);
  });

  it('only allows GET', async () => {
    expect((await ask('?key=secret', { method: 'POST' })).status).toBe(405);
  });

  it('explains a missing file', async () => {
    const empty = { get: async () => null } as unknown as Env['BUCKET'];
    expect((await ask('?key=secret', undefined, makeEnv({ BUCKET: empty }))).status).toBe(404);
  });
});
