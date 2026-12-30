/**
 * The ONE place that creates the data service. Everything else in the app imports `dataService` and the types/rules from here.
 * Needs EXPO_PUBLIC_POCKETBASE_URL in .env.
 */
import { DataService } from './interface/types';
import { PocketBaseDataService } from './pocketbase/PocketBaseDataService';

export * from './interface/types';
export * from './interface/rules';
export * from './interface/texts';
export * from './interface/history';
export * from './interface/excel';
export * from './interface/calendar';
export * from './interface/insights';
export * from './interface/search';
export * from '../utils/dates';

function createDataService(): DataService {
  const url = process.env.EXPO_PUBLIC_POCKETBASE_URL;
  if (!url) throw new Error('[data] Set EXPO_PUBLIC_POCKETBASE_URL in .env');
  return new PocketBaseDataService(url);
}

export const dataService: DataService = createDataService();
