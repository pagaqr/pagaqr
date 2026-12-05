// DynamoDB persistence adapter for pagaqr: the store hands in its own DynamoDB client.
export {
  createDynamoPersistence,
  type DynamoPersistence,
  type DynamoPersistenceOptions,
} from "./persistence.js";
export { createTable } from "./table.js";
