// a module that declares a name of its context inside a function only

export function inner() {
    const location = 'inner';

    return location;
}
