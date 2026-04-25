import OpenAI from "openai";
import { env } from "../config/env.js";

const client = env.openAiApiKey
  ? new OpenAI({ apiKey: env.openAiApiKey })
  : null;

function safeParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function generateAssistantResponse(prompt) {
  if (!client) {
    return {
      reply: "The AI model is not connected yet, but the assistant backend is ready for DB-grounded operation.",
      follow_up_question: "Would you like help with services, pricing, or contact options?",
      intent: "fallback_no_model",
      risk_level: "low",
      quick_replies: ["Explore services", "Ask about pricing", "Request callback"],
      action_keys: ["call_now", "email_now"]
    };
  }

  const response = await client.responses.create({
    model: env.openAiModel,
    input: prompt
  });

  const text = response.output_text || "";
  const parsed = safeParseJson(text);

  if (!parsed) {
    return {
      reply: "I’m sorry — I couldn’t format that response correctly. Let me help with the basics instead.",
      follow_up_question: "Would you like services, pricing, or contact help?",
      intent: "format_fallback",
      risk_level: "low",
      quick_replies: ["Explore services", "Ask about pricing", "Contact Serenity"],
      action_keys: ["call_now", "email_now"]
    };
  }

  return parsed;
}