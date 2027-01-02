// A few free builds on our own Anthropic key, for reviewers: one per account (guests: per IP), TOTAL in all. Temporary: to switch it off,
// delete the ANTHROPIC_API_KEY secret.
//   GET  /free                            (session optional) -> { available }: can this visitor still get one
//   POST /free/scene/v1/messages          (session) -> Claude's stream; uses up the account's free build
//   POST /free/detail/v1/messages         (session) -> the same build's realistic detail, once
// The prompt, model and length are set here: only the message text comes from the browser, so the key is no use for anything else.
import Anthropic from "@anthropic-ai/sdk";
import { paramsFor, STEPS } from "../src/ai.js";
import { sessionOf, visitorOf } from "./auth.js";

export const TOTAL = 5;
export const GUESTS_A_DAY = 150; // guest sign-ins and saves together: at most 3 KV writes each (4 if the save is deleted again), out of ~1,000 a day for the whole site
export const GUEST_SHARE = 30; // of those, for one IP, so one person can't keep every other guest out
const MODEL = "claude-opus-5-6";
const MAX_TEXT = { scene: 1000, detail: 100000 };

// Keeps the count. One object handles everyone, a request at a time, so builds started together can't pass the limit (KV can't do that).
// A step is "-pending" until Claude accepts it, and nothing else can start meanwhile: otherwise a detail started during a
// scene that then fails would run without being counted.
// Storage: total, and b/<owner> = the last step that account started. These stay when an account is deleted, or deleting
// it and signing up again would give another free build. guests = { day, count, by: { visitor: count } }: what guests did today, for guestAllowed.
export class FreeBuilds {
  constructor(state) {
    this.db = state.storage;
  }
  async fetch(req) {
    const { owner, step, end, guest, visitor = "?" } = await req.json();
    if (guest) {
      const day = new Date().toISOString().slice(0, 10); // UTC, like KV's own daily limits
      const last = await this.db.get("guests");
      const { count, by } = last?.day === day ? last : { count: 0, by: {} };
      const mine = by[visitor] ?? 0;
      const ok = count < GUESTS_A_DAY && mine < GUEST_SHARE;
      if (ok) await this.db.put("guests", { day, count: count + 1, by: { ...by, [visitor]: mine + 1 } });
      return Response.json(ok);
    }
    const key = `b/${owner}`;
    const total = (await this.db.get("total")) ?? 0;
    const last = owner && (await this.db.get(key));
    if (!step) return Response.json(!last && total < TOTAL);
    if (end) {
      if (last !== `${step}-pending`) return Response.json(false);
      if (end === "done") await this.db.put(key, step);
      else if (step === "detail") await this.db.put(key, "scene");
      else await Promise.all([this.db.delete(key), this.db.put("total", total - 1)]);
      return Response.json(true);
    }
    if (step === "scene" ? last || total >= TOTAL : last !== "scene") return Response.json(false);
    await Promise.all([this.db.put(key, `${step}-pending`), step === "scene" && this.db.put("total", total + 1)]);
    return Response.json(true);
  }
}
const ask = async (env, body) => (await env.FREE.get(env.FREE.idFromName("all")).fetch("https://free/", { method: "POST", body: JSON.stringify(body) })).json();

// Counts a guest's sign-in or save, and says if it may go ahead. Without a limit, a bot could use up the day's KV writes and
// stop everyone else from saving.
export const guestAllowed = async (req, env) => !env.FREE || ask(env, { guest: true, visitor: await visitorOf(req, env) });

const fail = (status, message) => Response.json({ error: { message } }, { status }); // the shape the Anthropic SDK reads

export async function freeRoute(req, env, [step, ...rest]) {
  const on = !!(env.ANTHROPIC_API_KEY && env.FREE);
  const session = await sessionOf(req, env);
  // A guest's owner id is new every time, so a guest from before free builds were on (no `free`) gets none.
  // Signed out: what they'd get as a guest, so nobody is offered a build they already used.
  const owner = !session ? await visitorOf(req, env) : session.provider === "guest" ? session.free : session.owner;
  if (req.method === "GET" && !step) return Response.json({ available: on && !!owner && (await ask(env, { owner })) });
  if (req.method !== "POST" || !Object.hasOwn(STEPS, step) || rest.join("/") !== "v1/messages") return fail(404, "Not found.");
  if (!on) return fail(403, "Free builds are over. Add your own API key to build.");
  if (!session) return fail(401, "Please sign in again to use your free build.");
  if (!owner) return fail(403, "This guest account has no free build. Add your own API key to build.");
  if (env.UPLOADS && !(await env.UPLOADS.limit({ key: `free:${owner}` })).success) return fail(429, "Too many tries, wait a minute.");
  const content = (await req.json().catch(() => null))?.messages?.[0]?.content;
  if (typeof content !== "string" || !content.trim() || !content.isWellFormed() || content.length > MAX_TEXT[step]) return fail(400, "That topic doesn't work for a free build. Try a shorter one.");
  if (!(await ask(env, { owner, step }))) return fail(403, "No free build left. Add your own API key to build more.");

  try {
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const res = await client.beta.messages.create({ ...paramsFor({ model: MODEL, ...STEPS[step], content }), stream: true }).asResponse();
    await ask(env, { owner, step, end: "done" });
    return new Response(res.body, { headers: { "Content-Type": "text/event-stream" } });
  } catch (e) {
    console.error("free build failed", e); // for us only: it can mention our account
    await ask(env, { owner, step, end: "undo" }); // nothing was built, so it doesn't count
    return fail(502, "The free build isn't working right now. Try again later, or add your own API key.");
  }
}
