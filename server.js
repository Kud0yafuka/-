const http = require("http");
const fs = require("fs");
const path = require("path");

const root = __dirname;
loadDotEnv();
const port = Number(process.env.PORT || 5173);
const model = process.env.DEEPSEEK_MODEL || "deepseek-v4-pro";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("request too large"));
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function loadDotEnv() {
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    const rawValue = trimmed.slice(index + 1).trim();
    if (!process.env[key]) {
      process.env[key] = rawValue.replace(/^["']|["']$/g, "");
    }
  }
}

function parseJsonContent(content) {
  const cleaned = String(content || "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "");
  return JSON.parse(cleaned);
}

function buildPrompt(payload) {
  const { profile, localEstimate } = payload;
  return `
你是银行场景中的亲子教育资金规划顾问。请基于用户输入，对未来教育金做审慎估算。

重要规则：
1. 输出必须是严格 JSON，不要 Markdown。
2. 不要推荐具体保险产品，不要写收益率，不要承诺保本。
3. 总金额单位为“万元”，面向比赛原型演示，必须合理克制。
4. 如果用户是新一线城市、公立路线、六年级/12岁左右，剩余教育金总需求通常不应夸张到 70 万以上，除非国际路线或极高支出假设。
5. 你可以参考本地透明公式结果，但需要结合常识校准，不要机械照抄。

用户输入：
${JSON.stringify(profile, null, 2)}

本地透明公式结果：
${JSON.stringify(localEstimate, null, 2)}

请返回 JSON：
{
  "totalWan": number,
  "confidence": "高" | "中" | "低",
  "rationale": "一句话解释估算逻辑",
  "assumptions": ["假设1", "假设2", "假设3"],
  "segments": [
    {"label":"小学/初中/高中/大学等", "years": number, "costWan": number}
  ]
}
`;
}

async function handleAiEstimate(req, res) {
  const apiKey = process.env.DEEPSEEK_API_KEY || process.env.DEEPSEEK_APIKEY;
  if (!apiKey) {
    send(res, 503, JSON.stringify({ error: "DEEPSEEK_API_KEY missing" }));
    return;
  }

  try {
    const payload = JSON.parse(await readBody(req));
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content: "你是银行场景中的亲子教育资金规划顾问。你必须只输出合法 JSON，不输出 Markdown。",
          },
          { role: "user", content: buildPrompt(payload) },
        ],
        response_format: { type: "json_object" },
        thinking: { type: "disabled" },
        temperature: 0.2,
        max_tokens: 900,
        stream: false,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      send(res, response.status, JSON.stringify({ error: data.error?.message || "DeepSeek request failed" }));
      return;
    }

    const text = data.choices?.[0]?.message?.content;
    const parsed = parseJsonContent(text);
    send(res, 200, JSON.stringify(parsed));
  } catch (error) {
    send(res, 500, JSON.stringify({ error: error.message || "AI estimate failed" }));
  }
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(root, pathname));
  if (!filePath.startsWith(root)) {
    send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      send(res, 404, "Not found", "text/plain; charset=utf-8");
      return;
    }
    send(res, 200, data, mime[path.extname(filePath)] || "application/octet-stream");
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/ai-estimate") {
    handleAiEstimate(req, res);
    return;
  }
  serveStatic(req, res);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`成长金管家 Web Demo running at http://localhost:${port}/`);
});
