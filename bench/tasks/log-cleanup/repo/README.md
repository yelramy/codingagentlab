# Log cleanup

`rotate.sh <dir> <keep>` keeps the newest `<keep>` log files in `<dir>` and deletes the older ones.

## Rules

- Only files that end in `.log` count. Other files are never deleted.
- Newest means the latest modification time.
- File names can contain spaces.
- If there is nothing to delete, exit with code 0.
- If an argument is missing, `<dir>` is not a folder, or `<keep>` is not a whole number that is 0 or more, print a usage message to stderr and exit with code 2. Delete nothing.
- The script must run with the `bash` that ships with macOS and with Linux.

## Test

    node --test
