// the order of BEHAVIOR-LISTENERS.md §15: a module with a probe of its own, the module that sets the global, two probes

import './early.js';
import './set-global.js';
import './probe.js?1';
import './probe.js?2';
