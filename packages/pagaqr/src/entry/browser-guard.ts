// Browser entry of pagaqr. The SDK handles API keys and webhook secrets, so it
// must never run in a browser. Imports are evaluated in order: the first one
// throws pagaqr's own message, and `server-only` stays in the module graph so
// that Next.js also fails the build when a Client Component imports pagaqr.
import "./throw-in-browser.js";
import "server-only";

export {};
