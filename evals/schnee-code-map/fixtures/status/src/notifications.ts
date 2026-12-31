export interface TemplateInput {
  name: string;
  body: string;
}

export function validateTemplate(input: TemplateInput): string | null {
  if (input.name.length < 1 || input.name.length > 40) return "name";
  if (input.body.length < 1) return "body";
  return null;
}

export function createTemplate(input: TemplateInput) {
  const error = validateTemplate(input);
  if (error) throw new Error(`invalid:${error}`);
  return { id: "tmpl-1", ...input, createdAt: new Date().toISOString() };
}
