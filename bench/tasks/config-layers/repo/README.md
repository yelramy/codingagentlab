# Config layers

`resolve(layers)` merges a list of config objects into one object. Later layers win.

    resolve([
      { host: 'localhost', port: 8080, tags: ['a'] },
      { port: 9090, 'tags+': ['b'], url: 'http://${host}:${port}' },
    ])
    // { host: 'localhost', port: 9090, tags: ['a', 'b'], url: 'http://localhost:9090' }

## Rules

1. Plain objects merge key by key, at any depth.
2. Any other value replaces the earlier value. A later array replaces an earlier array.
3. A key that ends in `+` appends its array to the earlier array under the same key without the `+`. If there is no earlier value, or it is not an array, the result is the new array. The `+` is never part of a key in the result.
4. A value of `null` removes the key.
5. After all layers are merged, every reference of the form `${path}` in a string inside the result is replaced by the value at that path. A path is a list of keys with dots between them, such as `db.port`. A key in a path can also be a position in an array, such as `hosts.0`.
6. When a string is exactly one reference, the result keeps the type of the value it points to. When a reference is part of a longer string, its value is turned into text with `String()`.
7. A reference can point at a value that holds more references. A reference to a path that does not exist throws an `Error`. So does a chain of references that leads back to itself.
8. The layers that were passed in are never changed.

## Test

    node --test
