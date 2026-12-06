interface PagesContext {
  env: {
    GEMINI_API_KEY?: string;
    GEMINI_MODEL?: string;
  };
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const key = context.env.GEMINI_API_KEY;
  return Response.json({
    ok: true,
    runtime: 'cloudflare-pages',
    aiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
  });
}
