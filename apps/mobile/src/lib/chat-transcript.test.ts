import { describe, expect, it } from "vitest";
import { buildTranscriptBlocks, extractFileReferences } from "./chat-transcript";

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
});
