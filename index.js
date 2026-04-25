import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import OpenAI from "openai";
import { characters } from "./characters.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const apiKey = process.env.OPENAI_API_KEY?.trim();
const client = apiKey ? new OpenAI({ apiKey }) : null;

if (!client) {
  console.warn(
    "OPENAI_API_KEY is not set. The site will load, but replies use short fallbacks until you add a key to .env (never commit .env)."
  );
}

app.use(express.static(path.join(__dirname, "public")));

// ─── HELPERS ──────────────────────────────────────────────────────────────

function buildSystemPrompt(basePrompt, userName) {
  return (
    basePrompt.trim() +
    `\n\nThe user's name is ${userName}. Use it naturally in conversation.` +
    `\n\nCRITICAL: End every single response with one of these exact emotion tags on its own line: [emotion:happy] [emotion:sad] [emotion:excited] [emotion:surprised] [emotion:thinking] [emotion:giggling] [emotion:scared] [emotion:angry] — pick whichever fits the mood of your reply.`
  );
}

function parseReplyAndEmotion(text) {
  const fullReply = text || "";
  const emotionMatch = fullReply.match(/\[emotion:(\w+)\]/i);
  const emotion = emotionMatch ? emotionMatch[1].toLowerCase() : "happy";
  const reply = fullReply.replace(/\[emotion:\w+\]/gi, "").trim();
  return { reply, emotion };
}

function cleanHistory(history) {
  return (history || [])
    .filter(
      (item) =>
        item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" &&
        item.content.trim() !== ""
    )
    .map((item) => ({ role: item.role, content: item.content }));
}

// ─── ROUTES ───────────────────────────────────────────────────────────────

app.get("/characters", (req, res) => {
  const list = Object.entries(characters).map(([id, value]) => ({
    id,
    name: value.name,
    world: value.world
  }));
  res.json(list);
});

app.post("/chat", async (req, res) => {
  const { characterId, message, history = [], userName = "friend" } = req.body;

  if (!characterId || !message) {
    return res.status(400).json({ error: "characterId and message are required" });
  }

  const character = characters[characterId];
  if (!character) {
    return res.status(404).json({ error: "Character not found" });
  }

  try {
    const systemPrompt = buildSystemPrompt(character.systemPrompt, userName);

    const messages = [
      { role: "system", content: systemPrompt },
      ...cleanHistory(history),
      { role: "user", content: message }
    ];

    if (!client) {
      const stub = `${character.name}: ${userName}, I'm listening — tell me more about that! [emotion:happy]`;
      const { reply, emotion } = parseReplyAndEmotion(stub);
      return res.json({ reply, emotion });
    }

    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages,
      max_tokens: 300
    });

    const outputText = response.choices[0]?.message?.content || "";
    const { reply, emotion } = parseReplyAndEmotion(outputText);

    res.json({ reply, emotion });

  } catch (error) {
    console.error("Chat error:", error);
    const stub = `${character.name}: Oh, ${userName}, my thoughts got all tangled up for a second — could you say that once more? [emotion:thinking]`;
    const { reply, emotion } = parseReplyAndEmotion(stub);
    res.json({ reply, emotion, _warning: "ai_unavailable" });
  }
});

app.post("/greet", async (req, res) => {
  const { characterId, userName = "friend", locationName = "here" } = req.body;

  if (!characterId) {
    return res.status(400).json({ error: "characterId is required" });
  }

  const character = characters[characterId];
  if (!character) {
    return res.status(404).json({ error: "Character not found" });
  }

  try {
    const systemPrompt = buildSystemPrompt(character.systemPrompt, userName);

    const messages = [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `(${userName} has just arrived at ${locationName}. Give a warm in-character greeting of 1 to 2 sentences. Use their name. No emojis.)`
      }
    ];

    if (!client) {
      const stub = `${character.name}: ${userName}! I'm so glad you made it to ${locationName}. Come sit with me for a while. [emotion:happy]`;
      const { reply, emotion } = parseReplyAndEmotion(stub);
      return res.json({ reply, emotion });
    }

    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages,
      max_tokens: 150
    });

    const outputText = response.choices[0]?.message?.content || "";
    const { reply, emotion } = parseReplyAndEmotion(outputText);

    res.json({ reply, emotion });

  } catch (error) {
    console.error("Greet error:", error);
    const stub = `${character.name}: ${userName}! I'm so glad you made it to ${locationName}. Come sit with me for a while. [emotion:happy]`;
    const { reply, emotion } = parseReplyAndEmotion(stub);
    res.json({ reply, emotion, _warning: "ai_unavailable" });
  }
});

// ─── START ────────────────────────────────────────────────────────────────

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`Cartoon chatbot server running on port ${port}`);
  console.log(`Open http://localhost:${port} in your browser (API and pages share this origin).`);
});
