import { createTemplate } from "./notifications.ts";

export function handlePostTemplate(req: { body: { name: string; body: string } }) {
  return createTemplate(req.body);
}
