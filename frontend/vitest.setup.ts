import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom lacks ResizeObserver (used by recharts ResponsiveContainer)
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// @ts-ignore
globalThis.ResizeObserver = globalThis.ResizeObserver || ResizeObserverStub;

afterEach(() => {
  cleanup();
  localStorage.clear();
});
