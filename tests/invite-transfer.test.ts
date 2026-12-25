import { expect, test } from "vitest";
import { afterSignIn, invitePath, pastedPath, isPasteDestination } from "@/lib/invite-transfer";

const origin = "https://wholl.example";
const path = "/join/abcdefg1234567890ABCDE";
test("only a bare invite from this app can be pasted", () => {
  expect(pastedPath("  " + origin + path + "\n", origin)).toBe(path);
  for (const text of [path, origin + ".other" + path, origin + "@" + "evil.example" + path, origin + path + "/",
    origin + path + "?next=https://other.example", origin + path + "#link", "https://else.example" + path,
    origin + path.slice(0,-1), origin + "/join/../login", "private notes", ""]) {
    expect(pastedPath(text, origin)).toBeNull();
  }
  expect(invitePath("//evil.example/path")).toBeNull();
});

test("only an exact pasted invite can collect a missing profile at name selection", () => {
  const next = path + "?via=paste";
  expect(afterSignIn(next, null)).toBe(next);
  expect(afterSignIn(next, "Maya")).toBe(next);
  expect(afterSignIn(path, null)).toBe("/welcome?next=" + encodeURIComponent(path));
  expect(afterSignIn("/groups", null)).toBe("/welcome?next=%2Fgroups");
  expect(isPasteDestination("/groups?via=paste")).toBe(false);
  expect(isPasteDestination(next + "&redirect=other")).toBe(false);
});
