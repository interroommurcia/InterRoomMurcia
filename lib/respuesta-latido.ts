// En Vercel una función edge debe empezar a responder antes de 25 s o la corta
// con una página de error en texto plano. Las llamadas largas a la IA responden
// al momento y van mandando espacios hasta tener el JSON (JSON.parse los ignora).
// Como el estado ya es 200, los errores viajan en `{ error }`: el cliente lo mira.
export function respuestaConLatido(trabajo: () => Promise<unknown>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(" "));
      const latido = setInterval(() => controller.enqueue(encoder.encode(" ")), 5000);
      let resultado: unknown;
      try {
        resultado = await trabajo();
      } catch (err: unknown) {
        console.error("[respuestaConLatido]", err);
        resultado = { error: err instanceof Error ? err.message : "Error interno" };
      } finally {
        clearInterval(latido);
      }
      controller.enqueue(encoder.encode(JSON.stringify(resultado)));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
