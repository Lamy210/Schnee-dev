export async function dispatch(kind, payload) {
  const handler = handlers[kind];
  if (!handler) return { status: "ignored" };
  return handler(payload);
}

const handlers = {
  create: async (payload) => ({ status: "created", id: payload.id }),
  delete: async (payload) => ({ status: "deleted", id: payload.id }),
};
