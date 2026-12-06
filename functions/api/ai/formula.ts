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
      mode?: string;
      prompt?: string;
      currentFormula?: string;
      contextSummary?: Record<string, unknown>;
    };

    const { mode, prompt, currentFormula, contextSummary } = body;
    if (!prompt && !currentFormula) {
      return Response.json(
        { error: 'Provide a prompt or currentFormula to analyze.' },
        { status: 400 }
      );
    }

    const model = context.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const systemInstruction = [
      'You are a senior CPA and financial spreadsheet architect.',
      'Generate, review, explain, or debug deterministic accounting formulas.',
      'Available sandbox variables: DEBIT, CREDIT, TOTAL_DEBIT, TOTAL_CREDIT, OPENING_BALANCE, CLOSING_BALANCE, NET_MOVEMENT, ACCOUNT_CODE, ACCOUNT_NAME, CATEGORY, BALANCE_TYPE.',
      'Available sandbox functions: SUM(), SUMIF(range, criteria, sum_range), ABS(), ROUND(val, digits), IF(cond, true_val, false_val), COUNT().',
      'Every suggestedFormula MUST be valid using ONLY those variables and functions, starting with "=" so it can be safely tested in the deterministic sandbox.',
      'Never fabricate transactions or claim to modify source data directly.',
    ].join(' ');

    const userPrompt = JSON.stringify({
      mode: mode || 'generate',
      userRequest: prompt || 'Review and fix this formula',
      currentFormula: currentFormula || '',
      ledgerContext: contextSummary || {},
    });

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                title: { type: 'STRING' },
                targetScope: { type: 'STRING' },
                suggestedFormula: { type: 'STRING' },
                explanation: { type: 'STRING' },
                detectedIssue: { type: 'STRING' },
              },
              required: ['title', 'targetScope', 'suggestedFormula', 'explanation', 'detectedIssue'],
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
      { error: err instanceof Error ? err.message : 'AI formula request failed.' },
      { status: 500 }
    );
  }
}
