interface PagesContext {
  request: Request;
  env: {
    GEMINI_API_KEY1?: string;
    GEMINI_API_KEY?: string;
    GEMINI_MODEL?: string;
  };
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const apiKey = [context.env.GEMINI_API_KEY1, context.env.GEMINI_API_KEY]
      .find((v) => v && v.trim() && v !== 'MY_GEMINI_API_KEY')
      ?.trim();
    if (!apiKey) {
      return Response.json(
        { error: 'GEMINI_API_KEY1 is not configured in Cloudflare environment secrets.' },
        { status: 503 }
      );
    }

    const body = (await context.request.json().catch(() => ({}))) as {
      issues?: unknown[];
    };

    if (!Array.isArray(body.issues)) {
      return Response.json({ error: 'Missing issues array.' }, { status: 400 });
    }

    const model = context.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const systemInstruction =
      'You are a CPA reviewing raw journal entry validation errors. For each issue ID, provide a crisp accounting impact note and recommended verification step for the human reviewer. Do not fabricate numbers.';

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify({ issues: body.issues.slice(0, 15) }) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                overallGuidance: { type: 'STRING' },
                issueNotes: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      issueId: { type: 'STRING' },
                      accountingImpact: { type: 'STRING' },
                      verificationStep: { type: 'STRING' },
                    },
                    required: ['issueId', 'accountingImpact', 'verificationStep'],
                  },
                },
              },
              required: ['overallGuidance', 'issueNotes'],
            },
          },
        }),
      }
    );

    const payload = (await geminiRes.json()) as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    if (!geminiRes.ok) {
      return Response.json(
        { error: payload.error?.message || `Gemini API error (${geminiRes.status})` },
        { status: geminiRes.status }
      );
    }

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    return Response.json(JSON.parse(rawText.trim()));
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'AI validation guidance failed.' },
      { status: 500 }
    );
  }
}
