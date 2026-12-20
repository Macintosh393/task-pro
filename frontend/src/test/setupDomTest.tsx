import { act, type ComponentType, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach } from 'vitest';

/**
 * A fresh DOM/root for each component test; shared test infrastructure only.
 * `wrapper` surrounds everything rendered through `root.render`, e.g. with required context providers.
 */
export function setupDomTest(options: { wrapper?: ComponentType<{ children: ReactNode }> } = {}) {
  const { wrapper: Wrapper } = options;
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    const base = createRoot(host);
    root = Wrapper
      ? { render: (node) => base.render(<Wrapper>{node}</Wrapper>), unmount: () => base.unmount() }
      : base;
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  return {
    get host() {
      return host;
    },
    get root() {
      return root;
    },
  };
}
