import { expect, it } from "vitest";
import { callTheme } from "../src/lib/call-theme";

it.each([
  ["Who’ll kiss their ex at midnight?", "love"],
  ["İlk kim evlenecek?", "love"],
  ["Kim yurt dışına taşınacak?", "travel"],
  ["Who’ll quit their job first?", "work"],
  ["İlk kim iş değiştirecek?", "work"],
  ["Who’ll get the first text after midnight?", "chat"],
  ["Kim mesaj atar?", "chat"],
  ["Will Maya finish a marathon?", "sport"],
  ["Who’ll cook dinner?", "food"],
  ["Who’ll get drunk first?", "party"],
  ["Who is always late? 😂", "wild"],
  ["Kim önce gelecek?", "wild"],
])("chooses art for %s", (text, expected) => expect(callTheme(text)).toBe(expected));
