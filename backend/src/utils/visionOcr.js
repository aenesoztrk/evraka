import { env } from "../config/env.js";
import { AppError } from "./AppError.js";

const endpoint = "https://vision.googleapis.com/v1/images:annotate";

export const visionEnabled = () => Boolean(env.googleVisionApiKey);

function boundingBox(vertices = []) {
  const xs = vertices.map((vertex) => vertex.x ?? 0);
  const ys = vertices.map((vertex) => vertex.y ?? 0);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

export function visionWords(result) {
  const pages = result?.fullTextAnnotation?.pages || [];
  return pages.flatMap((page) => (page.blocks || []).flatMap((block) => (block.paragraphs || []).flatMap((paragraph) => (paragraph.words || []).map((word) => {
    const symbols = word.symbols || [];
    const breakType = symbols.at(-1)?.property?.detectedBreak?.type;
    return {
      text: symbols.map((symbol) => symbol.text).join(""),
      confidence: Math.round((word.confidence ?? 0) * 100),
      space: Boolean(breakType) && breakType !== "HYPHEN",
      ...boundingBox(word.boundingBox?.vertices),
    };
  })))).filter((word) => word.text && word.right > word.left && word.bottom > word.top);
}

export async function recognizeWithVision(image) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.googleVisionApiKey },
      body: JSON.stringify({
        requests: [{
          image: { content: Buffer.from(image).toString("base64") },
          features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
          imageContext: { languageHints: ["tr"] },
        }],
      }),
      signal: AbortSignal.timeout(env.visionTimeoutMs),
    });
  } catch (error) {
    throw new AppError(`Google Cloud Vision'a erişilemedi: ${error.message}`, 502);
  }
  const body = await response.json().catch(() => ({}));
  const result = body.responses?.[0];
  const error = result?.error || body.error;
  if (!response.ok || error) throw new AppError(`Google Cloud Vision hatası: ${error?.message || response.status}`, 502);
  return { words: visionWords(result), text: result?.fullTextAnnotation?.text || "" };
}
