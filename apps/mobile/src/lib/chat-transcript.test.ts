import { describe, expect, it } from "vitest";
import {
  buildAssistantArtifactSummary,
  buildTranscriptBlocks,
  buildTranscriptWindow,
  extractCommandReferences,
  extractFileReferences,
  getTranscriptCodeBlockKind,
} from "./chat-transcript";

describe("chat transcript helpers", () => {
  it("groups headings, paragraphs, lists, and fenced code into structured blocks", () => {
    expect(
      buildTranscriptBlocks(`
## Summary
Review the latest project state.

- Check src/index.ts
- Run pnpm test

\`\`\`sh
pnpm test
\`\`\`
      `),
    ).toEqual([
      {
        kind: "paragraph",
        text: "Review the latest project state.",
        title: "Summary",
      },
      {
        items: ["Check src/index.ts", "Run pnpm test"],
        kind: "bullet_list",
        title: null,
      },
      {
        code: "pnpm test",
        kind: "code",
        language: "sh",
      },
    ]);
  });

  it("preserves numbered next steps under plain-text section titles", () => {
    expect(
      buildTranscriptBlocks(`
Next steps:
1. Open README.md
2. Inspect apps/mobile/app/(tabs)/chat.tsx
      `),
    ).toEqual([
      {
        items: ["Open README.md", "Inspect apps/mobile/app/(tabs)/chat.tsx"],
        kind: "numbered_list",
        title: "Next steps",
      },
    ]);
  });

  it("extracts a small set of distinct file references from assistant text", () => {
    expect(
      extractFileReferences(
        "Updated `README.md`, reviewed apps/mobile/app/(tabs)/chat.tsx, and compared src/index.ts against src/index.ts again.",
      ),
    ).toEqual(["README.md", "apps/mobile/app/(tabs)/chat.tsx", "src/index.ts"]);
  });

  it("prefers root-relative file paths over duplicate basenames when both are present", () => {
    expect(
      extractFileReferences(
        "Reviewed `chat.tsx`, then narrowed the summary to apps/mobile/app/(tabs)/chat.tsx before saving changes.",
      ),
    ).toEqual(["apps/mobile/app/(tabs)/chat.tsx"]);
  });

  it("extracts command references from code fences and inline command mentions", () => {
    expect(
      extractCommandReferences(`
Run \`pnpm typecheck\` first.

\`\`\`sh
pnpm test
git status
\`\`\`
      `),
    ).toEqual(["pnpm test", "git status", "pnpm typecheck"]);
  });

  it("treats diff fences as diff previews instead of command output", () => {
    expect(
      getTranscriptCodeBlockKind(
        "diff",
        [
          "--- a/apps/mobile/app/(tabs)/chat.tsx",
          "+++ b/apps/mobile/app/(tabs)/chat.tsx",
          '+import { AssistantMessageContent } from "../../src/components/chat/transcript";',
        ].join("\n"),
      ),
    ).toBe("diff");

    expect(
      extractCommandReferences(`
\`\`\`diff
--- a/apps/mobile/app/(tabs)/chat.tsx
+++ b/apps/mobile/app/(tabs)/chat.tsx
+import { AssistantMessageContent } from "../../src/components/chat/transcript";
\`\`\`
      `),
    ).toEqual([]);
  });

  it("builds truthful coding-work artifact summaries from assistant prose", () => {
    expect(
      buildAssistantArtifactSummary(`
## Summary
Updated \`README.md\`, saved src/index.ts, and reviewed apps/mobile/app/(tabs)/chat.tsx.

\`\`\`sh
pnpm test
\`\`\`

tests passed
      `),
    ).toEqual({
      commands: ["pnpm test"],
      files: [
        { action: "edited", path: "README.md" },
        { action: "saved", path: "src/index.ts" },
        { action: "reviewed", path: "apps/mobile/app/(tabs)/chat.tsx" },
      ],
      resultHighlights: ["Tests passed"],
    });
  });

  it("surfaces build and package highlights when the assistant states them explicitly", () => {
    expect(
      buildAssistantArtifactSummary(`
Build passed
Package ready
Preview ready
      `).resultHighlights,
    ).toEqual(["Build passed", "Package ready", "Preview ready"]);
  });

  it("keeps plain prose readable when no coding-work structure is available", () => {
    expect(
      buildTranscriptBlocks("The current chat lane is ready for another pass once you pick the next file to inspect."),
    ).toEqual([
      {
        kind: "paragraph",
        text: "The current chat lane is ready for another pass once you pick the next file to inspect.",
        title: null,
      },
    ]);
    expect(
      buildAssistantArtifactSummary(
        "The current chat lane is ready for another pass once you pick the next file to inspect.",
      ),
    ).toEqual({
      commands: [],
      files: [],
      resultHighlights: [],
    });
  });

  it("windows transcript messages without duplicating the visible slice logic", () => {
    expect(
      buildTranscriptWindow(
        [
          { id: "message_1" },
          { id: "message_2" },
          { id: "message_3" },
          { id: "message_4" },
        ],
        2,
      ),
    ).toEqual({
      hiddenCount: 2,
      totalCount: 4,
      visibleItems: [{ id: "message_3" }, { id: "message_4" }],
    });
  });
});
