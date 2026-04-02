import React from "react";
import { act, create, type ReactTestRenderer, type ReactTestRendererJSON } from "react-test-renderer";

type RenderedNode = ReactTestRendererJSON | ReactTestRendererJSON[] | string | null;
type GlobalActEnvironment = typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

(globalThis as GlobalActEnvironment).IS_REACT_ACT_ENVIRONMENT = true;

function createNodeMock() {
  return {
    addEventListener() {},
    blur() {},
    focus() {},
    measure: (_callback?: (..._args: number[]) => void) => undefined,
    measureInWindow: (_callback?: (..._args: number[]) => void) => undefined,
    measureLayout: (_node?: unknown, _onSuccess?: (..._args: number[]) => void, _onFail?: () => void) =>
      undefined,
    removeEventListener() {},
    scrollTo: () => undefined,
    setNativeProps: () => undefined,
  };
}

export function collectText(node: RenderedNode): string {
  if (node === null) {
    return "";
  }

  if (typeof node === "string") {
    return node;
  }

  if (Array.isArray(node)) {
    return node.map((child) => collectText(child)).filter(Boolean).join(" ");
  }

  const children = node.children ?? [];
  return children
    .map((child: ReactTestRendererJSON | string | null) => collectText(child as RenderedNode))
    .filter(Boolean)
    .join(" ");
}

export async function renderTree(element: React.ReactElement) {
  let renderer: ReactTestRenderer | null = null;

  await act(async () => {
    renderer = create(element, { createNodeMock });
    await Promise.resolve();
  });

  if (!renderer) {
    throw new Error("Tree renderer did not initialize.");
  }

  const treeRenderer = renderer as ReactTestRenderer;
  const json = treeRenderer.toJSON();
  return {
    json,
    renderer: treeRenderer,
    text: collectText(json as RenderedNode).replace(/\s+/g, " ").trim(),
  };
}
