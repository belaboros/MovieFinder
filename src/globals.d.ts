/** True only in builds made with `npm run build:test`. */
declare const __TEST_BUILD__: boolean;

interface Window {
  movieFinder: import('./bridge/contract.ts').MovieFinderBridge;
}
