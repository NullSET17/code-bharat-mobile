export async function handleHealthRequest(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return Response.json(
      { success: false, error: 'Method not allowed. Use GET.' },
      { status: 405, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return Response.json(
    { status: 'ok' },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export default {
  fetch: handleHealthRequest,
};
