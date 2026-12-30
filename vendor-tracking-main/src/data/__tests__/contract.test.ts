/**
 * Runs the DataService contract suite against the MockDataService.
 * Every test gets a fresh backend (fresh demo data); sessions created with connect() share it.
 */
import { MockBackend, MockDataService } from '../mock/MockDataService';
import { runContractTests } from './contract';

runContractTests('MockDataService', () => {
  const backend = new MockBackend();
  return { connect: () => new MockDataService(backend, { delayMs: [0, 0] }) };
});
