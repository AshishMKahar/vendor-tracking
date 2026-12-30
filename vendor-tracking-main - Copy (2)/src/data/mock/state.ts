/** Stored shapes the rules engine (MockDataService) works on. PocketBaseDataService fills them from the database. */
import {
  ActivityType, DateRequest, ImportRecord, JobStatus, Media, StageName, StageStatus, User, Vendor,
} from '../interface/types';

// ---------- stored shapes (normalized; the service derives the interface types from them) ----------
export interface MockUser extends User {
  password: string;
  /** vendor logins created in C5: the generated username (others log in with their email) */
  username?: string;
  /** vendor logins: when created / when the password was last generated (C5 "Login account" card) */
  createdAt?: string;
  passwordSetAt?: string;
}
export interface MockSalesOrder { id: string; soNumber: string; vendorId: string }
export interface MockStage {
  id: string;
  name: StageName;
  position: number;
  status: StageStatus;
  startDate?: string;
  endDate?: string;
}
export interface MockJob {
  id: string;
  poNumber: string;
  salesOrderId: string;
  part: string;
  quantity: number;
  poDate: string;
  dispatchDate: string;
  originalDispatchDate: string;
  status: JobStatus;
  acceptedAt?: string;
  createdAt: string;
  /** last time the purchase team opened the PO in the portal (team-wide) */
  reviewedAt?: string;
  specifications?: { fileUrl?: string; fileName?: string; text?: string };
  stages: MockStage[];
}
export interface MockUpdate {
  id: string;
  jobId: string;
  stageId: string;
  createdAt: string;
  comment?: string;
  isCompletion: boolean;
  media: Media[];
}
export interface MockActivity {
  id: string;
  type: ActivityType;
  jobId: string;
  text: string;
  createdAt: string;
  mediaCount?: number;
  stageName?: StageName;
}
export interface MockState {
  users: MockUser[];
  vendors: Vendor[];
  salesOrders: MockSalesOrder[];
  jobs: MockJob[];
  updates: MockUpdate[];
  dateRequests: DateRequest[];
  activity: MockActivity[];
  imports: ImportRecord[]; // C4 "Recent imports" – empty until a file is imported
}

