export interface Env {
  BUCKET: Pick<R2Bucket, 'get'>;
  /** Secret shared with the people allowed to use this source. */
  SOURCE_KEY?: string;
}

export const FILLER_NAME = 'filler.bin';

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });

  const key = new URL(request.url).searchParams.get('key');
  if (!env.SOURCE_KEY || key !== env.SOURCE_KEY) return new Response('Wrong key', { status: 403 });

  const filler = await env.BUCKET.get(FILLER_NAME);
  if (!filler) return new Response(`Upload ${FILLER_NAME} first`, { status: 404 });

  return new Response(filler.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(filler.size),
      'Cache-Control': 'no-store, no-transform',
      // The app only downloads from servers that send this header.
      'X-DataRecycle-Source': '1',
    },
  });
}

export default { fetch: handleRequest };
