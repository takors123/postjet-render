// A question card, then its answer: two text boxes that look right together,
// and a helper to reveal them one after the other.
import type { TextBox, TextStyle } from "../types";

/** The question: dark words on one rounded white card, a small header line above them, in the upper third. */
export function questionBox(id: string, question: string, header = "Ask me anything"): TextBox {
  return { id, text: question, style: "black_text", size: "s", position: "top", align: "center", background: "card", header, width: 0.9 };
}

/** The answer: a centred wall of text in the middle, under the card. */
export function answerBox(id: string, answer: string, style: TextStyle = "tiktok"): TextBox {
  return { id, text: answer, style, size: "m", ...(style === "tiktok" ? { lineHeight: 1.2 } : {}), position: "middle", align: "center" };
}

/** The boxes shown while part `upTo` plays: every box of parts 0 to `upTo`, so earlier ones stay. */
export function revealFrame(parts: readonly { text: TextBox[] }[], upTo: number): TextBox[] {
  return parts.slice(0, Math.max(0, upTo) + 1).flatMap((part) => part.text);
}
