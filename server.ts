import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'd2-aerospace-preview-server',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/visual-inspections/analyze', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        available: false,
        model: null,
        observations: '',
        disclaimer:
          'Optional visual-analysis provider is not configured. Continue with manual operator review.',
        error: 'GEMINI_API_KEY is not set in server secrets.',
      });
      return;
    }

    const { imageDataUrl, componentCode, sessionId } = req.body ?? {};
    if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
      res.status(400).json({
        available: false,
        model: null,
        observations: '',
        disclaimer: 'Manual inspection required.',
        error: 'Invalid image payload format. Expected base64 data URL.',
      });
      return;
    }

    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
      imageDataUrl
    );
    if (!match) {
      res.status(400).json({
        available: false,
        model: null,
        observations: '',
        disclaimer: 'Manual inspection required.',
        error: 'Malformed image data URL.',
      });
      return;
    }

    const mimeType = match[1].toLowerCase();
    const base64Data = match[2];

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        available: false,
        model: null,
        observations: '',
        disclaimer: 'Manual inspection required.',
        error: `Unsupported image type (${mimeType}). Allowed: JPEG, PNG, WEBP.`,
      });
      return;
    }

    const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
    if (estimatedBytes > MAX_IMAGE_BYTES) {
      res.status(413).json({
        available: false,
        model: null,
        observations: '',
        disclaimer: 'Manual inspection required.',
        error: 'Image exceeds 6 MB maximum upload size.',
      });
      return;
    }

    const safeComponent =
      typeof componentCode === 'string' ? componentCode.slice(0, 64) : 'D2-COMPONENT';
    const safeSession =
      typeof sessionId === 'string' ? sessionId.slice(0, 64) : 'SESSION';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
                data: base64Data,
              },
            },
            {
              text: `Provide concise visual inspection observations for component ${safeComponent} (session ${safeSession}) inside or beside its foam-lined handling case. Describe visible surface condition, foam seating, lighting/focus clarity, and any areas that warrant closer human attention (such as scuffs, dents, shifted foam, or loose fasteners). Do NOT state that the part is airworthy, flight-certified, or undamaged, and do NOT issue a release recommendation.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are an engineering visual-documentation assistant for the D2 Aerospace Component Handling Inspection demonstrator. Keep observations factual, brief (3-5 bullet points), and strictly descriptive. Never declare airworthiness, structural integrity, or safety clearance.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const observations = (response.text ?? '').trim();
      res.json({
        available: true,
        model: 'gemini-4-hydrogen',
        observations:
          observations ||
          'No descriptive text returned; proceed with manual visual review.',
        disclaimer:
          'Advisory visual description only. Does not certify airworthiness or override D2 accelerometer/policy decisions.',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gemini visual analysis request failed.';
      res.status(502).json({
        available: false,
        model: 'gemini-4-hydrogen',
        observations: '',
        disclaimer:
          'Visual AI request failed. Manual inspection remains fully operational.',
        error: message,
      });
    }
  });

  // When running in Docker Compose with BACKEND_URL (e.g. http://backend:8000),
  // forward remaining /api/* requests to the FastAPI service over the internal network.
  const backendBase = process.env.BACKEND_URL?.replace(/\/+$/, '');
  if (backendBase) {
    app.use('/api', async (req: Request, res: Response) => {
      try {
        const targetUrl = `${backendBase}/api${req.url}`;
        const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
        const upstream = await fetch(targetUrl, {
          method: req.method,
          headers: {
            'Content-Type': req.headers['content-type'] || 'application/json',
          },
          body: hasBody ? JSON.stringify(req.body ?? {}) : undefined,
        });
        const contentType = upstream.headers.get('content-type') || 'application/json';
        const textBody = await upstream.text();
        res.status(upstream.status).type(contentType).send(textBody);
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? `Backend service unreachable: ${err.message}`
              : 'Backend service unreachable.',
        });
      }
    });
  }

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `D2 Aerospace Preview Server running on http://0.0.0.0:${PORT}`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
