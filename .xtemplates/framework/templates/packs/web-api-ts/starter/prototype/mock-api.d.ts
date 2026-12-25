export interface MockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface MockRequest {
  method: string;
  path: string;
  authorization?: string;
  key?: string;
  body?: string | null;
}

export interface MockResponse {
  status: number;
  body: unknown;
}

export interface MockApi {
  readonly scenario: string;
  readonly delayMs: number;
  handle(request: MockRequest): MockResponse;
  reset(): void;
}

export interface MockOptions {
  scenario?: string | null;
  now?: () => Date;
  nextId?: () => string;
}

export declare const DEMO_EMAIL: string;
export declare const DEMO_ACCESS: string;
export declare const DEMO_SESSION: string;
export declare const SCENARIOS: readonly string[];
export declare const SLOW_MS: number;
export declare function createMockApi(storage: MockStorage, options?: MockOptions): MockApi;
