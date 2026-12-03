import { createInMemoryOrderRepository } from "../../src/store/order-repository.js";
import { orderRepositoryContract } from "../support/order-repository-contract.js";

orderRepositoryContract("in-memory", () => Promise.resolve(createInMemoryOrderRepository()));
