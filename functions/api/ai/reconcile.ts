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
      summary?: Record<string, unknown>;
      discrepancies?: unknown[];
      trialBalance?: Record<string, unknown>;
    };

    const { summary, discrepancies, trialBalance } = body;
    if (!summary || !Array.isArray(discrepancies)) {
      return Response.json(
        { error: 'Missing reconciliation summary or discrepancies array.' },
        { status: 400 }
      );
    }

    const model = context.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const systemInstruction = [
      'You are a senior financial auditor performing General Ledger to Trial Balance reconciliation.',
      'Analyze the deterministic discrepancy facts provided without inventing any new amounts or transactions.',
      'Provide clear root-cause explanations and conservative human-approval recommendations.',
    ].join(' ');

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify({ summary, discrepancies, trialBalance }) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                executiveSummary: { type: 'STRING' },
                insights: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      discrepancyId: { type: 'STRING' },
                      rootCause: { type: 'STRING' },
                      recommendedAction: { type: 'STRING' },
                      auditControlNote: { type: 'STRING' },
                    },
                    required: ['discrepancyId', 'rootCause', 'recommendedAction', 'auditControlNote'],
                  },
                },
              },
              required: ['executiveSummary', 'insights'],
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
      { error: err instanceof Error ? err.message : 'AI reconciliation request failed.' },
      { status: 500 }
    );
  }
}
