interface PagesContext {
  env: {
    GEMINI_API_KEY1?: string;
    GEMINI_API_KEY?: string;
    GEMINI_MODEL?: string;
  };
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const key = [context.env.GEMINI_API_KEY1, context.env.GEMINI_API_KEY].find(
    (v) => v && v.trim() && v !== 'MY_GEMINI_API_KEY'
  );
  return Response.json({
    ok: true,
    runtime: 'cloudflare-pages',
    aiConfigured: Boolean(key),
  });
}
