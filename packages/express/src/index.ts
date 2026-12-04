// Express HTTP adapter for pagaqr: a bridge from Node's request and response to the Fetch routes.
export {
  BodyAlreadyConsumedError,
  createExpressHandler,
  type ExpressBridgeOptions,
  type FetchHandler,
} from "./bridge.js";
