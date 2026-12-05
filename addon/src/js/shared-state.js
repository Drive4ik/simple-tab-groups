/*
One state for all the instances of a module in a context: an import with another query is one more
instance of the module, with variables of its own (docs/DESIGN-MODULES.md §1, §2).

create() gives the state or a promise of it. A promise goes into the map as it is, synchronously,
so the instances that load at once all wait for one state: `await sharedState(key, load)`.
*/

const STATES_KEY = Symbol.for('__ext_shared_state__');

// key - the name of the module; create is called once per context, with no arguments
export default function sharedState(key, create) {
    return (self[STATES_KEY] ??= new Map).getOrInsertComputed(key, () => create());
}
