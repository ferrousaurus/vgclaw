export const jsonError = (status: number, code: string, headers?: Record<string, string>) =>
  Response.json(
    { error: code },
    {
      status,
      headers: { "content-type": "application/json", ...headers },
    },
  );
