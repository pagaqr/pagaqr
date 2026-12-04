import { expect, test } from "vitest";
import { documentScriptNonces } from "../setup/document-scripts.js";

test("reads actual script nonce attributes and ignores markup in comments", () => {
  const html =
    '<!-- <script data-nonce="irrelevant"></script> -->' +
    '<script title="a > b" NONCE="page-nonce"></script>' +
    '<script data-nonce="page-nonce"></script>';
  expect(documentScriptNonces(html)).toEqual(["page-nonce", undefined]);
});
