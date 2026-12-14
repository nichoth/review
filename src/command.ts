/**
 * A command cannot go on. The entry point prints the message and exits 1,
 * so that the code behind it can also run inside another command.
 */
export class CommandError extends Error {}
