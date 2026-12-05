/*
The native JSON with one difference: a circular reference is left out of the text instead of a
throw - the key of an object goes, the item of an array becomes null. Everything else is what
JSON gives, undefined for a value without a text included.

Not taken: a replacer that is an array. It throws.
*/

// the replacer of the caller first, then the guard: an object that is its own ancestor is left out
function withoutCircular(replacer) {
    const ancestors = []; // the objects on the way from the root to the value at hand

    return function (key, value) {
        if (typeof replacer === 'function') {
            value = replacer.call(this, key, value);
        }

        if (typeof value !== 'object' || value === null) {
            return value;
        }

        // `this` holds the key: what lies in the chain after it has been passed already
        while (ancestors.length && ancestors.at(-1) !== this) {
            ancestors.pop();
        }

        if (ancestors.includes(value)) {
            return;
        }

        ancestors.push(value);

        return value;
    };
}

export function stringify(value, replacer, space) {
    if (Array.isArray(replacer)) {
        throw new TypeError('json.js: a replacer that is an array is not supported');
    }

    return JSON.stringify(value, withoutCircular(replacer), space);
}

// a round trip through the text; undefined for a value JSON has no text for
export function clone(value) {
    const json = stringify(value);

    return json === undefined ? undefined : JSON.parse(json);
}

export function parse(...args) {
    return JSON.parse(...args);
}

export default {stringify, clone, parse};
