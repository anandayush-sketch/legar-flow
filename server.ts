import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function resolveGeminiKey(): string | undefined {
  return [process.env.GEMINI_API_KEY1, process.env.GEMINI_API_KEY]
    .find((v) => v && v.trim() && v !== 'MY_GEMINI_API_KEY')
    ?.trim();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY1 is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleAiError(res: express.Response, err: unknown) {
  const message = err instanceof Error ? err.message : 'AI request failed.';
  const status =
    message.includes('not configured') ? 503 : message.includes('403') ? 403 : message.includes('429') ? 429 : 500;
  res.status(status).json({ error: message });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    const key = resolveGeminiKey();
    res.json({
      ok: true,
      aiConfigured: Boolean(key),
    });
  });

  app.post('/api/ai/formula', async (req, res) => {
    try {
      const { mode, prompt, currentFormula, contextSummary } = req.body ?? {};
      if (!prompt && !currentFormula) {
        res.status(400).json({ error: 'Provide a prompt or currentFormula to analyze.' });
        return;
      }

      const ai = getGeminiClient();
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

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Short concise title for the formula suggestion.' },
              targetScope: { type: Type.STRING, description: 'Which accounts or ledger scope this applies to.' },
              suggestedFormula: { type: Type.STRING, description: 'Valid sandbox Excel-style formula starting with =.' },
              explanation: { type: Type.STRING, description: 'Plain-language accounting explanation of what the formula computes.' },
              detectedIssue: { type: Type.STRING, description: 'Issue found in the original formula, or None if generating new.' },
            },
            required: ['title', 'targetScope', 'suggestedFormula', 'explanation', 'detectedIssue'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post('/api/ai/reconcile', async (req, res) => {
    try {
      const { summary, discrepancies, trialBalance } = req.body ?? {};
      if (!summary || !Array.isArray(discrepancies)) {
        res.status(400).json({ error: 'Missing reconciliation summary or discrepancies array.' });
        return;
      }

      const ai = getGeminiClient();
      const systemInstruction = [
        'You are a senior financial auditor performing General Ledger to Trial Balance reconciliation.',
        'Analyze the deterministic discrepancy facts provided without inventing any new amounts or transactions.',
        'Provide clear root-cause explanations and conservative human-approval recommendations.',
      ].join(' ');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({ summary, discrepancies, trialBalance }),
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: 'Concise 2-3 sentence summary of reconciliation health and total variance drivers.',
              },
              insights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    discrepancyId: { type: Type.STRING },
                    rootCause: { type: Type.STRING },
                    recommendedAction: { type: Type.STRING },
                    auditControlNote: { type: Type.STRING },
                  },
                  required: ['discrepancyId', 'rootCause', 'recommendedAction', 'auditControlNote'],
                },
              },
            },
            required: ['executiveSummary', 'insights'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post('/api/ai/explain-validation', async (req, res) => {
    try {
      const { issues } = req.body ?? {};
      if (!Array.isArray(issues)) {
        res.status(400).json({ error: 'Missing issues array.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({ issues: issues.slice(0, 15) }),
        config: {
          systemInstruction:
            'You are a CPA reviewing raw journal entry validation errors. For each issue ID, provide a crisp accounting impact note and recommended verification step for the human reviewer. Do not fabricate numbers.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallGuidance: { type: Type.STRING },
              issueNotes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    issueId: { type: Type.STRING },
                    accountingImpact: { type: Type.STRING },
                    verificationStep: { type: Type.STRING },
                  },
                  required: ['issueId', 'accountingImpact', 'verificationStep'],
                },
              },
            },
            required: ['overallGuidance', 'issueNotes'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
