// The clock for notifications. The site sleeps when nobody visits, so this tiny Neon Function wakes it on the hour
// and asks it to send whatever is due. It holds no secrets: the site itself decides what to send, and never repeats.
export default {
  async fetch(request) {
    if (!request.headers.get("x-neon-trigger-invocation-id")) return new Response("Not the schedule", { status: 401 });
    try {
      // waking the site can take about a minute
      const r = await fetch(`${process.env.SITE_URL}/api/push/send`, { method: "POST", signal: AbortSignal.timeout(150_000) });
      if (r.ok) return new Response("ok");
      console.error("The site answered", r.status);
    } catch (e) {
      console.error("The site could not be reached:", e.name);
    }
    return new Response("Try again soon", { status: 503, headers: { "Retry-After": "120" } });
  },
};
