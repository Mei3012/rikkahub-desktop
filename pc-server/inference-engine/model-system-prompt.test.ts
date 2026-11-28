import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.RIKKAHUB_PC_DATA_DIR = mkdtempSync(join(tmpdir(), "rkh-model-sysprompt-"));

const jsonStore = await import("../persistence/json-store");
const { defaultState } = await import("../app-config/defaults");
const { message } = await import("../foundation/utils");
const { rewriteAvatarsInSettings, PC_AVATAR_TYPE_TO_ANDROID } = await import("../backup/export");
const { conversationMessagesForApi, conversationResponseApiInstructions } = await import("./conversation-encoding");

import type { Assistant, Conversation, Model } from "../foundation/types";

jsonStore.setState(defaultState());

function makeAssistant(systemPrompt = ""): Assistant {
  return {
    ...jsonStore.state.settings.assistants[0]!,
    id: "a-model-prompt",
    name: "Assistant",
    systemPrompt,
    enableMemory: false,
    enableRecentChatsReference: false,
    allowConversationSystemPrompt: false,
    enabledSkills: [],
    mcpServers: [],
    localTools: [],
  };
}

function makeConversation(): Conversation {
  return {
    id: "c-model-prompt",
    assistantId: "a-model-prompt",
    title: "Test",
    systemPrompt: null,
    messages: [
      {
        id: "n1",
        selectIndex: 0,
        messages: [message("USER", [{ type: "text", text: "Hello" }])],
      },
    ],
    chatSuggestions: [],
    isPinned: false,
    createAt: 1000,
    updateAt: 2000,
  };
}

function makeModel(systemPrompt?: string): Model {
  return {
    id: "model-uuid-1",
    modelId: "deepseek-chat",
    displayName: "DeepSeek Custom",
    type: "CHAT",
    inputModalities: ["TEXT"],
    outputModalities: ["TEXT"],
    abilities: [],
    tools: [],
    ...(systemPrompt !== undefined ? { systemPrompt } : {}),
  };
}

describe("per-model systemPrompt", () => {
  test("chat completions & responses API append model.systemPrompt after assistant prompt", () => {
    const conv = makeConversation();
    const assistant = makeAssistant("Assistant base prompt.");
    const model = makeModel("Model rule for {{model_name}}.");

    const apiMessages = conversationMessagesForApi(conv, assistant, true, model);
    const systemMsg = apiMessages.find((item) => item.role === "system");
    expect(typeof systemMsg?.content).toBe("string");
    expect(systemMsg?.content).toContain("Assistant base prompt.");
    expect(systemMsg?.content).toContain("Model rule for DeepSeek Custom.");
    expect(String(systemMsg?.content).indexOf("Assistant base prompt.")).toBeLessThan(
      String(systemMsg?.content).indexOf("Model rule for DeepSeek Custom."),
    );

    const instructions = conversationResponseApiInstructions(conv, assistant, model);
    expect(instructions).toContain("Assistant base prompt.");
    expect(instructions).toContain("Model rule for DeepSeek Custom.");
  });

  test("works standalone when assistant systemPrompt is empty", () => {
    const conv = makeConversation();
    const assistant = makeAssistant("");
    const model = makeModel("Always reply in Vietnamese.");

    const apiMessages = conversationMessagesForApi(conv, assistant, true, model);
    const systemMsg = apiMessages.find((item) => item.role === "system");
    expect(systemMsg?.content).toBe("Always reply in Vietnamese.");
  });

  test("stripped on Android backup export and kept on PC import", () => {
    const settings = {
      providers: [
        {
          id: "p1",
          type: "openai",
          models: [makeModel("PC-only prompt")],
        },
      ],
    };
    const forAndroid = rewriteAvatarsInSettings(settings, PC_AVATAR_TYPE_TO_ANDROID, "to-android");
    expect("systemPrompt" in forAndroid.providers[0].models[0]).toBe(false);

    const forPc = rewriteAvatarsInSettings(settings, PC_AVATAR_TYPE_TO_ANDROID, "to-pc");
    expect(forPc.providers[0].models[0].systemPrompt).toBe("PC-only prompt");
  });
});
