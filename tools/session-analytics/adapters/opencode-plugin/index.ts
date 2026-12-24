// OpenCode v2 local plugin entrypoint (docs: https://opencode.ai/docs/build/plugins/server/).
// Configure this directory in opencode.json(c) under "plugins" or copy/symlink it
// into a plugin discovery directory. Opt-in only; see docs/session-analytics-adapters.md.
import { Plugin } from '@opencode/plugin';
import { createOpenCodePlugin } from '../opencode.ts';

export default Plugin.define(createOpenCodePlugin());
